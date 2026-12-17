"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorBox, Table, errMsg, num, usd } from "@/components/admin";
import { Loading, Pager, RangePicker, SectionTitle, inputClass, useRange } from "@/components/admin-center";
import { api, type AdminAdjustmentRow, type AdminLogQuery, type AdminRequestLogPage, type AdminTenantSummary } from "@/lib/api";

const PAGE_SIZE = 50;

export default function UsageLogsPage() {
  const [range, setRange] = useRange("30d");
  const [filters, setFilters] = useState<Omit<AdminLogQuery, "range" | "from" | "to">>({ page: 1, page_size: PAGE_SIZE });
  const [data, setData] = useState<AdminRequestLogPage | null>(null);
  const [adjustments, setAdjustments] = useState<AdminAdjustmentRow[] | null>(null);
  const [businesses, setBusinesses] = useState<AdminTenantSummary[]>([]);
  const [tab, setTab] = useState<"requests" | "adjustments">("requests");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.adminTenants().then((b) => setBusinesses([...b].sort((x, y) => x.business_name.localeCompare(y.business_name)))).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (tab === "requests") setData(await api.adminLogs({ ...range, ...filters }));
      else setAdjustments(await api.adminAdjustments(filters.tenant_id));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [range, filters, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof filters>) => setFilters({ ...filters, ...patch, page: 1 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1F1C18]">Usage logs</h2>
          <p className="mt-0.5 text-xs text-[#6B645C]">
            Every recorded AI/API call and every quota change. Admin actions are in the <Link href="/admin/audit" className="underline">audit log</Link>.
          </p>
        </div>
        <div role="tablist" aria-label="Log type" className="flex gap-1 rounded-full border border-[#E6DFD5] bg-white p-1">
          {(["requests", "adjustments"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-8 rounded-full px-3 text-xs font-medium ${tab === t ? "bg-[#1B4332] text-white" : "text-[#5C554D]"}`}>
              {t === "requests" ? "API requests" : "Quota adjustments"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Business" value={filters.tenant_id ?? ""} onChange={(e) => set({ tenant_id: e.target.value || undefined })} className={inputClass}>
          <option value="">All businesses</option>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>{b.business_name}</option>
          ))}
        </select>
        {tab === "requests" ? (
          <>
            <select aria-label="Provider" value={filters.provider ?? ""} onChange={(e) => set({ provider: e.target.value || undefined })} className={inputClass}>
              <option value="">All providers</option>
              <option value="gemini">gemini</option>
              <option value="groq">groq</option>
              <option value="openrouter">openrouter</option>
              <option value="meta">meta (WhatsApp)</option>
              <option value="resend">resend (email)</option>
            </select>
            <select aria-label="Kind" value={filters.kind ?? ""} onChange={(e) => set({ kind: e.target.value || undefined })} className={inputClass}>
              <option value="">All kinds</option>
              <option value="llm">AI (llm)</option>
              <option value="ingestion">ingestion</option>
              <option value="embedding">embedding</option>
              <option value="whatsapp_send">WhatsApp send</option>
              <option value="email">email</option>
            </select>
            <select
              aria-label="Result"
              value={filters.success === undefined ? "" : String(filters.success)}
              onChange={(e) => set({ success: e.target.value === "" ? undefined : e.target.value === "true" })}
              className={inputClass}
            >
              <option value="">All results</option>
              <option value="true">Succeeded</option>
              <option value="false">Failed</option>
            </select>
            <RangePicker value={range} onChange={(r) => { setRange(r); setFilters({ ...filters, page: 1 }); }} />
          </>
        ) : null}
      </div>

      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      {tab === "requests" ? (
        !data ? (
          <Loading what="logs" />
        ) : (
          <>
            <Table head={["Time (UTC)", "Business", "Kind", "Provider / model", "Agent", "In", "Out", "Est. cost", "Result", "Latency"]}>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px]">{r.created_at.replace("T", " ").slice(0, 19)}</td>
                  <td className="px-4 py-2 text-xs">{r.tenant_id ? <Link href={`/admin/tenants/${r.tenant_id}`} className="hover:underline">{r.business_name}</Link> : <span className="text-[#6B645C]">no business</span>}</td>
                  <td className="px-4 py-2 text-xs">{r.kind}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">
                    {r.provider}
                    <div className="text-[#6B645C]">{r.model ?? "—"}{r.api_key_id ? " · own key" : ""}</div>
                  </td>
                  <td className="px-4 py-2 text-xs">{r.agent_name ?? "—"}</td>
                  <td className="px-4 py-2 font-mono text-xs tabular">{num(r.input_tokens)}</td>
                  <td className="px-4 py-2 font-mono text-xs tabular">{num(r.output_tokens)}</td>
                  <td className="px-4 py-2 font-mono text-xs tabular">{usd(r.cost_usd, 6)}</td>
                  <td className="px-4 py-2 text-xs">{r.success ? <span className="text-[#059669]">ok</span> : <span className="text-[#B91C1C]" title={r.error ?? ""}>failed</span>}</td>
                  <td className="px-4 py-2 font-mono text-xs tabular">{r.latency_ms === null ? "—" : `${num(r.latency_ms)} ms`}</td>
                </tr>
              ))}
              {data.rows.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-[#6B645C]">No calls match these filters.</td></tr>
              ) : null}
            </Table>
            <Pager page={data.page} pageSize={data.page_size} total={data.total} onPage={(p) => setFilters({ ...filters, page: p })} />
          </>
        )
      ) : !adjustments ? (
        <Loading what="adjustments" />
      ) : (
        <section>
          <SectionTitle>Quota adjustments and allocation changes</SectionTitle>
          <Table head={["Time (UTC)", "Business", "Kind", "Change", "Reason", "By"]}>
            {adjustments.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px]">{a.created_at.replace("T", " ").slice(0, 19)}</td>
                <td className="px-4 py-2 text-xs"><Link href={`/admin/tenants/${a.tenant_id}`} className="hover:underline">{a.business_name ?? a.tenant_id}</Link></td>
                <td className="px-4 py-2 text-xs">{a.kind.replace("_", " ")}</td>
                <td className={`px-4 py-2 font-mono text-xs tabular ${a.delta_tokens < 0 ? "text-[#B91C1C]" : "text-[#059669]"}`}>{a.delta_tokens > 0 ? "+" : ""}{num(a.delta_tokens)}</td>
                <td className="px-4 py-2 text-xs">{a.reason ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{a.admin_email}</td>
              </tr>
            ))}
            {adjustments.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-[#6B645C]">No quota changes yet.</td></tr>
            ) : null}
          </Table>
        </section>
      )}
    </div>
  );
}
