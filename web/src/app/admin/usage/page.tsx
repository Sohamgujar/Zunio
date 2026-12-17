"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Badge, ErrorBox, Stat, Table, errMsg, formatStatus, inr, num, statusTone, usd } from "@/components/admin";
import { api, type AdminUsage, type AdminUsageRow } from "@/lib/api";

type SortKey = "tokens_desc" | "cap_desc" | "replies_desc" | "cost_desc" | "name_asc";

const PLAN_LABELS: Record<string, string> = { starter: "Starter", growth: "Growth", business: "Business" };
const planLabel = (tier: string) => PLAN_LABELS[tier] ?? tier.charAt(0).toUpperCase() + tier.slice(1);

const selectClass =
  "min-h-10 rounded-xl border border-[#E6DFD5] bg-white px-3 py-2 text-sm text-[#1F1C18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332]/30";

/** Compact token count: 1,234 / 12.3k / 1.2M. */
function short(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function barColor(pct: number): string {
  if (pct >= 90) return "bg-[#B91C1C]";
  if (pct >= 75) return "bg-[#D97706]";
  return "bg-[#2D6A4F]";
}

function Meter({ pct, label }: { pct: number | null; label: string }) {
  if (pct === null) return <span className="text-xs text-[#6B645C]">No limit</span>;
  const width = Math.min(100, Math.max(pct > 0 ? 2 : 0, pct));
  return (
    <div className="w-full min-w-28">
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-[#EFEAE2]"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className={`h-full rounded-full ${barColor(pct)}`} style={{ width: `${width}%` }} />
      </div>
      <span className={`mt-1 block text-[11px] tabular ${pct >= 90 ? "font-semibold text-[#B91C1C]" : "text-[#6B645C]"}`}>
        {pct.toFixed(pct < 10 ? 1 : 0)}% used
      </span>
    </div>
  );
}

function Sparkline({ values, days }: { values: number[]; days: string[] }) {
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div className="flex h-8 items-end gap-[2px]" role="img" aria-label={`${num(total)} tokens over the last ${values.length} days`}>
      {values.map((v, i) => (
        <span
          key={days[i] ?? i}
          title={`${days[i]}: ${num(v)} tokens`}
          className={`w-1.5 rounded-sm ${v ? "bg-[#2D6A4F]" : "bg-[#E6DFD5]"}`}
          style={{ height: `${v ? Math.max(12, (v / max) * 100) : 8}%` }}
        />
      ))}
    </div>
  );
}

function capPct(r: AdminUsageRow): number {
  return Math.max(r.token_cap_pct ?? -1, r.reply_limit_pct ?? -1);
}

export default function AdminUsagePage() {
  const [data, setData] = useState<AdminUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState("all");
  const [sortBy, setSortBy] = useState<SortKey>("tokens_desc");

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminUsage());
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = (data?.businesses ?? []).filter((r) => {
      if (plan !== "all" && r.plan_tier !== plan) return false;
      return !needle || r.business_name.toLowerCase().includes(needle) || r.owner_email.toLowerCase().includes(needle);
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === "cap_desc") return capPct(b) - capPct(a);
      if (sortBy === "replies_desc") return b.ai_replies - a.ai_replies;
      if (sortBy === "cost_desc") return b.cost_usd - a.cost_usd;
      if (sortBy === "name_asc") return a.business_name.localeCompare(b.business_name);
      return b.total_tokens - a.total_tokens;
    });
  }, [data, q, plan, sortBy]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <p className="text-sm text-[#6B645C]">Loading usage…</p>;

  const month = new Date(data.month_start).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const nearCap = data.businesses.filter((r) => capPct(r) >= 75).length;
  const top = data.businesses[0];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-[#1F1C18]">Token usage</h2>
        <p className="mt-0.5 text-xs text-[#6B645C]">
          {month} so far. Tokens are AI prompt + reply tokens; AI replies count against each plan&apos;s monthly allowance.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tokens this month" value={num(data.total_tokens)} sub={`${data.businesses.length} businesses`} />
        <Stat label="AI cost this month" value={usd(data.total_cost_usd, 4)} sub={inr(data.total_cost_inr)} />
        <Stat
          label="Near a limit (75%+)"
          value={nearCap}
          tone={nearCap ? "bad" : undefined}
          sub="token cap or reply allowance"
        />
        <Stat
          label="Top user"
          value={top ? top.business_name : "—"}
          compact
          sub={top ? `${num(top.total_tokens)} tokens · ${planLabel(top.plan_tier)}` : undefined}
        />
      </dl>

      <section aria-labelledby="by-plan">
        <h3 id="by-plan" className="mb-2 text-sm font-semibold text-[#1F1C18]">
          By plan
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.by_plan.map((p) => {
            const share = data.total_tokens ? (p.total_tokens / data.total_tokens) * 100 : 0;
            return (
              <button
                key={p.plan_tier}
                type="button"
                onClick={() => setPlan(plan === p.plan_tier ? "all" : p.plan_tier)}
                aria-pressed={plan === p.plan_tier}
                className={`rounded-xl border bg-white px-4 py-3.5 text-left shadow-2xs transition-colors hover:bg-[#FBF9F6] ${
                  plan === p.plan_tier ? "border-[#1B4332] ring-2 ring-[#1B4332]/20" : "border-[#E6DFD5]"
                }`}
              >
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-[#1F1C18]">{planLabel(p.plan_tier)}</span>
                  <span className="text-xs text-[#6B645C]">
                    {p.businesses} {p.businesses === 1 ? "business" : "businesses"}
                  </span>
                </div>
                <div className="mt-1 text-2xl font-semibold tabular text-[#1F1C18]">{num(p.total_tokens)}</div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEAE2]">
                  <div className="h-full rounded-full bg-[#2D6A4F]" style={{ width: `${share}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-[#6B645C]">
                  <span>{share.toFixed(0)}% of all tokens</span>
                  <span>
                    avg {short(p.avg_tokens)} · {num(p.ai_replies)} replies · {usd(p.cost_usd, 4)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="per-business" className="space-y-3">
        <h3 id="per-business" className="text-sm font-semibold text-[#1F1C18]">
          Per business
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search business or email"
            aria-label="Search businesses"
            className="min-h-10 w-full rounded-xl border border-[#E6DFD5] bg-white px-3 py-2 text-sm text-[#1F1C18] placeholder:text-[#6B645C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332]/30 sm:max-w-sm"
          />
          <select aria-label="Filter by plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={selectClass}>
            <option value="all">All plans</option>
            {data.by_plan.map((p) => (
              <option key={p.plan_tier} value={p.plan_tier}>
                {planLabel(p.plan_tier)}
              </option>
            ))}
          </select>
          <select aria-label="Sort" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} className={selectClass}>
            <option value="tokens_desc">Most tokens</option>
            <option value="cap_desc">Closest to limit</option>
            <option value="replies_desc">Most AI replies</option>
            <option value="cost_desc">Highest AI cost</option>
            <option value="name_asc">Name A–Z</option>
          </select>
        </div>

        <Table head={["Business", "Plan", "Tokens this month", "Token cap", "AI replies", "Last 14 days", "AI cost"]}>
          {rows.map((r) => (
            <tr key={r.id} className="align-top">
              <td className="px-4 py-3">
                <Link href={`/admin/tenants/${r.id}`} className="font-medium text-[#1F1C18] hover:underline">
                  {r.business_name}
                </Link>
                <div className="text-xs text-[#6B645C]">{r.owner_email}</div>
              </td>
              <td className="px-4 py-3">
                <div className="font-medium text-[#1F1C18]">{planLabel(r.plan_tier)}</div>
                <div className="mt-1">
                  <Badge tone={statusTone(r.is_suspended ? "suspended" : r.plan_status)}>
                    {formatStatus(r.is_suspended ? "suspended" : r.plan_status)}
                  </Badge>
                </div>
              </td>
              <td className="px-4 py-3">
                <div className="font-mono text-sm tabular text-[#1F1C18]">{num(r.total_tokens)}</div>
                <div className="text-[11px] text-[#6B645C]">
                  {short(r.prompt_tokens)} in · {short(r.completion_tokens)} out · {num(r.ai_calls)} calls
                </div>
              </td>
              <td className="px-4 py-3">
                <div className="mb-1 text-xs text-[#5C554D]">{r.unlimited ? "Unlimited" : `of ${short(r.token_cap)}`}</div>
                <Meter pct={r.unlimited ? null : r.token_cap_pct} label={`${r.business_name} token cap used`} />
              </td>
              <td className="px-4 py-3">
                <div className="mb-1 text-xs text-[#5C554D]">
                  {num(r.ai_replies)} {r.unlimited ? "" : `of ${num(r.reply_limit)}`}
                </div>
                <Meter pct={r.unlimited ? null : r.reply_limit_pct} label={`${r.business_name} AI replies used`} />
              </td>
              <td className="px-4 py-3">
                <Sparkline values={r.daily_tokens} days={data.days} />
              </td>
              <td className="px-4 py-3 font-mono text-sm tabular">
                {usd(r.cost_usd, 4)}
                <div className="text-[11px] text-[#6B645C]">{inr(r.cost_inr)}</div>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-6 text-center text-sm text-[#6B645C]">
                No businesses match.
              </td>
            </tr>
          ) : null}
        </Table>
      </section>
    </div>
  );
}
