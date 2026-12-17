"use client";

import { useCallback, useEffect, useState } from "react";

import { ErrorBox, Stat, Table, errMsg, inr, num, usd } from "@/components/admin";
import { Bars, EstimateTag, Loading, Note, RangePicker, SectionTitle, cardClass, short, useRange } from "@/components/admin-center";
import { api, type AdminBucket, type AdminGlobalUsage } from "@/lib/api";

function BucketTable({ rows, keyLabel }: { rows: AdminBucket[]; keyLabel: string }) {
  if (rows.length === 0) return <p className="py-4 text-sm text-[#6B645C]">No AI calls in this range.</p>;
  return (
    <Table head={[keyLabel, "Input tokens", "Output tokens", "Requests", "Failed", "Avg tokens / request", "Est. cost"]}>
      {rows.map((b) => {
        const ok = b.requests - b.failed;
        return (
          <tr key={b.key}>
            <td className="px-4 py-2.5 font-mono text-xs">{b.key}</td>
            <td className="px-4 py-2.5 font-mono text-xs tabular">{num(b.input_tokens)}</td>
            <td className="px-4 py-2.5 font-mono text-xs tabular">{num(b.output_tokens)}</td>
            <td className="px-4 py-2.5 font-mono text-xs tabular">{num(b.requests)}</td>
            <td className={`px-4 py-2.5 font-mono text-xs tabular ${b.failed ? "text-[#B91C1C]" : ""}`}>{num(b.failed)}</td>
            <td className="px-4 py-2.5 font-mono text-xs tabular">{ok ? num(Math.round(b.total_tokens / ok)) : "—"}</td>
            <td className="px-4 py-2.5 font-mono text-xs tabular">{usd(b.cost_usd, 4)}</td>
          </tr>
        );
      })}
    </Table>
  );
}

export default function ApiAnalyticsPage() {
  const [range, setRange] = useRange("this_month");
  const [data, setData] = useState<AdminGlobalUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminGlobalUsage(range));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1F1C18]">API analytics</h2>
          <p className="mt-0.5 text-xs text-[#6B645C]">All AI traffic across every business and provider, from recorded calls.</p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}
      {!data && !error ? <Loading what="API analytics" /> : null}
      {data ? (
        <>
          <section aria-labelledby="three-numbers" className="space-y-2">
            <SectionTitle>
              <span id="three-numbers">Three different token numbers</span>
            </SectionTitle>
            <dl className="grid gap-3 md:grid-cols-3">
              <Stat label="1. Consumed by customers (in range)" value={num(data.customer_total_tokens)} sub={`${num(data.customer_input_tokens)} input · ${num(data.customer_output_tokens)} output`} />
              <Stat
                label="2. Reported by AI providers (in range)"
                value={num(data.provider_reported_total_tokens)}
                sub={`includes ${num(data.unattributed_total_tokens)} tokens with no business attached · not invoice-verified`}
              />
              <Stat label="3. Allocated but not yet consumed (now)" value={num(data.allocated_unconsumed_tokens)} sub={`across current quota periods${data.unlimited_businesses ? ` · ${data.unlimited_businesses} unlimited not counted` : ""}`} />
            </dl>
          </section>

          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tokens today" value={num(data.tokens_today)} />
            <Stat label="Tokens this month" value={num(data.tokens_this_month)} />
            <Stat label="API requests" value={num(data.requests)} sub={`${num(data.successful_requests)} ok · ${num(data.failed_requests)} failed`} tone={data.failed_requests ? undefined : "good"} />
            <Stat label="Avg tokens / successful request" value={num(Math.round(data.avg_tokens_per_request))} />
            <Stat label="Estimated API spend" value={<>{usd(data.estimated_cost_usd, 4)}<EstimateTag /></>} sub={inr(data.estimated_cost_inr)} />
            <Stat label="Input tokens (all)" value={num(data.provider_reported_input_tokens)} />
            <Stat label="Output tokens (all)" value={num(data.provider_reported_output_tokens)} />
            <Stat label="Anthropic Claude requests" value={num(data.claude_requests)} sub="Zeroleak doesn't call Claude today" />
          </dl>

          <section className={cardClass}>
            <SectionTitle>Daily tokens</SectionTitle>
            {data.daily.length ? (
              <Bars
                title="Daily input and output tokens"
                labels={data.daily.map((d) => d.key)}
                series={[
                  { name: "Input", color: "#2D6A4F", values: data.daily.map((d) => d.input_tokens) },
                  { name: "Output", color: "#95D5B2", values: data.daily.map((d) => d.output_tokens) },
                ]}
                format={(n) => short(Math.round(n))}
              />
            ) : (
              <p className="text-sm text-[#6B645C]">No AI calls in this range.</p>
            )}
          </section>

          <section className={cardClass}>
            <SectionTitle>Daily estimated cost</SectionTitle>
            {data.daily.length ? (
              <Bars title="Daily estimated cost" labels={data.daily.map((d) => d.key)} series={[{ name: "Est. cost (USD)", color: "#1B4332", values: data.daily.map((d) => d.cost_usd) }]} format={(n) => usd(n, 4)} />
            ) : (
              <p className="text-sm text-[#6B645C]">No AI calls in this range.</p>
            )}
          </section>

          <section>
            <SectionTitle>By provider</SectionTitle>
            <BucketTable rows={data.providers} keyLabel="Provider" />
          </section>
          <section>
            <SectionTitle>By model</SectionTitle>
            <BucketTable rows={data.models} keyLabel="Model" />
          </section>

          <Note>
            Token counts come from each provider&apos;s API response (prompt/candidates for Gemini, usage for Groq and OpenRouter). Zeroleak has no access to provider invoices, so none of these numbers are verified billing.
            Costs use the price table on the Settings page; OpenRouter free models are $0. A failed request records no tokens. Estimated spend also includes embeddings, WhatsApp and email costs.
          </Note>
        </>
      ) : null}
    </div>
  );
}
