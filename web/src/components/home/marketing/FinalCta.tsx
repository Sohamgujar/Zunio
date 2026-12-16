import Link from "next/link";
import { SITE } from "@/lib/site";
import { Icon } from "./Icons";
import Reveal from "./Reveal";

export default function FinalCta() {
  return (
    <section id="final-cta" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
      <Reveal className="relative overflow-hidden rounded-3xl bg-[#1B4332] px-7 py-12 text-white sm:px-12 sm:py-16">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#40916C]/30 blur-3xl" />
        <div className="relative grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div>
            <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">
              Stop losing customers to slow replies.
            </h2>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-[#D8F3DC]/85">
              Add your prices, share your link, and let ZeroLeak answer and book while you focus on your work.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:flex-col md:items-end">
            <Link
              href="/onboarding"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-[#1B4332] transition-colors hover:bg-[#F6F3EE]"
            >
              Start 7-day trial
              {Icon.arrowRight("h-4 w-4")}
            </Link>
            <a
              href={`mailto:${SITE.supportEmail}`}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/25 px-7 text-sm font-semibold text-white transition-colors hover:bg-white/10"
            >
              Talk to us
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
