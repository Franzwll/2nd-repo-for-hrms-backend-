/**
 * ESS brand mark — a solid ID-badge glyph with the person punched out.
 * Mirrors the admin module icons (solid shape, negative-space cut) without
 * borrowing the admin's literal dashboard mark.
 */
export function EssBrandMark({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
    >
      <path d="M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 4.25a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5ZM7.1 18.5h9.8c-.6-2.3-2.4-3.9-4.9-3.9s-4.3 1.6-4.9 3.9Z" />
    </svg>
  );
}
