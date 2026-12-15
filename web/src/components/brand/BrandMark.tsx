/* eslint-disable @next/next/no-img-element */

/** ZeroLeak symbol: the chat bubble with a check. Artwork matches public/brand/zeroleak-symbol.svg. */
export function BrandMark({ className = "h-8 w-8", tone = "primary" }: { className?: string; tone?: "primary" | "reverse" }) {
  const bubble = tone === "reverse" ? "#F6F3EE" : "#1B4332";
  const check = tone === "reverse" ? "#A4DFBD" : "#40916C";
  return (
    <svg className={className} viewBox="0 0 512 512" aria-hidden="true">
      <path
        fill={bubble}
        d="M407 70 C365 32 311 12 246 12 C109 12 8 113 8 247 C8 302 26 349 59 389 L28 489 Q24 504 40 499 L168 464 C195 475 224 480 250 480 C386 480 487 379 487 246 Q487 207 475 178 L411 236 C413 333 341 403 247 403 Q210 403 172 385 L118 405 L138 353 C106 324 87 289 87 245 C87 157 155 88 246 88 Q300 88 341 119 Z"
      />
      <path
        fill={check}
        d="M141 239 Q134 230 148 230 Q199 228 235 263 C301 177 395 102 492 65 Q509 59 498 74 C407 154 333 239 265 340 Q248 363 228 342 Z"
      />
    </svg>
  );
}

/** Full ZeroLeak logo (symbol + wordmark). 2501×512 artwork, so width ≈ 4.88 × height. */
export function BrandLogo({ height = 32, tone = "primary" }: { height?: number; tone?: "primary" | "reverse" }) {
  const src = tone === "reverse" ? "/brand/zeroleak-horizontal-reverse.svg" : "/brand/zeroleak-horizontal.svg";
  return <img src={src} alt="ZeroLeak" height={height} width={Math.round((height * 2501) / 512)} className="block" style={{ height, width: "auto" }} />;
}
