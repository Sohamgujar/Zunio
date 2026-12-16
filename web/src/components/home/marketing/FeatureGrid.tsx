import { GCAL_COMING_SOON, WHATSAPP_COMING_SOON } from "@/lib/features";
import SectionHeader from "./SectionHeader";
import { Icon } from "./Icons";
import Reveal from "./Reveal";

const FEATURES = [
  {
    icon: Icon.shieldCheck,
    t: "Verified prices only",
    d: "Every quote is checked against your rate card. Discount requests and anything unclear go to you.",
  },
  {
    icon: Icon.language,
    t: "Speaks your customers' language",
    d: "Replies in English, Hindi, Marathi and Hinglish, matching how each customer writes.",
  },
  {
    icon: Icon.moon,
    t: "Books after hours",
    d: "Late-night and Sunday enquiries turn into confirmed appointments instead of missed calls.",
  },
  {
    icon: Icon.refresh,
    t: "Automatic follow-ups",
    d: "Politely nudges customers who go quiet, so fewer enquiries slip away.",
  },
  {
    icon: Icon.report,
    t: "Owner summaries",
    d: WHATSAPP_COMING_SOON
      ? "A daily summary and a weekly bookings report, so you always know what happened."
      : "A daily WhatsApp summary and a weekly bookings report, so you always know what happened.",
  },
  {
    icon: Icon.calendar,
    t: "Calendar sync",
    d: GCAL_COMING_SOON
      ? "Bookings land in your ZeroLeak calendar. Google Calendar sync is coming soon."
      : "Two-way Google Calendar sync keeps your availability accurate.",
    soon: GCAL_COMING_SOON,
  },
];

export default function FeatureGrid() {
  return (
    <section id="features" className="scroll-mt-24 border-y border-[#E6DFD5] bg-[#FBF9F6]">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeader
          eyebrow="Features"
          title="Everything your front desk does, without the wait"
          description="ZeroLeak handles the repetitive questions and bookings, and hands the rest to you."
        />
        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-[#E6DFD5] bg-[#E6DFD5] sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.t} delay={(i % 3) * 0.08} y={0} className="bg-white p-6 sm:p-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF6F0] text-[#1B4332]">
                {f.icon("h-5 w-5")}
              </span>
              <h3 className="mt-5 flex items-center gap-2 text-base font-semibold text-[#1F1C18]">
                {f.t}
                {"soon" in f && f.soon ? (
                  <span className="rounded-full bg-[#F3EEE6] px-2 py-0.5 text-[11px] font-semibold text-[#6B645C]">Soon</span>
                ) : null}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#6B645C]">{f.d}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
