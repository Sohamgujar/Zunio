"use client";

import { useCallback, useEffect, useState } from "react";

import { ErrorBox, Table, errMsg } from "@/components/admin";
import { Loading, Note, SectionTitle, cardClass } from "@/components/admin-center";
import { api, type AdminSettings } from "@/lib/api";

export default function SettingsPage() {
  const [data, setData] = useState<AdminSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminSettings());
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading what="settings" />;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-[#1F1C18]">Settings</h2>
        <p className="mt-0.5 text-xs text-[#6B645C]">How the AI pipeline, quotas and cost estimates are configured. Read-only: these come from server environment variables and code.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={cardClass}>
          <SectionTitle>AI providers</SectionTitle>
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-[#6B645C]">Fallback order</dt><dd className="font-mono">{data.llm_fallback_order.join(" → ")}</dd></div>
            {Object.entries(data.models).map(([p, m]) => (
              <div key={p}>
                <dt className="text-xs text-[#6B645C]">{p} models (fast / reasoning) · max output {data.max_output_tokens[p]?.toLocaleString()} tokens</dt>
                <dd className="font-mono text-xs">{m.join(" / ")}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={cardClass}>
          <SectionTitle>Token quotas</SectionTitle>
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-[#6B645C]">Quota period</dt><dd>{data.quota_period_rule}</dd></div>
            <div><dt className="text-xs text-[#6B645C]">Enforcement</dt><dd>{data.reservation_rule}</dd></div>
            <div><dt className="text-xs text-[#6B645C]">Warnings at</dt><dd>{data.warning_thresholds.map((t) => `${t}%`).join(", ")} of the allowance</dd></div>
          </dl>
        </section>
      </div>

      <section>
        <SectionTitle>Cost estimate price table (USD per 1M tokens)</SectionTitle>
        <Table head={["Model prefix / provider", "Input", "Output"]}>
          {Object.entries(data.llm_prices_per_million).map(([k, [i, o]]) => (
            <tr key={k}>
              <td className="px-4 py-2 font-mono text-xs">{k}</td>
              <td className="px-4 py-2 font-mono text-xs">${i}</td>
              <td className="px-4 py-2 font-mono text-xs">${o}</td>
            </tr>
          ))}
          <tr>
            <td className="px-4 py-2 font-mono text-xs">anything else</td>
            <td className="px-4 py-2 font-mono text-xs">${data.fallback_price_per_million[0]}</td>
            <td className="px-4 py-2 font-mono text-xs">${data.fallback_price_per_million[1]}</td>
          </tr>
          <tr>
            <td className="px-4 py-2 font-mono text-xs">openrouter (free tier)</td>
            <td className="px-4 py-2 font-mono text-xs">$0</td>
            <td className="px-4 py-2 font-mono text-xs">$0</td>
          </tr>
        </Table>
        <p className="mt-2 text-xs text-[#6B645C]">Embeddings: ${data.embedding_usd_per_million} per 1M tokens · USD→INR rate used for display: {data.usd_to_inr_rate}</p>
      </section>

      <Note>
        Prices live in backend/app/services/pricing.py and must be checked against each provider&apos;s current price list. Cost is calculated when a call is recorded, so a price change
        only affects calls recorded afterwards. Every cost in this console is an estimate, not a provider invoice.
      </Note>
    </div>
  );
}
