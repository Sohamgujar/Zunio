"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Badge, ErrorBox, Stat, Table, errMsg, inr, num, usd, when } from "@/components/admin";
import {
  Bars,
  EstimateTag,
  Loading,
  SectionTitle,
  UsageMeter,
  WarningBadge,
  cardClass,
  dateOnly,
  inputClass,
  primaryButton,
  secondaryButton,
  short,
} from "@/components/admin-center";
import { api, type AdminBusinessProfile, type AdminRequestLogPage } from "@/lib/api";

function money(minor: number | null, currency: string | null): string {
  if (minor === null) return "—";
  const major = minor / 100;
  return (currency ?? "INR").toUpperCase() === "USD" ? usd(major) : inr(major);
}

function InlineAction({
  label,
  fields,
  submit,
}: {
  label: string;
  fields: { name: string; placeholder: string; numeric?: boolean }[];
  submit: (values: Record<string, string>) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 rounded-xl bg-[#FBF9F6] p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await submit(values);
          setOpen(false);
          setValues({});
        } catch (err) {
          setError(errMsg(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map((f) => (
        <label key={f.name} className="text-xs text-[#5C554D]">
          {f.name}
          <input
            value={values[f.name] ?? ""}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
            placeholder={f.placeholder}
            inputMode={f.numeric ? "numeric" : undefined}
            className={`${inputClass} mt-1 block ${f.numeric ? "w-40" : "w-64"}`}
          />
        </label>
      ))}
      <button type="submit" className={primaryButton} disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
      <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error ? <p role="alert" className="w-full text-xs text-[#B91C1C]">{error}</p> : null}
    </form>
  );
}

/** Quota, subscription, keys, history and request log for one business (command center). */
export function BusinessProfileSections({ id, refreshKey }: { id: string; refreshKey?: unknown }) {
  const [p, setP] = useState<AdminBusinessProfile | null>(null);
  const [logs, setLogs] = useState<AdminRequestLogPage | null>(null);
  const [logPage, setLogPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setP(await api.adminProfile(id));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    void api
      .adminLogs({ range: "30d", tenant_id: id, page: logPage, page_size: 20 })
      .then(setLogs)
      .catch(() => setLogs(null));
  }, [id, logPage, refreshKey]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!p) return <Loading what="token quota and subscription" />;
  const q = p.quota;
  const renewLabel = q.plan_status === "trial" ? "Trial ends" : "Renews / expires";

  return (
    <div className="space-y-6">
      <section className={cardClass} aria-labelledby="quota-h">
        <SectionTitle>
          <span id="quota-h">Token quota · {dateOnly(q.period_start)} – {dateOnly(q.period_end)} ({q.period_source === "billing_cycle" ? "billing cycle" : "calendar month"})</span>
        </SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Allocated" value={q.unlimited ? "Unlimited" : num(q.allowance_tokens)} sub={q.adjusted_tokens ? `${num(q.allocated_tokens)} plan + ${num(q.adjusted_tokens)} adjusted` : "for this period"} />
          <Stat label="Consumed" value={num(q.consumed_tokens)} sub={`${short(q.input_tokens)} in · ${short(q.output_tokens)} out`} />
          <Stat label="Remaining" value={q.remaining_tokens === null ? "—" : num(q.remaining_tokens)} tone={q.warning === 100 ? "bad" : undefined} sub={q.reserved_tokens ? `${num(q.reserved_tokens)} reserved now` : undefined} />
          <div className="rounded-xl border border-[#E6DFD5] bg-white px-4 py-3.5 shadow-2xs">
            <div className="text-xs font-medium text-[#6B645C]">Usage</div>
            <div className="mt-2"><UsageMeter pct={q.used_pct} unlimited={q.unlimited} label="Token allowance used" /></div>
            <div className="mt-1"><WarningBadge level={q.warning} /></div>
          </div>
          <Stat label="Blocked AI requests" value={num(q.blocked_requests)} tone={q.blocked_requests ? "bad" : undefined} sub="this period" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <InlineAction
            label="Adjust tokens"
            fields={[
              { name: "Tokens (+/-)", placeholder: "e.g. 100000 or -50000", numeric: true },
              { name: "Reason", placeholder: "kept in the audit log" },
            ]}
            submit={async (v) => {
              await api.adminAdjustQuota(id, Number((v["Tokens (+/-)"] ?? "").replace(/,/g, "")), (v.Reason ?? "").trim());
              await load();
            }}
          />
          <InlineAction
            label="Extend subscription"
            fields={[
              { name: "Days", placeholder: "e.g. 7", numeric: true },
              { name: "Reason", placeholder: "kept in the audit log" },
            ]}
            submit={async (v) => {
              setP(await api.adminExtend(id, Number(v.Days ?? ""), (v.Reason ?? "").trim()));
            }}
          />
          <Link href={`/admin/logs`} className={secondaryButton}>
            All usage logs
          </Link>
        </div>
        <p className="mt-2 text-[11px] text-[#6B645C]">Change the plan or the monthly allocation in &quot;Plan &amp; token cap&quot; below; every change is logged.</p>
      </section>

      <section className={cardClass} aria-labelledby="sub-h">
        <SectionTitle><span id="sub-h">Subscription</span></SectionTitle>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-[#6B645C]">Business ID</dt><dd className="font-mono text-xs">{q.id}</dd></div>
          <div><dt className="text-xs text-[#6B645C]">Plan</dt><dd>{p.plan?.label ?? q.plan_label} {p.plan ? <span className="text-xs text-[#6B645C]">· ₹{num(p.plan.price_inr)} / ${p.plan.price_usd} per month</span> : null}</dd></div>
          <div><dt className="text-xs text-[#6B645C]">Billing provider</dt><dd>{p.billing_provider ?? "—"}</dd></div>
          <div><dt className="text-xs text-[#6B645C]">AI replies allowance</dt><dd>{num(p.ai_replies_limit)} / month</dd></div>
          <div><dt className="text-xs text-[#6B645C]">Subscription started</dt><dd>{q.subscription_started_at ? dateOnly(q.subscription_started_at) : <span className="text-[#6B645C]">no payment recorded yet</span>}</dd></div>
          <div><dt className="text-xs text-[#6B645C]">Current billing period</dt><dd>{p.current_period_start ? `${dateOnly(p.current_period_start)} – ${dateOnly(p.current_period_end)}` : "not reported by billing"}</dd></div>
          <div>
            <dt className="text-xs text-[#6B645C]">{renewLabel}</dt>
            <dd className={p.days_until_renewal !== null && p.days_until_renewal <= 7 ? "font-semibold text-[#B45309]" : ""}>
              {q.renews_or_expires_at ? `${dateOnly(q.renews_or_expires_at)} (${p.days_until_renewal} days)` : "—"}
            </dd>
          </div>
          <div><dt className="text-xs text-[#6B645C]">MRR</dt><dd>{usd(p.mrr_estimate_usd)}<EstimateTag>plan price</EstimateTag></dd></div>
        </dl>
        <h4 className="mb-1 mt-4 text-xs font-semibold text-[#1F1C18]">Subscription &amp; payment history</h4>
        {p.billing.length ? (
          <Table head={["Date", "Event", "Plan", "Amount", "Period"]}>
            {p.billing.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-2 text-xs">{when(b.created_at)}</td>
                <td className="px-4 py-2 font-mono text-[11px]">{b.provider} · {b.event_type}{b.is_payment ? <Badge tone="green">payment</Badge> : null}</td>
                <td className="px-4 py-2 text-xs">{b.plan_tier ?? "—"}</td>
                <td className="px-4 py-2 font-mono text-xs">{money(b.amount_minor, b.currency)}</td>
                <td className="px-4 py-2 text-xs">{b.period_start ? `${dateOnly(b.period_start)} – ${dateOnly(b.period_end)}` : "—"}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-xs text-[#6B645C]">No billing webhooks recorded for this business yet (history starts from this release).</p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cardClass}>
          <SectionTitle>Monthly consumption (12 months)</SectionTitle>
          <Bars
            title="Monthly tokens"
            labels={p.monthly.map((m) => m.month)}
            series={[
              { name: "Input", color: "#2D6A4F", values: p.monthly.map((m) => m.input_tokens) },
              { name: "Output", color: "#95D5B2", values: p.monthly.map((m) => m.output_tokens) },
            ]}
            format={(n) => short(Math.round(n))}
          />
        </section>
        <section className={cardClass}>
          <SectionTitle>AI model usage (this period)</SectionTitle>
          {p.models.length ? (
            <Table head={["Model", "Tokens", "Requests", "Failed", "Est. cost"]}>
              {p.models.map((m) => (
                <tr key={m.key}>
                  <td className="px-3 py-2 font-mono text-[11px]">{m.key}</td>
                  <td className="px-3 py-2 font-mono text-xs">{num(m.total_tokens)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{num(m.requests)}</td>
                  <td className={`px-3 py-2 font-mono text-xs ${m.failed ? "text-[#B91C1C]" : ""}`}>{num(m.failed)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{usd(m.cost_usd, 4)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="text-xs text-[#6B645C]">No AI calls this period.</p>
          )}
        </section>
      </div>

      <section className={cardClass}>
        <SectionTitle action={<Link href="/admin/keys" className="text-xs underline">Manage keys</Link>}>API keys</SectionTitle>
        {p.keys.length ? (
          <Table head={["Key", "Provider", "Status", "Models", "Last used"]}>
            {p.keys.map((k) => (
              <tr key={k.id}>
                <td className="px-3 py-2"><div className="text-sm">{k.label}</div><div className="font-mono text-xs text-[#5C554D]">{k.masked}</div></td>
                <td className="px-3 py-2 text-xs">{k.provider} · {k.environment}</td>
                <td className="px-3 py-2"><Badge tone={k.status === "enabled" ? "green" : "gray"}>{k.status}</Badge></td>
                <td className="px-3 py-2 font-mono text-[11px]">{k.allowed_models.join(", ") || "provider defaults"}</td>
                <td className="px-3 py-2 text-xs">{k.last_used_at ? when(k.last_used_at) : "never"}</td>
              </tr>
            ))}
          </Table>
        ) : null}
        <p className="mt-2 text-xs text-[#6B645C]">
          {p.platform_default_providers.length
            ? `Uses the platform keys (environment variables) for: ${p.platform_default_providers.join(", ")}.`
            : "Has its own key for every provider."}
        </p>
      </section>

      <section className={cardClass}>
        <SectionTitle>Quota changes</SectionTitle>
        {p.adjustments.length ? (
          <ul className="divide-y divide-[#EFEAE2] text-xs">
            {p.adjustments.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <span className={`font-mono ${a.delta_tokens < 0 ? "text-[#B91C1C]" : "text-[#059669]"}`}>{a.delta_tokens > 0 ? "+" : ""}{num(a.delta_tokens)}</span> · {a.kind.replace("_", " ")} · {a.reason}
                </span>
                <span className="text-[#6B645C]">{a.admin_email} · {when(a.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-[#6B645C]">No manual adjustments or allocation changes.</p>
        )}
      </section>

      <section>
        <SectionTitle>API request history (last 30 days)</SectionTitle>
        {logs ? (
          <>
            <Table head={["Time (UTC)", "Kind", "Model", "Agent", "In", "Out", "Result"]}>
              {logs.rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px]">{r.created_at.replace("T", " ").slice(0, 19)}</td>
                  <td className="px-4 py-2 text-xs">{r.kind}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">{r.provider} · {r.model ?? "—"}</td>
                  <td className="px-4 py-2 text-xs">{r.agent_name ?? "—"}</td>
                  <td className="px-4 py-2 font-mono text-xs">{num(r.input_tokens)}</td>
                  <td className="px-4 py-2 font-mono text-xs">{num(r.output_tokens)}</td>
                  <td className="px-4 py-2 text-xs">{r.success ? "ok" : <span className="text-[#B91C1C]">failed</span>}</td>
                </tr>
              ))}
            </Table>
            <div className="mt-2 flex justify-end gap-2 text-xs">
              <button type="button" className={secondaryButton} disabled={logPage <= 1} onClick={() => setLogPage(logPage - 1)}>Newer</button>
              <button type="button" className={secondaryButton} disabled={logPage * logs.page_size >= logs.total} onClick={() => setLogPage(logPage + 1)}>Older</button>
            </div>
          </>
        ) : (
          <Loading what="requests" />
        )}
      </section>
    </div>
  );
}
