"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { WHATSAPP_COMING_SOON } from "@/lib/features";
import { SITE } from "@/lib/site";
import SectionHeader from "./SectionHeader";
import Reveal from "./Reveal";

const FAQS = [
  {
    q: "Will it ever make up a price?",
    a: "No. ZeroLeak only quotes prices from the rate card you upload. If a customer asks about something that isn't there, or asks for a discount, the conversation is passed to you.",
  },
  {
    q: "Which languages does it reply in?",
    a: "English, Hindi, Marathi and Hinglish. It matches the language each customer writes in.",
  },
  {
    q: "Do I stay in control of what's sent?",
    a: "Yes. With draft mode on, you approve or edit replies before they go out. You can also step into any conversation from your inbox at any time.",
  },
  {
    q: "Where do my customers chat with it?",
    a: WHATSAPP_COMING_SOON
      ? "Through your booking link, a QR standee at your counter, and a chat widget on your website. WhatsApp support is coming soon."
      : "On your WhatsApp Business number, your booking link, a QR standee at your counter, and a chat widget on your website.",
  },
  {
    q: "How is my customers' data protected?",
    a: "Data is kept separate for each business, passwords are stored hashed and connection tokens are encrypted. We never sell data or use it for advertising. See our Privacy Policy for details.",
  },
  {
    q: "How long does setup take?",
    a: "Most businesses finish in a few minutes: add your services, prices and hours, then share your booking link.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes. You can cancel before your next billing date, and you keep access until the end of the period you've paid for.",
  },
];

export default function FaqAccordion() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-24 border-t border-[#E6DFD5] bg-[#FBF9F6]">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <SectionHeader
            eyebrow="FAQ"
            title="Questions, answered"
            description={
              <>
                Can&apos;t find what you need? Email{" "}
                <a href={`mailto:${SITE.supportEmail}`} className="font-medium text-[#1B4332] underline underline-offset-4">
                  {SITE.supportEmail}
                </a>{" "}
                and a real person will get back to you.
              </>
            }
          />
        </div>
        <Reveal delay={0.1} className="divide-y divide-[#E6DFD5] rounded-2xl border border-[#E6DFD5] bg-white">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q}>
                <h3>
                  <button
                    type="button"
                    id={`faq-trigger-${i}`}
                    aria-controls={`faq-panel-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    className="flex min-h-14 w-full items-center justify-between gap-4 px-6 py-4 text-left text-base font-semibold text-[#1F1C18]"
                  >
                    {f.q}
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#E6DFD5] text-[#1B4332] transition-transform duration-200 ${isOpen ? "rotate-45" : ""}`}
                    >
                      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M8 3v10M3 8h10" />
                      </svg>
                    </span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`faq-panel-${i}`}
                      role="region"
                      aria-labelledby={`faq-trigger-${i}`}
                      initial={reduce ? false : { height: 0, opacity: 0 }}
                      animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                      exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <p className="px-6 pb-5 text-[15px] leading-relaxed text-[#6B645C]">{f.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
