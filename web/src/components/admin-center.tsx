"use client";

import { useState, type ReactNode } from "react";

import type { AdminRange, AdminRangeQuery } from "@/lib/api";

export const inputClass =
  "min-h-10 rounded-xl border border-[#E6DFD5] bg-white px-3 py-2 text-sm text-[#1F1C18] placeholder:text-[#6B645C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332]/30";
export const primaryButton =
  "inline-flex min-h-10 items-center justify-center rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2D6A4F] disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-[#E2D9CE] bg-white px-4 py-2 text-xs font-semibold text-[#1F1C18] hover:bg-[#FBF9F6] disabled:cursor-not-allowed disabled:opacity-50";
export const cardClass = "rounded-xl border border-[#E6DFD5] bg-white p-4 shadow-2xs";

/** Compact token count: 950 / 12.3k / 1.2M. */
export function short(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)}M`;
  if (a >= 10_000) return `${Math.round(n / 1000)}k`;
  if (a >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function daysFrom(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

const RANGE_LABELS: Record<AdminRange, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  this_month: "This month",
  last_month: "Last month",
  custom: "Custom",
};

export function useRange(initial: AdminRange = "this_month") {
  const [range, setRange] = useState<AdminRangeQuery>({ range: initial });
  return [range, setRange] as const;
}

/** Date filter: Today, 7 days, 30 days, This month, Last month, Custom (UTC dates). */
export function RangePicker({ value, onChange }: { value: AdminRangeQuery; onChange: (v: AdminRangeQuery) => void }) {
  const [from, setFrom] = useState(value.from?.slice(0, 10) ?? "");
  const [to, setTo] = useState(value.to?.slice(0, 10) ?? "");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Date range" className="flex flex-wrap gap-1 rounded-full border border-[#E6DFD5] bg-white p-1">
        {(Object.keys(RANGE_LABELS) as AdminRange[]).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={value.range === r}
            onClick={() => (r === "custom" ? onChange({ ...value, range: "custom" }) : onChange({ range: r }))}
            className={`min-h-8 rounded-full px-3 text-xs font-medium ${
              value.range === r ? "bg-[#1B4332] text-white" : "text-[#5C554D] hover:bg-[#F5F2EC]"
            }`}
          >
            {RANGE_LABELS[r]}
          </button>
        ))}
      </div>
      {value.range === "custom" ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && to) onChange({ range: "custom", from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` });
          }}
        >
          <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          <button type="submit" className={secondaryButton} disabled={!from || !to}>
            Apply
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B645C]">
      <span>
        Showing {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" className={secondaryButton} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {pages}
        </span>
        <button type="button" className={secondaryButton} disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

function meterColor(pct: number): string {
  if (pct >= 100) return "bg-[#B91C1C]";
  if (pct >= 90) return "bg-[#DC2626]";
  if (pct >= 75) return "bg-[#D97706]";
  return "bg-[#2D6A4F]";
}

export function UsageMeter({ pct, label, unlimited }: { pct: number | null; label: string; unlimited?: boolean }) {
  if (unlimited || pct === null) return <span className="text-xs text-[#6B645C]">No limit</span>;
  const width = Math.min(100, Math.max(pct > 0 ? 2 : 0, pct));
  return (
    <div className="w-full min-w-28">
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-[#EFEAE2]"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(pct, 100))}
      >
        <div className={`h-full rounded-full ${meterColor(pct)}`} style={{ width: `${width}%` }} />
      </div>
      <span className={`mt-1 block text-[11px] tabular ${pct >= 90 ? "font-semibold text-[#B91C1C]" : pct >= 75 ? "font-semibold text-[#B45309]" : "text-[#6B645C]"}`}>
        {pct.toFixed(pct < 10 ? 1 : 0)}% used
      </span>
    </div>
  );
}

export function WarningBadge({ level }: { level: 75 | 90 | 100 | null }) {
  if (level === null) return null;
  const t =
    level === 100
      ? "bg-[#FEF2F2] text-[#B91C1C] ring-[#FECACA]"
      : level === 90
        ? "bg-[#FEF2F2] text-[#DC2626] ring-[#FECACA]"
        : "bg-[#FFFBEB] text-[#B45309] ring-[#FDE68A]";
  const text = level === 100 ? "Limit reached: AI blocked" : `${level}%+ used`;
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${t}`}>{text}</span>;
}

/** Marks a value as an estimate, never verified provider billing. */
export function EstimateTag({ children = "estimate" }: { children?: ReactNode }) {
  return (
    <span className="ml-1 inline-block rounded-full bg-[#F5F2EC] px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wide text-[#6B645C] ring-1 ring-inset ring-[#E6DFD5]">
      {children}
    </span>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-[#E6DFD5] bg-[#FBF9F6] px-3.5 py-2.5 text-xs leading-relaxed text-[#5C554D]">{children}</p>;
}

export function Loading({ what }: { what: string }) {
  return (
    <p role="status" className="py-10 text-center text-sm text-[#6B645C]">
      Loading {what}…
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-[#E6DFD5] px-4 py-8 text-center text-sm text-[#6B645C]">{children}</p>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-[#1F1C18]">{children}</h3>
      {action}
    </div>
  );
}

type Series = { name: string; color: string; values: number[] };

/** Interactive grouped bar chart (one or two series) with a screen-reader table. */
export function Bars({
  labels,
  series,
  format,
  height = 160,
  title,
}: {
  labels: string[];
  series: Series[];
  format: (n: number) => string;
  height?: number;
  title: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1e-9, ...series.flatMap((s) => s.values.map((v) => Math.abs(v))));
  const slot = 100 / Math.max(labels.length, 1);
  const barW = (slot * 0.7) / Math.max(series.length, 1);
  const h = height / 4;
  return (
    <figure className="mt-1">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B645C]">
        <div className="flex flex-wrap gap-3">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
        <span aria-live="polite" className="font-mono text-[#1F1C18]">
          {active !== null
            ? `${labels[active]}: ${series.map((s) => `${s.name} ${format(s.values[active] ?? 0)}`).join(" · ")}`
            : "Hover or focus a bar for values"}
        </span>
      </div>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between py-0.5 text-right font-mono text-[10px] text-[#6B645C]" style={{ height }}>
          <span>{format(max)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1 border-b border-l border-[#E6DFD5]">
          <svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" className="block w-full" style={{ height }} role="img" aria-label={title}>
            {labels.map((label, i) =>
              series.map((s, j) => {
                const v = Math.max(0, s.values[i] ?? 0);
                const bh = v > 0 ? Math.max((v / max) * (h - 1), 0.8) : 0.3;
                return (
                  <rect
                    key={`${label}-${s.name}`}
                    x={i * slot + slot * 0.15 + j * barW}
                    y={h - bh}
                    width={barW * 0.92}
                    height={bh}
                    fill={s.color}
                    opacity={active === null || active === i ? 1 : 0.45}
                    tabIndex={j === 0 ? 0 : -1}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive((p) => (p === i ? null : p))}
                    onFocus={() => setActive(i)}
                    className="cursor-pointer outline-none"
                  >
                    <title>{`${label}: ${s.name} ${format(s.values[i] ?? 0)}`}</title>
                  </rect>
                );
              }),
            )}
          </svg>
        </div>
      </div>
      {labels.length > 0 ? (
        <div className="mt-1 flex justify-between pl-10 font-mono text-[10px] text-[#6B645C]">
          <span>{labels[0]}</span>
          {labels.length > 2 ? <span>{labels[Math.floor((labels.length - 1) / 2)]}</span> : null}
          {labels.length > 1 ? <span>{labels[labels.length - 1]}</span> : null}
        </div>
      ) : null}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l}>
              <td>{l}</td>
              {series.map((s) => (
                <td key={s.name}>{format(s.values[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Horizontal bars comparing a few named values (e.g. businesses or models). */
export function HBars({ items, format }: { items: { label: string; value: number; note?: string }[]; format: (n: number) => string }) {
  const max = Math.max(1e-9, ...items.map((i) => Math.abs(i.value)));
  return (
    <ul className="space-y-2">
      {items.map((it) => (
        <li key={it.label}>
          <div className="flex justify-between gap-2 text-xs">
            <span className="truncate text-[#1F1C18]">{it.label}</span>
            <span className={`shrink-0 font-mono tabular ${it.value < 0 ? "text-[#B91C1C]" : "text-[#1F1C18]"}`}>
              {format(it.value)}
              {it.note ? <span className="ml-1 text-[#6B645C]">{it.note}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEAE2]">
            <div
              className={`h-full rounded-full ${it.value < 0 ? "bg-[#DC2626]" : "bg-[#2D6A4F]"}`}
              style={{ width: `${(Math.abs(it.value) / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
