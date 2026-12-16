"use client";

import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { WHATSAPP_COMING_SOON } from "@/lib/features";
import BookingCard from "./BookingCard";
import { Icon } from "./Icons";

const ASSURANCES = ["Set up in minutes", "Only quotes your own prices", "Cancel any time"];

export default function Hero() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);

  // Green spotlight that follows the pointer, plus soft blobs that drift against it.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const px = useMotionValue(-400);
  const py = useMotionValue(-400);
  const smx = useSpring(mx, { stiffness: 90, damping: 18 });
  const smy = useSpring(my, { stiffness: 90, damping: 18 });
  const blobX = useTransform(smx, [-0.5, 0.5], [-40, 40]);
  const blobY = useTransform(smy, [-0.5, 0.5], [-30, 30]);
  const blobXr = useTransform(blobX, (v) => -v);
  const blobYr = useTransform(blobY, (v) => -v);
  const spot = useMotionTemplate`radial-gradient(420px circle at ${px}px ${py}px, rgba(116,198,157,0.30), transparent 70%)`;

  const onMove = (e: React.PointerEvent) => {
    if (reduce || e.pointerType === "touch" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    px.set(e.clientX - r.left);
    py.set(e.clientY - r.top);
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
    px.set(-400);
    py.set(-400);
  };
  const rise = (delay = 0) =>
    ({
      initial: reduce ? false : { opacity: 0, y: 14 },
      animate: { opacity: 1, y: 0 },
      transition: { delay, duration: 0.5, ease: "easeOut" },
    }) as const;

  return (
    <section
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative overflow-hidden border-b border-[#E6DFD5]"
    >
      {/* Quiet background: a soft grid fading out, no moving parts. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(#E6DFD5_1px,transparent_1px),linear-gradient(90deg,#E6DFD5_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]"
      />
      <motion.div aria-hidden="true" data-hero-spot className="pointer-events-none absolute inset-0" style={{ background: spot }} />
      <motion.div aria-hidden="true" style={{ x: blobX, y: blobY }} className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 sm:h-[30rem] sm:w-[30rem]">
        <div className="blob-drift h-full w-full rounded-full bg-[#74C69D]/30 blur-3xl" />
      </motion.div>
      <motion.div aria-hidden="true" style={{ x: blobXr, y: blobYr }} className="pointer-events-none absolute -right-20 bottom-0 h-60 w-60 sm:h-[26rem] sm:w-[26rem]">
        <div className="blob-drift-b h-full w-full rounded-full bg-[#40916C]/15 blur-3xl" />
      </motion.div>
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
