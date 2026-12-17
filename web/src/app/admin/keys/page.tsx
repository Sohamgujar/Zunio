"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Badge, ErrorBox, Table, errMsg, num, usd, when } from "@/components/admin";
import { Loading, Note, SectionTitle, cardClass, inputClass, primaryButton, secondaryButton } from "@/components/admin-center";
import { api, type AdminKeyCreate, type AdminKeyOverview, type AdminMaskedKey, type AdminTenantSummary } from "@/lib/api";

const PROVIDERS: AdminKeyCreate["provider"][] = ["gemini", "groq", "openrouter"];

function statusTone(s: string) {
  return s === "enabled" ? "green" : s === "disabled" ? "amber" : "gray";
}

function AddKeyForm({ businesses, onCreated }: { businesses: AdminTenantSummary[]; onCreated: () => void }) {
  const [form, setForm] = useState<AdminKeyCreate>({ provider: "gemini", label: "", environment: "production", secret: "", tenant_id: null, allowed_models: [] });
  const [models, setModels] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = form.label.trim().length > 0 && form.secret.trim().length >= 8;
  return (
    <form
      className={`${cardClass} grid gap-3 md:grid-cols-3`}
      autoComplete="off"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        setError(null);
        try {
          await api.adminCreateKey({
            ...form,
            tenant_id: form.tenant_id || null,
            allowed_models: models.split(",").map((m) => m.trim()).filter(Boolean),
          });
          setForm({ ...form, label: "", secret: "", tenant_id: null });
          setModels("");
          onCreated();
        } catch (err) {
          setError(errMsg(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-xs text-[#5C554D]">
        Provider
        <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value as AdminKeyCreate["provider"] })} className={`${inputClass} mt-1 block w-full`}>
          {PROVIDERS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="text-xs text-[#5C554D]">
        Label
        <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. FitZone dedicated Gemini" className={`${inputClass} mt-1 block w-full`} />
      </label>
      <label className="text-xs text-[#5C554D]">
        Environment
        <select value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value as AdminKeyCreate["environment"] })} className={`${inputClass} mt-1 block w-full`}>
          <option value="production">production</option>
          <option value="staging">staging</option>
          <option value="development">development</option>
        </select>
      </label>
      <label className="text-xs text-[#5C554D] md:col-span-1">
        API key (stored encrypted, never shown again)
        <input type="password" autoComplete="new-password" spellCheck={false} value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} className={`${inputClass} mt-1 block w-full font-mono`} />
      </label>
      <label className="text-xs text-[#5C554D]">
        Assign to business (optional)
        <select value={form.tenant_id ?? ""} onChange={(e) => setForm({ ...form, tenant_id: e.target.value || null })} className={`${inputClass} mt-1 block w-full`}>
          <option value="">Not assigned (kept in the pool)</option>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>{b.business_name}</option>
          ))}
        </select>
      </label>
      <label className="text-xs text-[#5C554D]">
        Allowed models (optional, comma separated)
        <input value={models} onChange={(e) => setModels(e.target.value)} placeholder="blank = the provider's configured models" className={`${inputClass} mt-1 block w-full font-mono`} />
      </label>
      <div className="flex items-center gap-3 md:col-span-3">
        <button type="submit" className={primaryButton} disabled={!valid || busy}>{busy ? "Saving…" : "Add key"}</button>
        {error ? <p role="alert" className="text-xs text-[#B91C1C]">{error}</p> : null}
      </div>
    </form>
  );
}

function KeyRow({ k, businesses, onChanged }: { k: AdminMaskedKey; businesses: AdminTenantSummary[]; onChanged: () => void }) {
  const [rotating, setRotating] = useState(false);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setRotating(false);
      setSecret("");
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const locked = k.status === "rotated";
  return (
    <>
      <tr className="align-top">
        <td className="px-4 py-3">
          <div className="font-medium text-[#1F1C18]">{k.label}</div>
          <div className="font-mono text-xs text-[#5C554D]">{k.masked}</div>
          <div className="font-mono text-[10px] text-[#8A8279]" title="Keyed fingerprint (not reversible)">{k.fingerprint}</div>
        </td>
        <td className="px-4 py-3 text-xs">{k.provider}<div className="text-[#6B645C]">{k.environment}</div></td>
        <td className="px-4 py-3 text-xs">
          {locked ? (
            k.business_name ?? "—"
          ) : (
            <select
              aria-label={`Assign ${k.label}`}
              value={k.tenant_id ?? ""}
              disabled={busy}
              onChange={(e) => act(() => (e.target.value ? api.adminPatchKey(k.id, { tenant_id: e.target.value }) : api.adminPatchKey(k.id, { unassign: true })))}
              className={`${inputClass} w-44`}
            >
              <option value="">Not assigned</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.business_name}</option>
              ))}
            </select>
          )}
          {k.tenant_id ? <Link href={`/admin/tenants/${k.tenant_id}`} className="mt-1 block text-[11px] underline">Open business</Link> : null}
        </td>
        <td className="px-4 py-3 font-mono text-[11px]">{k.allowed_models.length ? k.allowed_models.join(", ") : "provider defaults"}</td>
        <td className="px-4 py-3"><Badge tone={statusTone(k.status)}>{k.status}</Badge></td>
        <td className="px-4 py-3 font-mono text-xs tabular">
          {num(k.requests)} req · {num(k.total_tokens)} tok
          <div className="text-[#6B645C]">{usd(k.cost_usd, 4)} · last used {k.last_used_at ? when(k.last_used_at) : "never"}</div>
        </td>
        <td className="px-4 py-3">
          {locked ? (
            <span className="text-xs text-[#6B645C]">Kept for history</span>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => act(() => api.adminPatchKey(k.id, { status: k.status === "enabled" ? "disabled" : "enabled" }))}>
                {k.status === "enabled" ? "Disable" : "Enable"}
              </button>
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setRotating(!rotating)} aria-expanded={rotating}>
                Rotate
              </button>
            </div>
          )}
          {error ? <p role="alert" className="mt-1 text-xs text-[#B91C1C]">{error}</p> : null}
        </td>
      </tr>
      {rotating ? (
        <tr>
          <td colSpan={7} className="px-4 pb-4">
            <form
              className="flex flex-wrap items-end gap-2 rounded-xl bg-[#FBF9F6] p-3"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                if (secret.trim().length >= 8) void act(() => api.adminRotateKey(k.id, secret.trim()));
              }}
            >
              <label className="min-w-64 flex-1 text-xs text-[#5C554D]">
                New key for {k.label} (the old one is kept as &quot;rotated&quot; and stops being used)
                <input type="password" autoComplete="new-password" spellCheck={false} value={secret} onChange={(e) => setSecret(e.target.value)} className={`${inputClass} mt-1 block w-full font-mono`} />
              </label>
              <button type="submit" className={primaryButton} disabled={busy || secret.trim().length < 8}>Rotate key</button>
            </form>
          </td>
        </tr>
      ) : null}
    </>
  );
}

export default function KeysPage() {
  const [data, setData] = useState<AdminKeyOverview | null>(null);
  const [businesses, setBusinesses] = useState<AdminTenantSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const [k, b] = await Promise.all([api.adminKeys(), api.adminTenants()]);
      setData(k);
      setBusinesses([...b].sort((x, y) => x.business_name.localeCompare(y.business_name)));
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading what="API keys" />;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-[#1F1C18]">API key management</h2>
        <p className="mt-0.5 text-xs text-[#6B645C]">Which provider key serves which business. Keys are only ever shown masked.</p>
      </div>

      <section>
        <SectionTitle>Platform keys (environment variables)</SectionTitle>
        <Table head={["Provider", "Key", "Models", "In fallback order", "Used by"]}>
          {data.platform_keys.map((p) => (
            <tr key={p.provider}>
              <td className="px-4 py-2.5 text-sm">{p.provider}</td>
              <td className="px-4 py-2.5 font-mono text-xs">{p.configured ? p.masked : <span className="text-[#B91C1C]">not configured</span>}</td>
              <td className="px-4 py-2.5 font-mono text-[11px]">{p.models.join(", ")}</td>
              <td className="px-4 py-2.5 text-xs">{p.in_fallback_order ? "yes" : "no"}</td>
              <td className="px-4 py-2.5 text-xs text-[#6B645C]">every business without its own {p.provider} key</td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-xs text-[#6B645C]">These come from the server&apos;s environment (Render). Nothing on this page can read, change or replace them.</p>
      </section>

      <section className="space-y-2">
        <SectionTitle>Add a provider key</SectionTitle>
        <AddKeyForm businesses={businesses} onCreated={() => void load()} />
      </section>

      <section>
        <SectionTitle>Stored keys</SectionTitle>
        {data.keys.length ? (
          <Table head={["Key", "Provider", "Business", "Models", "Status", "Usage", ""]}>
            {data.keys.map((k) => (
              <KeyRow key={`${k.id}-${k.status}-${k.tenant_id}`} k={k} businesses={businesses} onChanged={() => void load()} />
            ))}
          </Table>
        ) : (
          <p className="rounded-xl border border-dashed border-[#E6DFD5] px-4 py-6 text-center text-sm text-[#6B645C]">No keys stored. Every business uses the platform keys above.</p>
        )}
      </section>

      <Note>
        A key assigned to a business is used for that business&apos;s AI calls with that provider instead of the platform key; only one enabled key per provider per business.
        Keys are encrypted with TOKEN_ENCRYPTION_KEY, never logged, and never returned by the API: only the last 4 characters and a keyed fingerprint (used to refuse duplicates) are shown.
        Usage per key counts calls recorded since the key was added.
      </Note>
    </div>
  );
}
