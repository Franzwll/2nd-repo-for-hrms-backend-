"""Build the supporting-document wording library (script templates, or AI on request)."""
from __future__ import annotations

import argparse
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

from training.synthetic.documents.doc_catalog import DOC_KINDS
from training.synthetic.documents.wording import append_template, load_library
from training.synthetic.documents.wording_ai import build_library
from training.synthetic.failover import ProviderPool
from training.synthetic.generate_resumes import _load_runtime_env
from training.synthetic.providers import ProviderSpec, call_openai_compat, load_providers

__all__ = ["append_template", "load_providers", "ProviderPool", "main"]


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint; --no-ai writes only script templates and needs no keys."""
    parser = argparse.ArgumentParser(
        description="Build the supporting-document wording template library."
    )
    parser.add_argument(
        "--no-ai",
        action="store_true",
        help="Write only the script-written templates; no provider is contacted",
    )
    parser.add_argument("--target-per-cell", type=int, default=3)
    parser.add_argument(
        "--library", type=Path, default=Path("data/synthetic/doc_wording.jsonl")
    )
    parser.add_argument(
        "--providers",
        type=Path,
        default=Path("training/synthetic/providers.json"),
    )
    args = parser.parse_args(argv)

    if args.no_ai:
        summary = build_library(None, args.library, no_ai=True)
        loaded = load_library(args.library)
        counts = Counter(
            template.kind for template in loaded if template.source == "script"
        )
        print(f"script templates in library: {sum(counts.values())} ({summary.accepted} newly written)")
        for kind in DOC_KINDS:
            print(f"  {kind}: {counts.get(kind, 0)}")
        return 0

    env = _load_runtime_env()
    specs = load_providers(args.providers, env)

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        return call_openai_compat(spec, env[spec.api_key_env], system, user)

    pool = ProviderPool(
        specs,
        caller,
        state_path=Path("data/synthetic/provider_state.json"),
    )
    summary = build_library(
        pool,
        args.library,
        target_per_cell=args.target_per_cell,
    )
    print(
        f"accepted={summary.accepted} rejected={summary.rejected} "
        f"errors={summary.errors} stopped_early={summary.stopped_early}"
    )
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
