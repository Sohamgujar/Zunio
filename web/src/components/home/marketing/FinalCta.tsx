"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { InstagramLogo, WhatsAppLogo } from "@/components/SocialLinks";
import { INSTAGRAM_URL, SITE, WHATSAPP_URL } from "@/lib/site";

export default function FinalCta() {
  const reduce = useReducedMotion();
  return (
    <section id="final-cta" className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: "some" }}
        className="rounded-3xl bg-[#1B4332] px-8 py-12 text-center text-white"
      >
        <h2 className="font-display text-3xl font-semibold">Let your front desk work nights too.</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-[#D8F3DC]/85">
          Set up in minutes. Add your prices, share your link, and start capturing bookings.
        </p>
        <Link href="/onboarding" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#1B4332] hover:bg-[#F6F3EE]">
          Start 7-day trial &rarr;
        </Link>
        {(WHATSAPP_URL || INSTAGRAM_URL) && (
          <div className="mt-6 flex flex-col items-center gap-3">
            <p className="text-xs text-[#D8F3DC]/80">Have a question first? Talk to a real person.</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {WHATSAPP_URL && (
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white">
                    <WhatsAppLogo className="h-4 w-4" />
                  </span>
                  Chat on WhatsApp
                </a>
              )}
              {INSTAGRAM_URL && (
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                  aria-label={`Follow ${SITE.productName} on Instagram`}
                >
                  <InstagramLogo className="h-5 w-5" color="#FFFFFF" />
                  @{SITE.instagramHandle}
                </a>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </section>
  );
}
