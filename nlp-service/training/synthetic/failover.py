"""Thread-safe failover pool across configured LLM providers."""
from __future__ import annotations

import json
import logging
import math
import os
import re
import sys
import tempfile
import threading
import time
import warnings
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

from training.synthetic.providers import (
    AuthError,
    BadRequest,
    ProviderSpec,
    QuotaExhausted,
    RateLimited,
    ServerError,
)

logger = logging.getLogger(__name__)

_SECONDS_PER_DAY = 86400.0
_RESTRICTED_STATUS_RE = re.compile(r"HTTP (?:400|401|402|403)\b", re.IGNORECASE)
_RESTRICTED_MARKERS = (
    "restricted",
    "suspended",
    "deactivated",
    "disabled",
    "banned",
    "blocked",
)


class AllProvidersExhausted(RuntimeError):
    """Raised when no provider is available or expected to recover within max_wait_seconds."""


def is_restricted_failure(exc: BaseException) -> bool:
    """True for an HTTP 400/401/402/403 whose body says the account is blocked."""
    text = str(exc)
    if not _RESTRICTED_STATUS_RE.search(text):
        return False
    lowered = text.lower()
    return any(marker in lowered for marker in _RESTRICTED_MARKERS)


@dataclass(frozen=True)
class Completion:
    """Successful LLM completion paired with the provider and model that served it."""

    provider: str
    model: str
    text: str


@dataclass(frozen=True)
class ProviderState:
    """One provider's state and when it becomes usable again, if ever this run."""

    name: str
    state: str
    usable_at: float | None
    seconds_left: float | None
    reason: str = ""


def _next_utc_midnight(now: float) -> float:
    """Return the epoch timestamp of the next UTC midnight strictly after `now`."""
    return (math.floor(now / _SECONDS_PER_DAY) + 1) * _SECONDS_PER_DAY


class ProviderPool:
    """Thread-safe pool managing failover, rate-limit gaps, cooldowns, and daily quotas."""

    def __init__(
        self,
        specs: Sequence[ProviderSpec],
        caller: Callable[[ProviderSpec, str, str], str],
        state_path: Path,
        clock: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
        cooldown_seconds: float = 30.0,
        max_wait_seconds: float = 300.0,
        slow_call_seconds: float = 180.0,
    ) -> None:
        if not specs:
            raise ValueError("ProviderPool requires at least one ProviderSpec")
        self._specs = list(specs)
        self._caller = caller
        self._state_path = Path(state_path)
        self._clock = clock
        self._sleep = sleep
        self._cooldown_seconds = cooldown_seconds
        self._max_wait_seconds = max_wait_seconds
        self._slow_call_seconds = slow_call_seconds

        self._lock = threading.Lock()
        self._disabled: set[str] = set()
        self._disabled_reason: dict[str, str] = {}
        self._slow: set[str] = set()
        self._cool_until: dict[str, float] = {}
        self._cool_reason: dict[str, str] = {}
        self._out_until: dict[str, float] = {}
        self._next_slot: dict[str, float] = {}

        self._load_state()

    def _load_state(self) -> None:
        """Load unexpired `out_until` entries from `state_path`, ignoring corrupt data."""
        if not self._state_path.exists():
            return
        try:
            raw = self._state_path.read_text(encoding="utf-8")
            payload = json.loads(raw)
        except (OSError, ValueError, UnicodeDecodeError):
            return

        if not isinstance(payload, dict):
            return
        out_until = payload.get("out_until")
        if not isinstance(out_until, dict):
            return

        now = self._clock()
        for name, epoch in out_until.items():
            if not isinstance(name, str):
                continue
            try:
                ts = float(epoch)
            except (TypeError, ValueError):
                continue
            if math.isfinite(ts) and ts > now:
                self._out_until[name] = ts

    def _save_state_locked(self, now: float) -> None:
        """Atomically persist active `out_until` and `disabled` entries."""
        active = {name: ts for name, ts in self._out_until.items() if ts > now}
        self._out_until = active
        payload = {"out_until": active, "disabled": dict(self._disabled_reason)}
        self._state_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self._state_path.parent,
                prefix=f".{self._state_path.name}.",
                suffix=".tmp",
                delete=False,
            ) as fh:
                tmp_path = fh.name
                json.dump(payload, fh, indent=2)
                fh.write("\n")
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_path, self._state_path)
            tmp_path = None
        finally:
            if tmp_path is not None and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    def _prune_expired_locked(self, now: float) -> None:
        self._cool_until = {k: v for k, v in self._cool_until.items() if v > now}
        self._out_until = {k: v for k, v in self._out_until.items() if v > now}

    def _state_of_locked(self, name: str, now: float) -> str:
        if name in self._disabled:
            return "disabled"
        if name in self._slow:
            return "slow"
        if self._out_until.get(name, 0.0) > now:
            return "out_today"
        if self._cool_until.get(name, 0.0) > now:
            return "cooling"
        return "available"

    def disable(self, name: str, reason: str) -> None:
        """Disable a provider for the rest of the run and persist the reason."""
        with self._lock:
            self._disable_locked(name, reason, self._clock())

    def _disable_locked(self, name: str, reason: str, now: float) -> None:
        if name in self._disabled:
            return
        self._disabled.add(name)
        self._disabled_reason[name] = reason
        self._save_state_locked(now)

    def _ordered_specs(
        self, start_index: int, prefer: str | None, exclude: frozenset[str]
    ) -> list[ProviderSpec]:
        offset = start_index % len(self._specs)
        rotated = [*self._specs[offset:], *self._specs[:offset]]
        if prefer is not None:
            for idx, spec in enumerate(rotated):
                if spec.name == prefer:
                    rotated = [spec, *rotated[:idx], *rotated[idx + 1 :]]
                    break
        non_excluded = [spec for spec in rotated if spec.name not in exclude]
        excluded = [spec for spec in rotated if spec.name in exclude]
        return [*non_excluded, *excluded]

    def status(self) -> dict[str, str]:
        """Return each provider's current status."""
        with self._lock:
            now = self._clock()
            self._prune_expired_locked(now)
            return {spec.name: self._state_of_locked(spec.name, now) for spec in self._specs}

    def state_report(self) -> list[ProviderState]:
        """Return each provider's state plus when it is usable again, if at all this run."""
        with self._lock:
            now = self._clock()
            self._prune_expired_locked(now)
            report: list[ProviderState] = []
            for spec in self._specs:
                state = self._state_of_locked(spec.name, now)
                reason = ""
                if state == "out_today":
                    usable_at: float | None = self._out_until.get(spec.name)
                    reason = "daily quota exhausted"
                elif state == "cooling":
                    usable_at = self._cool_until.get(spec.name)
                    reason = self._cool_reason.get(spec.name, "cooling down")
                elif state == "available":
                    usable_at = max(now, self._next_slot.get(spec.name, now))
                elif state == "disabled":
                    usable_at = None
                    reason = self._disabled_reason.get(spec.name, "disabled")
                elif state == "slow":
                    usable_at = None
                    reason = "slow call"
                else:
                    usable_at = None
                seconds_left = (
                    max(0.0, usable_at - now) if usable_at is not None else None
                )
                report.append(
                    ProviderState(
                        name=spec.name,
                        state=state,
                        usable_at=usable_at,
                        seconds_left=seconds_left,
                        reason=reason,
                    )
                )
            return report

    def complete(
        self,
        system: str,
        user: str,
        start_index: int = 0,
        prefer: str | None = None,
        exclude: frozenset[str] = frozenset(),
        on_error: Callable[[str, Exception], None] | None = None,
    ) -> Completion:
        """Complete a prompt using the first available provider, failing over on errors."""
        while True:
            selected: ProviderSpec | None = None
            gap_sleep = 0.0
            wait_for_cooldown: float | None = None
            wait_provider: str | None = None

            with self._lock:
                now = self._clock()
                self._prune_expired_locked(now)

                ordered = self._ordered_specs(start_index, prefer, exclude)
                for spec in ordered:
                    if self._state_of_locked(spec.name, now) != "available":
                        continue
                    next_ready = self._next_slot.get(spec.name)
                    if next_ready is not None and now < next_ready:
                        gap = next_ready - now
                        if gap > self._max_wait_seconds:
                            continue
                        gap_sleep = gap
                        scheduled_at = next_ready
                    else:
                        gap_sleep = 0.0
                        scheduled_at = now
                    selected = spec
                    self._next_slot[spec.name] = scheduled_at + max(
                        0.0, spec.min_gap_seconds
                    )
                    break

                if selected is None:
                    cooling = [
                        (self._cool_until[spec.name], spec.name)
                        for spec in self._specs
                        if self._state_of_locked(spec.name, now) == "cooling"
                    ]
                    if cooling:
                        until, name = min(cooling)
                        wait = max(0.0, until - now)
                        if wait <= self._max_wait_seconds:
                            wait_for_cooldown = wait
                            wait_provider = name
                    if wait_for_cooldown is None:
                        raise AllProvidersExhausted(
                            "No providers available or recovering within "
                            f"{self._max_wait_seconds:.0f}s."
                        )

            if wait_for_cooldown is not None:
                print(f"waiting {wait_for_cooldown:.0f} s for {wait_provider}")
                self._sleep(wait_for_cooldown)
                continue

            assert selected is not None
            if gap_sleep > 0.0:
                print(f"waiting {gap_sleep:.0f} s for {selected.name}")
                self._sleep(gap_sleep)
                with self._lock:
                    now = self._clock()
                    self._prune_expired_locked(now)
                    if self._state_of_locked(selected.name, now) != "available":
                        continue

            started = self._clock()
            try:
                text = self._caller(selected, system, user)
                return Completion(provider=selected.name, model=selected.model, text=text)
            except BadRequest as exc:
                exc.provider = selected.name  # type: ignore[attr-defined]
                exc.model = selected.model  # type: ignore[attr-defined]
                if is_restricted_failure(exc):
                    with self._lock:
                        self._disable_locked(
                            selected.name,
                            f"disabled: {exc}",
                            self._clock(),
                        )
                    print(
                        f"Disabled provider {selected.name!r} for the rest of this run: {exc}"
                    )
                if on_error is not None:
                    on_error(selected.name, exc)
                raise
            except RateLimited as exc:
                with self._lock:
                    now = self._clock()
                    delay = (
                        exc.retry_after
                        if exc.retry_after is not None and exc.retry_after > 0
                        else self._cooldown_seconds
                    )
                    until = now + delay
                    if until > self._cool_until.get(selected.name, 0.0):
                        self._cool_until[selected.name] = until
                        self._cool_reason[selected.name] = (
                            f"rate limited: {exc}"
                        )
                if on_error is not None:
                    on_error(selected.name, exc)
            except ServerError as exc:
                with self._lock:
                    now = self._clock()
                    until = now + self._cooldown_seconds
                    if until > self._cool_until.get(selected.name, 0.0):
                        self._cool_until[selected.name] = until
                        self._cool_reason[selected.name] = f"server error: {exc}"
                if on_error is not None:
                    on_error(selected.name, exc)
            except QuotaExhausted as exc:
                with self._lock:
                    now = self._clock()
                    self._out_until[selected.name] = _next_utc_midnight(now)
                    self._save_state_locked(now)
                if on_error is not None:
                    on_error(selected.name, exc)
            except AuthError as exc:
                with self._lock:
                    self._disable_locked(
                        selected.name,
                        f"disabled: {exc}",
                        self._clock(),
                    )
                msg = (
                    f"WARNING: disabling provider {selected.name!r} for this run "
                    f"due to authentication error ({selected.api_key_env})."
                )
                print(msg, file=sys.stderr)
                logger.warning(msg)
                warnings.warn(msg, UserWarning, stacklevel=2)
                if on_error is not None:
                    on_error(selected.name, exc)
            finally:
                elapsed = self._clock() - started
                if elapsed > self._slow_call_seconds:
                    with self._lock:
                        self._slow.add(selected.name)
                    msg = (
                        f"WARNING: provider {selected.name!r} took {elapsed:.0f}s "
                        f"for one call; not using it again this run."
                    )
                    print(msg, file=sys.stderr)
                    logger.warning(msg)
