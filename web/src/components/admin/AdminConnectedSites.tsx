"use client";

import { useCallback, useEffect, useState } from "react";

import { api, ApiError, type AdminConnectedSite } from "@/lib/api";
import { hostOf } from "@/lib/connect";

/**
 * ZeroLeak team only: a business's connected websites, with the switch that lets a site run
 * chat and tokens inside its own pages (it may then call ZeroLeak's public APIs itself).
 */
export function AdminConnectedSites({ tenantId }: { tenantId: string }) {
  const [sites, setSites] = useState<AdminConnectedSite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSites(await api.adminSites(tenantId));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load connected websites.");
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (site: AdminConnectedSite) => {
    const next = !site.integrated;
    const msg = next
      ? `Let ${hostOf(site.origin)} run chat and tokens inside its own pages? It will be allowed to call ZeroLeak's public APIs from the browser.`
      : `Turn off the integration for ${hostOf(site.origin)}? Its own booking pages will stop working; the ZeroLeak buttons stay.`;
    if (!window.confirm(msg)) return;
    setBusyId(site.id);
    try {
      await api.adminSetSiteIntegrated(site.id, next);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update the website.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-xl border border-[#E6DFD5] bg-white p-4 shadow-2xs">
      <h3 className="text-sm font-semibold text-[#1F1C18]">Connected websites</h3>
      <p className="mt-0.5 text-xs text-[#6B645C]">
        Connected by the business. &ldquo;Integrated&rdquo; is set up by the ZeroLeak team on request.
      </p>
      {error ? <p className="mt-2 text-xs text-[#B91C1C]">{error}</p> : null}
      {sites.length === 0 ? (
        <p className="mt-3 text-xs text-[#6B645C]">No websites connected.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#EFEAE2]">
          {sites.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <a
                  href={s.origin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-[#1F1C18] underline"
                >
                  {s.origin}
                </a>
                <p className="text-[11px] text-[#6B645C]">
                  by {s.connected_by ?? "unknown"}
                  {s.created_at ? ` · ${new Date(s.created_at).toLocaleDateString()}` : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === s.id}
                onClick={() => void toggle(s)}
                className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold disabled:opacity-50 ${
                  s.integrated
                    ? "bg-[#1B4332] text-white"
                    : "border border-[#E2D9CE] bg-white text-[#575049]"
                }`}
              >
                {s.integrated ? "Integrated ✓ (turn off)" : "Turn on integration"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
