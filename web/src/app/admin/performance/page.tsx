"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Badge, ErrorBox, Stat, Table, errMsg, formatStatus, num, statusTone, usd } from "@/components/admin";
import { Bars, EstimateTag, HBars, Loading, Note, RangePicker, SectionTitle, cardClass, dateOnly, inputClass, useRange } from "@/components/admin-center";
import { api, type AdminPerformance, type AdminPerformanceRow } from "@/lib/api";

type SortKey = "profit_desc" | "profit_asc" | "revenue_desc" | "cost_desc" | "tokens_desc" | "tokens_asc" | "util_desc";

const SORTS: Record<SortKey, (a: AdminPerformanceRow, b: AdminPerformanceRow) => number> = {
  profit_desc: (a, b) => b.profit_usd - a.profit_usd,
  profit_asc: (a, b) => a.profit_usd - b.profit_usd,
  revenue_desc: (a, b) => b.revenue_usd - a.revenue_usd,
  cost_desc: (a, b) => b.api_cost_usd - a.api_cost_usd,
  tokens_desc: (a, b) => b.consumed_tokens - a.consumed_tokens,
  tokens_asc: (a, b) => a.consumed_tokens - b.consumed_tokens,
  util_desc: (a, b) => (b.utilization_pct ?? -1) - (a.utilization_pct ?? -1),
};

function RevenueSource({ s }: { s: AdminPerformanceRow["revenue_source"] }) {
  if (s === "recorded") return <span className="ml-1 text-[10px] font-medium uppercase text-[#059669]">recorded</span>;
  if (s === "estimated") return <EstimateTag>plan-price estimate</EstimateTag>;
  return <span className="ml-1 text-[10px] uppercase text-[#6B645C]">no revenue</span>;
}

export default function PerformancePage() {
  const [range, setRange] = useRange("this_month");
  const [data, setData] = useState<AdminPerformance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("profit_desc");

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminPerformance(range));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => [...(data?.rows ?? [])].sort(SORTS[sort]), [data, sort]);
  const byTokens = useMemo(() => [...(data?.rows ?? [])].sort(SORTS.tokens_desc), [data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1F1C18]">Business performance overview</h2>
          <p className="mt-0.5 text-xs text-[#6B645C]">Which businesses bring in the most revenue, use the most AI, and give the best margins.</p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}
      {!data && !error ? <Loading what="performance" /> : null}
      {data ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Registered businesses" value={data.total_businesses} sub={`${data.active_businesses} active · ${data.trial_businesses} on trial`} />
            <Stat label="Expired or cancelled" value={data.expired_or_cancelled} tone={data.expired_or_cancelled ? "bad" : undefined} />
            <Stat label="Expiring within 7 days" value={data.approaching_expiry.length} tone={data.approaching_expiry.length ? "bad" : undefined} />
            <Stat
              label="Renewal success"
              value={data.renewal_success_rate === null ? "—" : `${data.renewal_success_rate}%`}
              sub={`${data.renewal_payments} paid · ${data.renewal_failures} failed payment events`}
            />
            <Stat label="Recorded revenue" value={usd(data.recorded_revenue_usd)} sub="from payment webhooks" tone="good" />
            <Stat label="Estimated revenue" value={<>{usd(data.estimated_revenue_usd)}<EstimateTag /></>} sub="plan price, where no payment is recorded" />
            <Stat label="API cost" value={<>{usd(data.api_cost_usd, 4)}<EstimateTag /></>} />
            <Stat label="Profitable / at a loss" value={`${data.profitable} / ${data.at_loss}`} tone={data.at_loss ? "bad" : "good"} />
          </dl>

          {data.approaching_expiry.length ? (
            <section className={cardClass}>
              <SectionTitle>Expiring soon</SectionTitle>
              <ul className="divide-y divide-[#EFEAE2] text-sm">
                {data.approaching_expiry.map((a) => (
                  <li key={a.id} className="flex justify-between py-2">
                    <Link href={`/admin/tenants/${a.id}`} className="font-medium hover:underline">{a.business_name}</Link>
                    <span className="text-xs text-[#6B645C]">{formatStatus(a.plan_status)} · {dateOnly(a.expires_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={cardClass}>
              <SectionTitle>Monthly recorded revenue vs API cost</SectionTitle>
              <Bars
                title="Monthly recorded revenue and API cost (USD)"
                labels={data.monthly.map((m) => m.month)}
                series={[
                  { name: "Recorded revenue", color: "#2D6A4F", values: data.monthly.map((m) => m.recorded_revenue_usd) },
                  { name: "API cost (est.)", color: "#D97706", values: data.monthly.map((m) => m.api_cost_usd) },
                ]}
                format={(n) => usd(n, n < 1 ? 4 : 2)}
              />
            </section>
            <section className={cardClass}>
              <SectionTitle>Monthly API expenditure</SectionTitle>
              <Bars title="Monthly API cost (USD)" labels={data.monthly.map((m) => m.month)} series={[{ name: "API cost (est.)", color: "#1B4332", values: data.monthly.map((m) => m.api_cost_usd) }]} format={(n) => usd(n, 4)} />
            </section>
            <section className={cardClass}>
              <SectionTitle>Profit by business</SectionTitle>
              <HBars items={rows.slice(0, 10).map((r) => ({ label: r.business_name, value: r.profit_usd }))} format={(n) => usd(n)} />
            </section>
            <section className={cardClass}>
              <SectionTitle>Token use by business</SectionTitle>
              <HBars
                items={byTokens.slice(0, 10).map((r) => ({ label: r.business_name, value: r.consumed_tokens, note: r.utilization_pct === null ? undefined : `(${r.utilization_pct}%)` }))}
                format={(n) => num(n)}
              />
            </section>
          </div>

          <section className="space-y-2">
            <SectionTitle
              action={
                <select aria-label="Rank by" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={inputClass}>
                  <option value="profit_desc">Most profitable</option>
                  <option value="profit_asc">Biggest loss</option>
                  <option value="revenue_desc">Most revenue</option>
                  <option value="cost_desc">Highest API cost</option>
                  <option value="tokens_desc">Most tokens</option>
                  <option value="tokens_asc">Fewest tokens</option>
                  <option value="util_desc">Highest utilization</option>
                </select>
              }
            >
              Business ranking
            </SectionTitle>
            <Table head={["#", "Business", "Plan", "Revenue", "API cost", "Profit", "Margin", "Tokens", "Utilization"]}>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 text-xs text-[#6B645C]">{i + 1}</td>
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/tenants/${r.id}`} className="font-medium hover:underline">{r.business_name}</Link>
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {r.plan_label} <Badge tone={statusTone(r.plan_status)}>{formatStatus(r.plan_status)}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{usd(r.revenue_usd)}<RevenueSource s={r.revenue_source} /></td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{usd(r.api_cost_usd, 4)}</td>
                  <td className={`px-4 py-2.5 font-mono text-xs tabular ${r.profit_usd < 0 ? "text-[#B91C1C]" : "text-[#059669]"}`}>{usd(r.profit_usd, 2)}</td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{r.margin_pct === null ? "—" : `${r.margin_pct}%`}</td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{num(r.consumed_tokens)}</td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{r.utilization_pct === null ? "—" : `${r.utilization_pct}%`}</td>
                </tr>
              ))}
            </Table>
          </section>

          <Note>
            Profit = revenue − attributable API cost for the selected range. Revenue is &quot;recorded&quot; when a Razorpay or Dodo payment webhook was stored for the business in this range;
            otherwise it is the plan price scaled to the range length and marked as an estimate (only active paid plans). API costs are estimates from the price table. Utilization is the current quota period.
          </Note>
        </>
      ) : null}
    </div>
  );
}
