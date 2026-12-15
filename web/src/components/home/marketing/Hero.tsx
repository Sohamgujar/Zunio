"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { WHATSAPP_COMING_SOON } from "@/lib/features";
import BookingCard from "./BookingCard";
import { Icon } from "./Icons";

const ASSURANCES = ["Set up in minutes", "Only quotes your own prices", "Cancel any time"];

export default function Hero() {
  const reduce = useReducedMotion();
  const rise = (delay = 0) =>
    ({
      initial: reduce ? false : { opacity: 0, y: 14 },
      animate: { opacity: 1, y: 0 },
      transition: { delay, duration: 0.5, ease: "easeOut" },
    }) as const;

  return (
    <section className="relative overflow-hidden border-b border-[#E6DFD5]">
      {/* Quiet background: a soft grid fading out, no moving parts. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(#E6DFD5_1px,transparent_1px),linear-gradient(90deg,#E6DFD5_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]"
      />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pb-24 sm:pt-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
        <div>
          <motion.p
            {...rise()}
            className="inline-flex items-center gap-2 rounded-full border border-[#D6E9DC] bg-[#EEF6F0] px-3 py-1 text-xs font-semibold text-[#1B4332]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#2D6A4F]" />
            {WHATSAPP_COMING_SOON ? "AI front desk for local businesses" : "AI front desk on WhatsApp and the web"}
          </motion.p>
          <motion.h1
            {...rise(0.05)}
            className="font-display mt-5 text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-[#1F1C18] sm:text-6xl"
          >
            Answer every customer.
            <br />
            <span className="text-[#1B4332]">Book every visit.</span>
          </motion.h1>
          <motion.p {...rise(0.1)} className="mt-6 max-w-xl text-lg leading-relaxed text-[#5C554D]">
            ZeroLeak replies to enquiries in seconds, quotes prices only from your own rate card, and
            books open slots around the clock, for clinics, salons, spas, classes and consultants.
          </motion.p>
          <motion.div {...rise(0.15)} className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/onboarding"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#1B4332] px-7 text-sm font-semibold text-white shadow-[0_12px_28px_-14px_rgba(27,67,50,0.8)] transition-colors hover:bg-[#143326]"
            >
              Start 7-day trial
              {Icon.arrowRight("h-4 w-4")}
            </Link>
            <Link
              href="/#how-it-works"
              className="inline-flex min-h-12 items-center rounded-full border border-[#D9D0C3] bg-white px-7 text-sm font-semibold text-[#1F1C18] transition-colors hover:border-[#BFB4A4]"
            >
              See how it works
            </Link>
          </motion.div>
          <motion.ul {...rise(0.2)} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#5C554D]">
            {ASSURANCES.map((a) => (
              <li key={a} className="inline-flex items-center gap-2">
                <span className="text-[#2D6A4F]">{Icon.check("h-4 w-4")}</span>
                {a}
              </li>
            ))}
          </motion.ul>
        </div>

        <motion.div {...rise(0.2)} className="relative mx-auto w-full max-w-md">
          <BookingCard />
        </motion.div>
      </div>
    </section>
  );
}
