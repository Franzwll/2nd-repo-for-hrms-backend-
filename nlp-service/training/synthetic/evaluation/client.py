"""HTTP client for the NLP service, mirroring Laravel's multipart calls."""
from __future__ import annotations

from dataclasses import dataclass
import time
from typing import Any

import httpx

from training.synthetic.evaluation.cases import EvalCase, EvalDocument
from training.synthetic.evaluation.contract import (
    build_reclassify_request,
    build_score_request,
    build_verify_request,
)

DEFAULT_SCREENING_SETTINGS: dict = {
    "weights": {"skills": 40, "experience": 30, "education": 20, "certifications": 10},
    "passing_score": 75,
    "required_skills_coverage_min": 0.6,
}

_RAW_LIMIT = 20_000


class ServiceDown(RuntimeError):
    """The NLP service health endpoint is unreachable or unhealthy."""


@dataclass(frozen=True)
class CallRecord:
    """One recorded service call; failures are records, never exceptions."""

    call: str
    status_code: int | None
    ok: bool
    error_kind: str | None  # http_error | timeout | connection | bad_json
    latency_s: float
    body: dict | None
    raw_text: str | None

    @property
    def reason(self) -> str | None:
        """Service reason/detail fields when present in the body."""
        if not isinstance(self.body, dict):
            return self.raw_text
        detail = self.body.get("detail")
        if isinstance(detail, dict):
            return detail.get("error") or detail.get("summary")
        if detail:
            return str(detail)
        return self.body.get("summary") or self.body.get("error")


class ServiceClient:
    """Multipart/JSON client for the FastAPI screening service."""

    def __init__(self, base_url: str, timeout_s: float = 120.0, transport=None) -> None:
        self.base_url = str(base_url).rstrip("/")
        self.timeout_s = timeout_s
        if transport is None:
            self._client = httpx.Client(base_url=self.base_url, timeout=timeout_s)
        elif hasattr(transport, "transport"):
            # fastapi.testclient.TestClient carries its own httpx transport.
            self._client = httpx.Client(
                base_url=self.base_url, timeout=timeout_s, transport=transport.transport
            )
        elif isinstance(transport, httpx.BaseTransport):
            self._client = httpx.Client(
                base_url=self.base_url, timeout=timeout_s, transport=transport
            )
        else:
            self._client = transport

    def health(self) -> dict:
        """Return /health JSON, raising ServiceDown with the URL on failure."""
        try:
            response = self._client.get("/health", timeout=self.timeout_s)
        except Exception as exc:  # noqa: BLE001 - boundary: normalize to ServiceDown
            raise ServiceDown(
                f"NLP service at {self.base_url} /health unavailable: {exc}"
            ) from exc
        if response.status_code != 200:
            raise ServiceDown(
                f"NLP service at {self.base_url} /health returned HTTP {response.status_code}"
            )
        try:
            body = response.json()
        except ValueError as exc:
            raise ServiceDown(
                f"NLP service at {self.base_url} /health returned non-JSON: {exc}"
            ) from exc
        if not isinstance(body, dict):
            raise ServiceDown(f"NLP service at {self.base_url} /health returned {body!r}")
        return body

    def _request(self, call: str, method: str, path: str, **kwargs) -> CallRecord:
        started = time.perf_counter()
        attempts = 0
        while True:
            attempts += 1
            try:
                response = self._client.request(
                    method, path, timeout=self.timeout_s, **kwargs
                )
            except httpx.TimeoutException:
                return CallRecord(
                    call=call,
                    status_code=None,
                    ok=False,
                    error_kind="timeout",
                    latency_s=time.perf_counter() - started,
                    body=None,
                    raw_text=None,
                )
            except (httpx.ConnectError, httpx.NetworkError):
                if attempts < 2:
                    continue
                return CallRecord(
                    call=call,
                    status_code=None,
                    ok=False,
                    error_kind="connection",
                    latency_s=time.perf_counter() - started,
                    body=None,
                    raw_text=None,
                )
            except httpx.HTTPError:
                return CallRecord(
                    call=call,
                    status_code=None,
                    ok=False,
                    error_kind="connection",
                    latency_s=time.perf_counter() - started,
                    body=None,
                    raw_text=None,
                )
            latency = time.perf_counter() - started
            raw_text = response.text[:_RAW_LIMIT] if response.text else None
            try:
                body = response.json()
            except ValueError:
                return CallRecord(
                    call=call,
                    status_code=response.status_code,
                    ok=False,
                    error_kind="bad_json",
                    latency_s=latency,
                    body=None,
                    raw_text=raw_text,
                )
            if response.status_code >= 400:
                return CallRecord(
                    call=call,
                    status_code=response.status_code,
                    ok=False,
                    error_kind="http_error",
                    latency_s=latency,
                    body=body if isinstance(body, dict) else None,
                    raw_text=raw_text,
                )
            return CallRecord(
                call=call,
                status_code=response.status_code,
                ok=True,
                error_kind=None,
                latency_s=latency,
                body=body if isinstance(body, dict) else None,
                raw_text=raw_text,
            )

    def score(
        self,
        case: EvalCase,
        settings: dict | None = None,
        document_verifications: list | None = None,
    ) -> CallRecord:
        """POST /screening/score with the case resume file and job payloads."""
        data, files = build_score_request(
            case.resume_path,
            case.requirements,
            case.open_jobs,
            screening_settings=settings or DEFAULT_SCREENING_SETTINGS,
            document_verifications=document_verifications,
        )
        return self._request("score", "POST", "/screening/score", data=data, files=files)

    def verify(
        self,
        case: EvalCase,
        doc: EvalDocument,
        resume_profile: dict,
        reference_data: dict | None = None,
    ) -> CallRecord:
        """POST /verification/supporting-document for one document.

        `resume_profile` is the profile the service extracted in the score
        call (or, with --oracle-profile in Task 4, one built from case facts).
        No answer-key field (expected verdict, mutation, strength) is sent.
        """
        del case  # the case's answer-key fields are never sent
        data, files = build_verify_request(
            doc.path, doc.scorer_type, resume_profile, reference_data=reference_data
        )
        return self._request(
            "verify", "POST", "/verification/supporting-document", data=data, files=files
        )

    def reclassify(
        self,
        case: EvalCase,
        profile: dict,
        validation: dict,
        document_verifications: list,
        screening_settings: dict | None = None,
        reference_data: dict | None = None,
    ) -> CallRecord:
        """POST /screening/reclassify with the stored profile and validation."""
        payload: dict[str, Any] = build_reclassify_request(
            profile,
            validation,
            case_requirements(case),
            case.open_jobs,
            document_verifications,
            screening_settings=screening_settings or DEFAULT_SCREENING_SETTINGS,
            reference_data=reference_data,
        )
        return self._request("reclassify", "POST", "/screening/reclassify", json=payload)


def case_requirements(case: EvalCase) -> dict:
    """Requirements payload carried by the case (built by the case loader)."""
    return case.requirements
