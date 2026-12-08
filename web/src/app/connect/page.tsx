"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, ApiError, type ConnectPreview } from "@/lib/api";
import { loginHref, useSession } from "@/lib/useSession";
import { SITE } from "@/lib/site";
import { hostOf, PENDING_CONNECT_KEY } from "@/lib/connect";

function TeamContact() {
  return SITE.supportEmail ? (
    <a href={`mailto:${SITE.supportEmail}`} className="font-semibold text-[#1B4332] underline">
      contact the ZeroLeak team
    </a>
  ) : (
    <span className="font-semibold">contact the ZeroLeak team</span>
  );
}

function ConnectFlow() {
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  const { tenant, loading: sessionLoading } = useSession({ required: false });

  const [preview, setPreview] = useState<ConnectPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("This connect link is missing its code. Open your website and click Connect again.");
      return;
    }
    api
      .connectPreview(token)
      .then((p) => {
        setPreview(p);
        try {
          window.localStorage.setItem(
            PENDING_CONNECT_KEY,
            JSON.stringify({ t: token, origin: p.origin, saved_at: Date.now() })
          );
        } catch {
          // storage blocked: the owner can still finish here
        }
      })
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not open this connect link.")
      );
  }, [token]);

  const connect = async () => {
    if (!tenant || !preview || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.connectSite(tenant.id, token);
      try {
        window.localStorage.removeItem(PENDING_CONNECT_KEY);
      } catch {
        // ignore
      }
      setDone(res.redirect_url);
      window.setTimeout(() => window.location.assign(res.redirect_url), 1500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not connect this website.");
    } finally {
      setBusy(false);
    }
  };

  const host = preview ? hostOf(preview.origin) : "";
  const here = `/connect?t=${encodeURIComponent(token)}`;
  const takenByOther =
    !!preview?.taken &&
    !!tenant &&
    preview.connected_business_name !== null &&
    preview.connected_business_name !== tenant.business_name;

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="card-elevated rounded-3xl p-6">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
          Connect with ZeroLeak
        </p>

        {!preview && !error && <p className="mt-3 text-sm text-[#6B645C]">Checking this link…</p>}

        {preview && (
          <>
            <h1 className="mt-1 font-display text-2xl font-semibold text-[#1F1C18]">
              Connect <span className="break-all">{host}</span>
            </h1>
            <p className="mt-2 text-sm text-[#575049]">
              Your website will show your ZeroLeak chat and token buttons. Customers chat and get
              tokens on ZeroLeak, and everything shows up in your dashboard and reception desk.
            </p>
            <ul className="mt-4 space-y-1.5 rounded-2xl bg-[#F6F3EE] p-4 text-xs text-[#575049]">
              <li>✓ &ldquo;Chat &amp; Book&rdquo; and &ldquo;Get a token&rdquo; buttons on {host}</li>
              <li>✓ One website belongs to one business</li>
              <li>✓ Disconnect any time from your dashboard</li>
            </ul>
            <p className="mt-3 text-xs text-[#6B645C]">
              Want chat and tokens to run inside your own website&apos;s pages instead? <TeamContact />{" "}
              and we&apos;ll set it up for you.
            </p>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#F2C6B8] bg-[#FDF2EE] px-4 py-2.5 text-sm text-[#A33D1E]"
          >
            {error}
          </div>
        )}

        {done && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[#D4E2D9] bg-[#E8F3EC] px-4 py-3 text-sm text-[#1B4332]"
          >
            Connected! Taking you back to {host}…{" "}
            <a href={done} className="font-semibold underline">
              Go now
            </a>
          </div>
        )}

        {preview && !done && (
          <div className="mt-5 space-y-2">
            {sessionLoading ? (
              <p className="text-sm text-[#6B645C]">Checking your ZeroLeak login…</p>
            ) : !tenant ? (
              <>
                <p className="text-sm text-[#1F1C18]">
                  Log in to the ZeroLeak business that owns {host}. New to ZeroLeak? Register your
                  business first. We&apos;ll keep this connection waiting in your dashboard.
                </p>
                <Link
                  href={loginHref(here)}
                  className="block w-full rounded-xl bg-[#1B4332] py-3 text-center text-sm font-semibold text-white hover:bg-[#143326]"
                >
                  Log in to connect
                </Link>
                <Link
                  href="/onboarding"
                  className="block w-full rounded-xl border border-[#E5DEC9] bg-white py-3 text-center text-sm font-semibold text-[#1B4332] hover:bg-[#F8FBF9]"
                >
                  Register my business
                </Link>
              </>
            ) : tenant.staff_role === "receptionist" ? (
              <p className="text-sm text-[#A33D1E]">
                Only the business owner can connect a website. Ask them to open this link.
              </p>
            ) : takenByOther ? (
              <p className="text-sm text-[#A33D1E]">
                {host} is already connected to another ZeroLeak business. If it&apos;s yours,{" "}
                <TeamContact />.
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={connect}
                  disabled={busy}
                  className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-50"
                >
                  {busy ? "Connecting…" : `Allow: connect to ${tenant.business_name}`}
                </button>
                <a
                  href={preview.return_url}
                  className="block w-full py-2 text-center text-xs font-medium text-[#6B645C] underline"
                >
                  Cancel and go back
                </a>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ConnectPage() {
  return (
    <Suspense
      fallback={<div className="mx-auto max-w-md px-4 py-16 text-center text-sm">Loading…</div>}
    >
      <ConnectFlow />
    </Suspense>
  );
}
