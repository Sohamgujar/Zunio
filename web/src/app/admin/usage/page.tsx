"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Badge, ErrorBox, Stat, Table, errMsg, formatStatus, inr, num, statusTone, usd } from "@/components/admin";
import {
  EstimateTag,
  Loading,
  Note,
  Pager,
  UsageMeter,
  WarningBadge,
  dateOnly,
  daysFrom,
  inputClass,
  primaryButton,
  secondaryButton,
  short,
} from "@/components/admin-center";
import { api, type AdminQuotaRow, type AdminTokenUsagePage, type AdminTokenUsageQuery } from "@/lib/api";

const PAGE_SIZE = 25;

function AdjustForm({ row, onDone }: { row: AdminQuotaRow; onDone: (r: AdminQuotaRow) => void }) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(delta.replace(/,/g, ""));
  const valid = Number.isInteger(n) && n !== 0 && reason.trim().length >= 3;
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-[#FBF9F6] p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        setError(null);
        try {
          onDone(await api.adminAdjustQuota(row.id, n, reason.trim()));
        } catch (err) {
          setError(errMsg(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-xs text-[#5C554D]">
        Tokens to add (negative removes)
        <input value={delta} onChange={(e) => setDelta(e.target.value)} inputMode="numeric" placeholder="e.g. 100000" className={`${inputClass} mt-1 block w-44`} />
      </label>
      <label className="min-w-48 flex-1 text-xs text-[#5C554D]">
        Reason (kept in the audit log)
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Goodwill credit for outage" className={`${inputClass} mt-1 block w-full`} />
      </label>
      <button type="submit" className={primaryButton} disabled={!valid || busy}>
        {busy ? "Saving…" : "Apply to this period"}
      </button>
      {error ? <p role="alert" className="w-full text-xs text-[#B91C1C]">{error}</p> : null}
    </form>
  );
}

export default function TokenUsagePage() {
  const [data, setData] = useState<AdminTokenUsagePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState<AdminTokenUsageQuery>({ sort: "consumed_desc", page: 1, page_size: PAGE_SIZE });
  const [search, setSearch] = useState("");
  const [adjusting, setAdjusting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminTokenUsage(q));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => setQ((prev) => (prev.search === search ? prev : { ...prev, search, page: 1 })), 300);
    return () => clearTimeout(t);
  }, [search]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading what="token usage" />;
  const t = data.totals;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-[#1F1C18]">Token usage</h2>
        <p className="mt-0.5 text-xs text-[#6B645C]">
          Each business&apos;s token allowance for its current quota period. These are the same counters the backend uses to block AI calls.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Consumed (current periods)" value={num(t.consumed_tokens)} sub={t.reserved_tokens ? `${num(t.reserved_tokens)} reserved by calls in progress` : "provider-reported tokens"} />
        <Stat label="Remaining across allowances" value={num(t.remaining_tokens)} sub={`of ${num(t.allowance_tokens)} allocated${t.unlimited_businesses ? ` · ${t.unlimited_businesses} unlimited` : ""}`} />
        <Stat label="At 75%+" value={t.warn_75} tone={t.warn_75 ? "bad" : undefined} sub="warning" />
        <Stat label="At 90%+" value={t.warn_90} tone={t.warn_90 ? "bad" : undefined} sub="critical" />
        <Stat label="At 100% (AI blocked)" value={t.at_limit} tone={t.at_limit ? "bad" : undefined} sub={`${num(t.blocked_requests)} requests blocked`} />
      </dl>

      <section aria-labelledby="by-plan">
        <h3 id="by-plan" className="mb-2 text-sm font-semibold text-[#1F1C18]">By plan</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.by_plan.map((p) => {
            const share = t.consumed_tokens ? (p.consumed_tokens / t.consumed_tokens) * 100 : 0;
            const on = q.plan === p.plan_tier;
            return (
              <button
                key={p.plan_tier}
                type="button"
                aria-pressed={on}
                onClick={() => setQ({ ...q, plan: on ? undefined : p.plan_tier, page: 1 })}
                className={`rounded-xl border bg-white px-4 py-3.5 text-left shadow-2xs hover:bg-[#FBF9F6] ${on ? "border-[#1B4332] ring-2 ring-[#1B4332]/20" : "border-[#E6DFD5]"}`}
              >
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-[#1F1C18]">{p.plan_label}</span>
                  <span className="text-xs text-[#6B645C]">{p.businesses} {p.businesses === 1 ? "business" : "businesses"}</span>
                </div>
                <div className="mt-1 text-2xl font-semibold tabular text-[#1F1C18]">{num(p.consumed_tokens)}</div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEAE2]">
                  <div className="h-full rounded-full bg-[#2D6A4F]" style={{ width: `${share}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-[#6B645C]">
                  <span>{share.toFixed(0)}% of tokens</span>
                  <span>avg {short(p.avg_tokens)} · {usd(p.cost_usd, 4)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="per-business" className="space-y-3">
        <h3 id="per-business" className="text-sm font-semibold text-[#1F1C18]">Per business</h3>
        <div className="flex flex-wrap items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or ID" aria-label="Search businesses" className={`${inputClass} w-full sm:max-w-xs`} />
          <select aria-label="Filter by plan" value={q.plan ?? ""} onChange={(e) => setQ({ ...q, plan: e.target.value || undefined, page: 1 })} className={inputClass}>
            <option value="">All plans</option>
            {data.by_plan.map((p) => (
              <option key={p.plan_tier} value={p.plan_tier}>{p.plan_label}</option>
            ))}
          </select>
          <select aria-label="Filter by warning" value={q.warning ?? ""} onChange={(e) => setQ({ ...q, warning: (e.target.value || undefined) as AdminTokenUsageQuery["warning"], page: 1 })} className={inputClass}>
            <option value="">All usage levels</option>
            <option value="any">Any warning (75%+)</option>
            <option value="75">75–89%</option>
            <option value="90">90–99%</option>
            <option value="100">At limit</option>
          </select>
          <select aria-label="Sort" value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value, page: 1 })} className={inputClass}>
            <option value="consumed_desc">Most tokens</option>
            <option value="used_pct_desc">Closest to limit</option>
            <option value="remaining_asc">Least remaining</option>
            <option value="cost_desc">Highest AI cost</option>
            <option value="renewal_asc">Renewing soonest</option>
            <option value="name_asc">Name A–Z</option>
          </select>
        </div>

        <Table head={["Business", "Plan", "Allocation", "Consumed", "Remaining", "Usage", "Period / renewal", "AI cost", ""]}>
          {data.rows.map((r) => (
            <FragmentRow key={r.id} r={r} open={adjusting === r.id} onToggle={() => setAdjusting(adjusting === r.id ? null : r.id)} onAdjusted={() => { setAdjusting(null); void load(); }} />
          ))}
          {data.rows.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-4 py-8 text-center text-sm text-[#6B645C]">No businesses match these filters.</td>
            </tr>
          ) : null}
        </Table>
        <Pager page={data.page} pageSize={data.page_size} total={data.total} onPage={(p) => setQ({ ...q, page: p })} />
      </section>

      <Note>
        Consumed = tokens each AI provider reported for this business&apos;s calls in the current period. Reserved = upper-bound estimates held by calls still running, so parallel requests can&apos;t overshoot.
        A call is refused when consumed + reserved + its estimate would pass the allowance. Costs are estimates from the price table in Settings, not provider invoices.
      </Note>
    </div>
  );
}

function FragmentRow({ r, open, onToggle, onAdjusted }: { r: AdminQuotaRow; open: boolean; onToggle: () => void; onAdjusted: () => void }) {
  const status = r.is_suspended ? "suspended" : r.plan_status;
  const renewIn = daysFrom(r.renews_or_expires_at);
  return (
    <>
      <tr className="align-top">
        <td className="px-4 py-3">
          <Link href={`/admin/tenants/${r.id}`} className="font-medium text-[#1F1C18] hover:underline">{r.business_name}</Link>
          <div className="text-xs text-[#6B645C]">{r.owner_email}</div>
          <div className="font-mono text-[10px] text-[#8A8279]" title="Business ID">{r.id}</div>
        </td>
        <td className="px-4 py-3">
          <div className="font-medium text-[#1F1C18]">{r.plan_label}</div>
          <div className="mt-1"><Badge tone={statusTone(status)}>{formatStatus(status)}</Badge></div>
        </td>
        <td className="px-4 py-3 font-mono text-sm tabular">
          {r.unlimited ? "Unlimited" : num(r.allowance_tokens)}
          {r.adjusted_tokens ? (
            <div className="text-[11px] text-[#6B645C]">
              {num(r.allocated_tokens)} {r.adjusted_tokens > 0 ? "+" : "−"} {num(Math.abs(r.adjusted_tokens))} adj.
            </div>
          ) : null}
        </td>
        <td className="px-4 py-3">
          <div className="font-mono text-sm tabular text-[#1F1C18]">{num(r.consumed_tokens)}</div>
          <div className="text-[11px] text-[#6B645C]">{short(r.input_tokens)} in · {short(r.output_tokens)} out · {num(r.ai_calls)} calls</div>
          {r.reserved_tokens ? <div className="text-[11px] text-[#B45309]">+{num(r.reserved_tokens)} reserved</div> : null}
        </td>
        <td className="px-4 py-3 font-mono text-sm tabular">{r.remaining_tokens === null ? "—" : num(r.remaining_tokens)}</td>
        <td className="px-4 py-3">
          <UsageMeter pct={r.used_pct} unlimited={r.unlimited} label={`${r.business_name} token allowance used`} />
          <div className="mt-1"><WarningBadge level={r.warning} /></div>
        </td>
        <td className="px-4 py-3 text-xs text-[#5C554D]">
          <div>{dateOnly(r.period_start)} – {dateOnly(r.period_end)}</div>
          <div className="text-[11px] text-[#6B645C]">{r.period_source === "billing_cycle" ? "billing cycle" : "calendar month"}</div>
          {r.renews_or_expires_at ? (
            <div className={`text-[11px] ${renewIn !== null && renewIn <= 7 ? "font-semibold text-[#B45309]" : "text-[#6B645C]"}`}>
              {status === "trial" ? "Trial ends" : "Renews"} {dateOnly(r.renews_or_expires_at)}
            </div>
          ) : null}
        </td>
        <td className="px-4 py-3 font-mono text-sm tabular">
          {usd(r.cost_usd, 4)}<EstimateTag />
          <div className="text-[11px] text-[#6B645C]">{inr(r.cost_inr)}</div>
        </td>
        <td className="px-4 py-3">
          <button type="button" className={secondaryButton} onClick={onToggle} aria-expanded={open}>
            {open ? "Close" : "Adjust"}
          </button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={9} className="px-4 pb-4">
            <AdjustForm row={r} onDone={onAdjusted} />
          </td>
        </tr>
      ) : null}
    </>
  );
}
