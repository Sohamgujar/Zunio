import Link from "next/link";
import { SITE } from "@/lib/site";
import SectionHeader from "./SectionHeader";
import { Icon } from "./Icons";
import Reveal from "./Reveal";

const INCLUDED = [
  "Answers from your own rate card and FAQs",
  "English, Hindi, Marathi and Hinglish",
  "Booking link, website chat and counter QR",
  "Booking confirmations and reminders",
  "Owner inbox: approve, edit or take over",
  "Automatic follow-ups",
];

/** Shown while final plan prices are being set (see PRICING_PUBLISHED in lib/features.ts). */
export default function PricingPlaceholder({ showHeader = true }: { showHeader?: boolean }) {
  return (
    <div>
      {showHeader ? (
        <SectionHeader
          eyebrow="Pricing"
          title="Simple monthly plans"
          description="Plans are priced by how many AI replies your business needs. Every plan starts with a 7-day trial."
        />
      ) : null}
      <Reveal className={`card-elevated grid overflow-hidden rounded-2xl lg:grid-cols-[1.2fr_1fr] ${showHeader ? "mt-12" : ""}`}>
        <div className="p-7 sm:p-9">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#FBF1EC] px-3 py-1 text-xs font-semibold text-[#A84A28]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C25934]" />
            New plans coming soon
          </span>
          <h3 className="font-display mt-5 text-2xl font-semibold text-[#1F1C18] sm:text-3xl">
            We&apos;re finalising our plans
          </h3>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#6B645C]">
            Updated pricing will be published here shortly. You can start your trial today, or write to us and
            we&apos;ll share the plan that fits your business.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/onboarding"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1B4332] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#143326]"
            >
              Start 7-day trial
              {Icon.arrowRight("h-4 w-4")}
            </Link>
            <a
              href={`mailto:${SITE.supportEmail}?subject=${encodeURIComponent("Pricing enquiry")}`}
              className="inline-flex min-h-11 items-center rounded-full border border-[#D9D0C3] bg-white px-6 text-sm font-semibold text-[#1F1C18] transition-colors hover:border-[#BFB4A4]"
            >
              Ask about pricing
            </a>
          </div>
        </div>
        <div className="border-t border-[#E6DFD5] bg-[#FBF9F6] p-7 sm:p-9 lg:border-l lg:border-t-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7D756B]">Every plan includes</p>
          <ul className="mt-5 space-y-3">
            {INCLUDED.map((x) => (
              <li key={x} className="flex gap-3 text-[15px] text-[#3D3832]">
                <span className="mt-0.5 text-[#2D6A4F]">{Icon.check("h-4 w-4")}</span>
                {x}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </div>
  );
}
