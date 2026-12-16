import SectionHeader from "./SectionHeader";
import { Icon } from "./Icons";
import Reveal from "./Reveal";

const STEPS = [
  {
    icon: Icon.upload,
    t: "Add your rate card and hours",
    d: "Paste or upload your prices, services and timings once. Every price ZeroLeak quotes comes from here.",
  },
  {
    icon: Icon.qr,
    t: "Share your booking link",
    d: "Put the QR standee at your counter, the link in your Instagram bio, or the chat widget on your website.",
  },
  {
    icon: Icon.calendar,
    t: "Get confirmed bookings",
    d: "Customers get instant answers and pick a slot. You see every chat and booking in one inbox.",
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-24 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
      <SectionHeader
        eyebrow="How it works"
        title="Live in three simple steps"
        description="No technical setup and no new phone number to learn. You can be taking bookings the same day."
      />
      <ol className="mt-12 grid gap-5 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Reveal as="li" key={s.t} delay={i * 0.1} className="card-elevated relative rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF6F0] text-[#1B4332]">
                {s.icon("h-5 w-5")}
              </span>
              <span className="font-display text-sm font-semibold text-[#B8AEA0]">Step {i + 1}</span>
            </div>
            <h3 className="mt-5 text-lg font-semibold text-[#1F1C18]">{s.t}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#6B645C]">{s.d}</p>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}
