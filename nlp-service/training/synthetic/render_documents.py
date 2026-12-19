"""CLI entrypoint for rendering synthetic supporting documents."""
from __future__ import annotations

from collections.abc import Sequence

from training.synthetic.documents import runner


def main(argv: Sequence[str] | None = None) -> int:
    """Render planned documents and append manifest records."""
    return runner.main(argv)


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
