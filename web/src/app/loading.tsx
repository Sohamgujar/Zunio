import { BrandMark } from "@/components/brand/BrandMark";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3.5 bg-[#F6F3EE] px-5 py-16 text-sm text-[#6B645C]"
    >
      <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-white shadow-sm">
        <span
          aria-hidden="true"
          className="absolute -inset-1.5 animate-ping rounded-2xl bg-[#74C69D]/30"
          style={{ animationDuration: "2s" }}
        />
        <BrandMark tone="reverse" className="relative h-6 w-6" />
      </div>
      <p className="text-xs font-medium tracking-wide text-[#6B645C]">Loading ZeroLeak…</p>
    </div>
  );
}
