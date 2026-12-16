import type { ReactNode } from "react";
import Reveal from "./Reveal";

export default function SectionHeader({
  eyebrow,
  title,
  description,
  align = "left",
  tone = "light",
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "left" | "center";
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <Reveal className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${dark ? "text-[#95D5B2]" : "text-[#C25934]"}`}>
        {eyebrow}
      </p>
      <h2 className={`font-display mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl ${dark ? "text-white" : "text-[#1F1C18]"}`}>
        {title}
      </h2>
      {description ? (
        <p className={`mt-4 text-base leading-relaxed ${dark ? "text-[#D8F3DC]/80" : "text-[#6B645C]"}`}>{description}</p>
      ) : null}
    </Reveal>
  );
}
