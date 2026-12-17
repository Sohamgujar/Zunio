"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { ErrorBox } from "@/components/admin";
import { api, ApiError } from "@/lib/api";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/usage", label: "Token usage" },
  { href: "/admin/analytics", label: "API analytics" },
  { href: "/admin/tenants", label: "Businesses" },
  { href: "/admin/performance", label: "Performance" },
  { href: "/admin/plans", label: "Plans" },
  { href: "/admin/keys", label: "API keys" },
  { href: "/admin/logs", label: "Usage logs" },
  { href: "/admin/settings", label: "Settings" },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const router = useRouter();
  const [state, setState] = useState<"checking" | "ok" | "forbidden" | "error">("checking");

  // The backend enforces admin access; this probe only decides what to render.
  const isLogin = pathname === "/admin/login";

  const probe = useCallback(() => {
    setState("checking");
    api
      .adminHealth()
      .then(() => setState("ok"))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          router.replace(`/admin/login?next=${encodeURIComponent(pathnameRef.current)}`);
        } else if (err instanceof ApiError && err.status === 403) {
          setState("forbidden");
        } else {
          setState("error");
        }
      });
  }, [router]);

  useEffect(() => {
    if (isLogin) return;
    probe();
  }, [isLogin, probe]);

  async function logout() {
    try {
      await api.logout();
    } finally {
      router.replace("/admin/login");
    }
  }

  if (isLogin) return <>{children}</>;

  const active = (href: string) => (href === "/admin" ? pathname === href : pathname.startsWith(href));

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DFD5] pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-[#1F1C18]">Founder console</h1>
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex min-h-10 items-center rounded-full border border-[#E2D9CE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1F1C18]"
        >
          Log out
        </button>
        {state === "ok" && (
          <nav aria-label="Admin" className="-mx-1 flex w-full gap-1 overflow-x-auto px-1 pb-1">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active(t.href) ? "page" : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium ${
                  active(t.href) ? "bg-[#1B4332] text-white" : "text-[#5C554D] hover:bg-[#ECE6DC]"
                }`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="mt-6">
        {state === "ok" ? (
          children
        ) : state === "forbidden" ? (
          <div className="space-y-3">
            <ErrorBox message="Founder admin access required for this account." />
            <div className="flex flex-wrap gap-2">
              <Link
                href="/dashboard"
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2D9CE] bg-white px-4 py-2 text-xs font-semibold text-[#1F1C18]"
              >
                Back to dashboard
              </Link>
              <Link
                href="/admin/login"
                className="inline-flex min-h-10 items-center rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white"
              >
                Log in as admin
              </Link>
            </div>
          </div>
        ) : state === "error" ? (
          <ErrorBox message="Could not reach the backend API." onRetry={probe} />
        ) : (
          <p role="status" className="text-sm text-[#6B645C]">Checking access…</p>
        )}
      </div>
    </main>
  );
}
