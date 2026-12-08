"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api, ApiError, type ConnectedSite } from "@/lib/api";
import { hostOf, readPendingConnect, type PendingConnect } from "@/lib/connect";
import { SITE } from "@/lib/site";

/**
 * "Your website" on the dashboard: the widget snippet, a one-click way to connect a website,
 * the connected websites, and a banner to finish a connection started before registering.
 * With `bannerOnly`, only that banner shows (the full panel sits under "Link, QR & Website").
 */
export function ConnectedSitesPanel({
  tenantId,
  bannerOnly = false,
}: {
  tenantId: string;
  bannerOnly?: boolean;
}) {
  const [sites, setSites] = useState<ConnectedSite[]>([]);
  const [widgetSrc, setWidgetSrc] = useState("");
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [siteUrl, setSiteUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.listSites(tenantId);
      setSites(res.sites);
      setWidgetSrc(res.widget_src);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your websites.");
    }
  }, [tenantId]);

  useEffect(() => {
    setPending(readPendingConnect());
    if (!bannerOnly) void load();
  }, [load, bannerOnly]);

  const snippet = `<script src="${widgetSrc || "/widget.js"}" async></script>`;

  const openSetup = () => {
    const raw = siteUrl.trim();
    if (!raw) return;
    let url: URL;
    try {
      url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    } catch {
      setError("Enter your website address, like ludus.in");
      return;
    }
    url.searchParams.set("zeroleak", "connect");
    window.open(url.toString(), "_blank", "noopener");
  };

  const disconnect = async (site: ConnectedSite) => {
    if (!window.confirm(`Disconnect ${hostOf(site.origin)}? Its ZeroLeak buttons will disappear.`)) {
      return;
    }
    setBusyId(site.id);
    try {
      await api.disconnectSite(tenantId, site.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not disconnect.");
    } finally {
      setBusyId(null);
    }
  };

  const banner = pending && !sites.some((s) => s.origin === pending.origin) && (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4E2D9] bg-[#E8F3EC] px-4 py-3 text-sm text-[#1B4332]">
      <span>
        Finish connecting <span className="font-semibold">{hostOf(pending.origin)}</span> to ZeroLeak.
      </span>
      <Link
        href={`/connect?t=${encodeURIComponent(pending.t)}`}
        className="rounded-full bg-[#1B4332] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#143326]"
      >
        Finish connecting →
      </Link>
    </div>
  );

  if (bannerOnly) return banner || null;

  return (
    <section className="card-elevated mt-5 rounded-3xl p-5">
      {banner}
      <h2 className="font-display text-base font-semibold text-[#1F1C18]">Your website</h2>
      <p className="mt-1 text-xs text-[#6B645C]">
        Connect your own website so it shows your ZeroLeak chat and token buttons. Customers chat and
        get tokens on ZeroLeak; you see everything here and on the reception desk.
      </p>

      <ol className="mt-4 space-y-3 text-xs text-[#575049]">
        <li>
          <span className="font-semibold text-[#1F1C18]">1. Paste this once</span> before{" "}
          <code>&lt;/body&gt;</code> on your website:
          <div className="mt-1.5 flex items-center gap-2">
            <code className="flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-[#1F1C18] px-3 py-2 font-mono text-[11px] text-[#E8F3EC]">
              {snippet}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(snippet).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                });
              }}
              className="rounded-full border border-[#E5DEC9] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4332]"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </li>
        <li>
          <span className="font-semibold text-[#1F1C18]">2. Click Connect on your website.</span> Enter
          its address; it opens with a &ldquo;Connect with ZeroLeak&rdquo; button.
          <form
            className="mt-1.5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              openSetup();
            }}
          >
            <input
              type="text"
              inputMode="url"
              placeholder="yourwebsite.com"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              className="flex-1 rounded-xl border border-[#E5DEC9] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
            >
              Open &amp; connect ↗
            </button>
          </form>
        </li>
      </ol>

      {error && (
        <p role="alert" className="mt-3 text-xs text-[#A33D1E]">
          {error}
        </p>
      )}

      <div className="mt-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B645C]">
          Connected websites
        </h3>
        {sites.length === 0 ? (
          <p className="mt-2 text-xs text-[#6B645C]">None yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[#EFEAE2] rounded-2xl border border-[#EFEAE2]">
            {sites.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <a
                    href={s.origin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-[#1F1C18] underline"
                  >
                    {hostOf(s.origin)}
                  </a>
                  <p className="mt-0.5 text-[11px] text-[#6B645C]">
                    {s.integrated
                      ? "Integrated: chat and tokens run inside your website (set up by ZeroLeak)"
                      : "Chat and tokens open on ZeroLeak"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void disconnect(s)}
                  className="rounded-full border border-[#F2C6B8] bg-white px-3 py-1 text-xs font-medium text-[#A33D1E] disabled:opacity-50"
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 text-[11px] text-[#6B645C]">
        Want chat and tokens inside your own website&apos;s pages (your own design)?{" "}
        {SITE.supportEmail ? (
          <a href={`mailto:${SITE.supportEmail}`} className="font-semibold text-[#1B4332] underline">
            Contact the ZeroLeak team
          </a>
        ) : (
          <span className="font-semibold">Contact the ZeroLeak team</span>
        )}{" "}
        and we&apos;ll set it up.
      </p>
    </section>
  );
}
