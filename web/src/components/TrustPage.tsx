import Link from "next/link";
import type { ReactNode } from "react";
import { SITE } from "@/lib/site";

export function sectionId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const LEGAL_PAGES = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/data-deletion", label: "Data deletion" },
];

export function TrustPage({
  title,
  intro,
  eyebrow = "Legal",
  maxWidthClass = "max-w-3xl",
  showLastUpdated = true,
  toc,
  current,
  children,
}: {
  title: string;
  intro?: ReactNode;
  eyebrow?: string;
  maxWidthClass?: string;
  showLastUpdated?: boolean;
  /** Section headings, in order, for the "On this page" list. */
  toc?: string[];
  /** href of this page, to mark it in the legal pages switcher. */
  current?: string;
  children: ReactNode;
}) {
  const withToc = Boolean(toc?.length);
  return (
    <main>
      <header className="border-b border-[#E6DFD5] bg-[#FBF9F6]">
        <div className={`mx-auto px-5 py-12 sm:px-8 sm:py-16 ${withToc ? "max-w-6xl" : maxWidthClass}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C25934]">{eyebrow}</p>
          <h1 className="font-display mt-3 text-4xl font-semibold tracking-tight text-[#1F1C18] sm:text-5xl">{title}</h1>
          {showLastUpdated && <p className="mt-3 text-sm text-[#7D756B]">Last updated: {SITE.lastUpdated}</p>}
          {intro && <div className="mt-6 max-w-3xl text-base leading-relaxed text-[#3D3832]">{intro}</div>}
          {current ? (
            <nav aria-label="Legal pages" className="mt-8 flex flex-wrap gap-2">
              {LEGAL_PAGES.map((p) => (
                <Link
                  key={p.href}
                  href={p.href}
                  aria-current={p.href === current ? "page" : undefined}
                  className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors ${
                    p.href === current
                      ? "bg-[#1B4332] text-white"
                      : "border border-[#E6DFD5] bg-white text-[#3D3832] hover:border-[#BFB4A4]"
                  }`}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
      </header>

      {withToc ? (
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[220px_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-24">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7D756B]">On this page</p>
              <ol className="mt-4 space-y-1 border-l border-[#E6DFD5]">
                {toc!.map((h) => (
                  <li key={h}>
                    <a
                      href={`#${sectionId(h)}`}
                      className="-ml-px block border-l border-transparent py-1.5 pl-4 text-sm text-[#6B645C] transition-colors hover:border-[#1B4332] hover:text-[#1F1C18]"
                    >
                      {h}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>
          <div className="max-w-3xl space-y-10 text-[15px] leading-relaxed text-[#3D3832]">{children}</div>
        </div>
      ) : (
        <div className={`mx-auto ${maxWidthClass} space-y-8 px-5 py-12 text-[15px] leading-relaxed text-[#3D3832] sm:px-8 sm:py-16`}>
          {children}
        </div>
      )}
    </main>
  );
}

export function TrustSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section id={sectionId(heading)} className="scroll-mt-24">
      <h2 className="font-display text-xl font-semibold text-[#1F1C18] sm:text-2xl">{heading}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function ContactCard() {
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-2xl border border-[#E6DFD5] bg-white p-5 sm:grid-cols-[auto_1fr]">
      <dt className="text-sm text-[#7D756B]">Legal entity</dt>
      <dd className="font-medium text-[#1F1C18]">{SITE.legalName}</dd>
      <dt className="text-sm text-[#7D756B]">Udyam registration number</dt>
      <dd className="font-medium text-[#1F1C18]">{SITE.udyamNumber}</dd>
      <dt className="text-sm text-[#7D756B]">Registered address</dt>
      <dd className="font-medium text-[#1F1C18]">{SITE.address}</dd>
      <dt className="text-sm text-[#7D756B]">Email</dt>
      <dd>
        <a href={`mailto:${SITE.supportEmail}`} className="font-medium text-[#1B4332] underline underline-offset-4">
          {SITE.supportEmail}
        </a>
      </dd>
      <dt className="text-sm text-[#7D756B]">Phone</dt>
      <dd>
        <a href={`tel:${SITE.supportPhone.replace(/\s+/g, "")}`} className="font-medium text-[#1B4332] underline underline-offset-4">
          {SITE.supportPhone}
        </a>
      </dd>
      <dt className="text-sm text-[#7D756B]">Grievance officer</dt>
      <dd className="font-medium text-[#1F1C18]">{SITE.grievanceOfficer}</dd>
    </dl>
  );
}

export function DraftNotice() {
  return (
    <p className="rounded-md border border-[#E9C46A] bg-[#FDF6E3] px-3 py-2 text-xs text-[#6B4F00]">
      Draft template. Items in [square brackets] must be filled in by the business owner, and
      this page should be reviewed by a lawyer before launch.
    </p>
  );
}
