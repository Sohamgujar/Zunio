"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand/BrandMark";
import { SITE } from "@/lib/site";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#how-it-works", label: "How it works" },
      { href: "/#features", label: "Features" },
      { href: "/#trust", label: "Security" },
      { href: "/pricing", label: "Pricing" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "Get started",
    links: [
      { href: "/onboarding", label: "Start 7-day trial" },
      { href: "/login", label: "Log in" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
      { href: "/data-deletion", label: "Data deletion" },
    ],
  },
];

export function SiteFooter() {
  const pathname = usePathname();
  // The embeddable widget and standalone booking view have no footer.
  if (
    pathname.startsWith("/embed/") ||
    pathname.startsWith("/b/") ||
    pathname.startsWith("/q/") ||
    pathname === "/app" ||
    pathname.startsWith("/app/")
  )
    return null;

  return (
    <footer className="border-t border-[#E6DFD5] bg-[#F2EEE7]">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr]">
          <div>
            <Link href="/" aria-label="ZeroLeak home" className="inline-flex items-center">
              <BrandLogo height={32} />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#6B645C]">
              The AI front desk for local businesses: instant answers from your own rate card, and bookings around
              the clock.
            </p>
            <dl className="mt-6 space-y-1.5 text-sm text-[#3D3832]">
              <div>
                <dt className="text-[#7D756B]">Registered office</dt>
                <dd>{SITE.address}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-[#7D756B]">Udyam registration</dt>
                <dd>{SITE.udyamNumber}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-[#7D756B]">Email</dt>
                <dd>
                  <a href={`mailto:${SITE.supportEmail}`} className="hover:text-[#1B4332] hover:underline">
                    {SITE.supportEmail}
                  </a>
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-[#7D756B]">Phone</dt>
                <dd>
                  <a href={`tel:${SITE.supportPhone.replace(/\s+/g, "")}`} className="hover:text-[#1B4332] hover:underline">
                    {SITE.supportPhone}
                  </a>
                </dd>
              </div>
            </dl>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {COLUMNS.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7D756B]">{col.title}</p>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-sm text-[#3D3832] transition-colors hover:text-[#1B4332]">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-[#E0D8CC] pt-6 text-xs text-[#7D756B] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.legalName}. All rights reserved.
          </p>
          <p>
            Grievance officer: {SITE.grievanceOfficer} · {SITE.jurisdiction}
          </p>
        </div>
      </div>
    </footer>
  );
}
