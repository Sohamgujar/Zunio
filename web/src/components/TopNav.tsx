"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";

import { useState } from "react";
import { BrandLogo } from "@/components/brand/BrandMark";
import { api } from "@/lib/api";
import { useSession } from "@/lib/useSession";

const AUTH_NAV_ITEMS = [
  { href: "/dashboard", label: "Inbox & Bookings", mobileLabel: "Inbox" },
  { href: "/onboarding", label: "Business Setup", mobileLabel: "Setup" },
];

const RECEPTIONIST_NAV_ITEMS = [
  { href: "/desk", label: "Reception Desk", mobileLabel: "Desk" },
];

const PUBLIC_NAV_ITEMS = [
  { href: "/#how-it-works", label: "How it works", mobileLabel: "How it works" },
  { href: "/#features", label: "Features", mobileLabel: "Features" },
  { href: "/#trust", label: "Security", mobileLabel: "Security" },
  { href: "/pricing", label: "Pricing", mobileLabel: "Pricing" },
  { href: "/#faq", label: "FAQ", mobileLabel: "FAQ" },
];

export function TopNav() {
  const pathname = usePathname();

  if (
    pathname.startsWith("/b/") ||
    pathname.startsWith("/q/") ||
    pathname.startsWith("/embed/") ||
    pathname === "/app" ||
    pathname.startsWith("/app/") ||
    pathname === "/desk" ||
    pathname.startsWith("/desk/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/accept-invite"
  ) {
    return null;
  }

  return <TopNavBar pathname={pathname} />;
}

function TopNavBar({ pathname }: { pathname: string }) {
  // Pages that need a session redirect on their own; the nav only reflects it.
  const { tenant, loading, logout } = useSession({ required: false });
  const reduce = useReducedMotion();
  const navItems = tenant
    ? tenant.staff_role === "receptionist"
      ? RECEPTIONIST_NAV_ITEMS
      : AUTH_NAV_ITEMS
    : PUBLIC_NAV_ITEMS;

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : href.startsWith("/#")
        ? false
        : pathname === href || pathname.startsWith(`${href}/`);

  const [endingImpersonation, setEndingImpersonation] = useState(false);
  const [impersonationError, setImpersonationError] = useState(false);

  async function stopImpersonating() {
    setEndingImpersonation(true);
    setImpersonationError(false);
    try {
      await api.stopImpersonation();
      window.location.replace("/admin");
    } catch {
      setEndingImpersonation(false);
      setImpersonationError(true);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6DFD5] bg-[#F6F3EE]/90 shadow-[0_1px_0_rgba(31,28,24,0.04)] backdrop-blur-md">
      {tenant?.impersonated_by ? (
        <div role="status" className="flex flex-wrap items-center justify-center gap-3 bg-[#B91C1C] px-4 py-1.5 text-xs font-medium text-white">
          <span>Impersonating {tenant.business_name} as {tenant.impersonated_by}. Actions are audit-logged.</span>
          <button type="button" disabled={endingImpersonation} onClick={() => void stopImpersonating()} className="rounded-full bg-white px-3 py-0.5 font-semibold text-[#B91C1C]">
            {endingImpersonation ? "Ending session..." : "Stop impersonating"}
          </button>
          {impersonationError && <span role="alert">Could not end impersonation. Try again.</span>}
        </div>
      ) : null}
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        {/* Left: Brand */}
        <Link href="/" aria-label="ZeroLeak home" className="group inline-flex min-h-11 shrink-0 items-center">
          <BrandLogo height={30} />
        </Link>

        {/* Center: Floating Pill Navigation */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-1 rounded-full border border-[#E6DFD5] bg-[#ECE6DC] p-1 md:flex"
        >
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex min-h-10 items-center rounded-full px-4 py-1.5 text-[13px] transition-colors ${
                  active
                    ? "font-semibold text-[#1B4332]"
                    : "font-medium text-[#5C554D] hover:text-[#1F1C18]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={reduce ? undefined : "nav-active-pill"}
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgba(31,28,24,0.06)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right: Status + Primary Action */}
        <div className="flex shrink-0 items-center gap-2.5">
          {tenant ? (
            <>
              <span
                data-testid="session-business"
                className="hidden max-w-[180px] items-center gap-1.5 truncate rounded-full bg-[#E8F3EC] px-3 py-1 text-[11px] font-semibold text-[#1B4332] sm:inline-flex"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2D6A4F]" />
                <span className="truncate">{tenant.business_name}</span>
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2D9CE] bg-white px-4 py-1.5 text-xs font-semibold text-[#1F1C18] transition-all hover:border-[#CFC4B5] hover:bg-[#FAF8F5] active:scale-[0.98]"
              >
                Log out
              </button>
            </>
          ) : loading ? null : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2D9CE] bg-white px-4 py-1.5 text-xs font-semibold text-[#1F1C18] transition-all hover:border-[#CFC4B5] hover:bg-[#FAF8F5] active:scale-[0.98]"
              >
                Log in
              </Link>
              <Link
                href="/onboarding"
                className="inline-flex min-h-10 items-center rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#143326] active:scale-[0.98]"
              >
                Start trial
              </Link>
            </>
          )}
        </div>
      </div>

      {tenant && (
        <div className="flex items-center justify-center border-t border-[#EAE3D9] bg-[#FBF9F6] px-4 py-1 sm:hidden">
          <span className="inline-flex max-w-full items-center gap-1.5 truncate text-[11px] font-semibold text-[#1B4332]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2D6A4F]" />
            <span className="truncate">{tenant.business_name}</span>
          </span>
        </div>
      )}

      {/* Mobile Pill Bar */}
      <nav
        aria-label="Mobile Primary"
        className="flex items-center justify-between gap-1 overflow-x-auto border-t border-[#EAE3D9] px-3 py-1.5 md:hidden"
      >
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-10 flex-1 items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-xs font-medium transition-colors ${
                active ? "bg-[#1B4332] text-white" : "text-[#5C554D] hover:bg-white/70"
              }`}
            >
              {item.mobileLabel}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
