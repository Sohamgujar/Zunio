import Link from "next/link";
import { WHATSAPP_COMING_SOON } from "@/lib/features";
import { SITE } from "@/lib/site";
import SectionHeader from "./SectionHeader";
import { Icon } from "./Icons";
import Reveal from "./Reveal";

const PILLARS = [
  {
    icon: Icon.shieldCheck,
    t: "No made-up answers",
    d: "ZeroLeak only quotes prices and facts from what you've given it. If a reply can't be verified, it's held back and sent to you instead.",
  },
  {
    icon: Icon.hand,
    t: "You stay in control",
    d: "Turn on draft mode to approve or edit replies before they go out, and take over any conversation from your inbox at any time.",
  },
  {
    icon: Icon.lock,
    t: "Your data is protected",
    d: "Passwords are stored hashed and connection tokens are encrypted. Each business's data is kept separate, and we never sell data or use it for ads.",
  },
  {
    icon: Icon.plug,
    t: "Official integrations",
    d: WHATSAPP_COMING_SOON
      ? "Messaging and calendar connections use official, permission-based APIs. You can disconnect them at any time."
      : "WhatsApp runs on Meta's official WhatsApp Business Platform, and connections are permission-based. You can disconnect them at any time.",
  },
];

export default function TrustSection() {
  return (
    <section id="trust" className="scroll-mt-24 bg-[#173A2B] text-white">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeader
          tone="dark"
          eyebrow="Trust & security"
          title="Built to be trusted with your customers"
          description="Your customers are talking to your business. ZeroLeak is designed so that every reply is one you'd be happy to send yourself."
        />
        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          {PILLARS.map((p, i) => (
            <Reveal key={p.t} delay={(i % 2) * 0.1} className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#95D5B2]/15 text-[#B7E4C7]">
                {p.icon("h-5 w-5")}
              </span>
              <h3 className="mt-5 text-lg font-semibold">{p.t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#D8F3DC]/75">{p.d}</p>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-5 grid gap-5 rounded-2xl border border-white/10 bg-white/[0.04] p-6 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex items-start gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#95D5B2]/15 text-[#B7E4C7]">
              {Icon.building("h-5 w-5")}
            </span>
            <div>
              <h3 className="text-lg font-semibold">A registered Indian business you can reach</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-[#D8F3DC]/75">
                ZeroLeak is operated by {SITE.legalName}, {SITE.jurisdiction}. We follow India&apos;s Digital
                Personal Data Protection Act, 2023, and a real person answers{" "}
                <a href={`mailto:${SITE.supportEmail}`} className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
                  {SITE.supportEmail}
                </a>
                .
              </p>
            </div>
          </div>
          <nav aria-label="Policies" className="flex flex-wrap gap-2 md:justify-end">
            {[
              { href: "/privacy", label: "Privacy Policy" },
              { href: "/terms", label: "Terms" },
              { href: "/data-deletion", label: "Data deletion" },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex min-h-10 items-center rounded-full border border-white/20 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </Reveal>
      </div>
    </section>
  );
}
