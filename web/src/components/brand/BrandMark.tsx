/** ZeroLeak's own mark: a "Z" monogram on forest green. Matches app/icon.svg. */
export function BrandMark({ size = "md" }: { size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-7 w-7 rounded-lg" : "h-8 w-8 rounded-[10px]";
  const glyph = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-[#1B4332] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ${box}`}
    >
      <svg className={glyph} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3.5h10l-10 9h10" />
      </svg>
    </span>
  );
}
