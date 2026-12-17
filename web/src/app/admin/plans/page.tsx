"use client";

import { useCallback, useEffect, useState } from "react";

import { ErrorBox, Table, errMsg, num } from "@/components/admin";
import { Loading, Note, inputClass, primaryButton, secondaryButton } from "@/components/admin-center";
import { api, type AdminPlanRow } from "@/lib/api";

function PlanEditor({ plan, onSaved }: { plan: AdminPlanRow; onSaved: (rows: AdminPlanRow[]) => void }) {
  const [label, setLabel] = useState(plan.label);
  const [alloc, setAlloc] = useState(String(plan.monthly_token_allocation));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allocNum = Number(alloc.replace(/,/g, ""));
  const dirty = label !== plan.label || alloc !== String(plan.monthly_token_allocation);
  const valid = label.trim().length > 0 && Number.isInteger(allocNum) && allocNum >= 0;
  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <input aria-label={`${plan.tier} label`} value={label} onChange={(e) => setLabel(e.target.value)} className={`${inputClass} w-32`} />
        <div className="mt-1 font-mono text-[10px] text-[#8A8279]">{plan.tier}</div>
      </td>
      <td className="px-4 py-3 font-mono text-sm tabular">₹{num(plan.price_inr)}</td>
      <td className="px-4 py-3 font-mono text-sm tabular">${num(plan.price_usd)}</td>
      <td className="px-4 py-3">
        <input aria-label={`${plan.tier} monthly token allocation`} value={alloc} onChange={(e) => setAlloc(e.target.value)} inputMode="numeric" className={`${inputClass} w-36`} />
      </td>
      <td className="px-4 py-3 font-mono text-sm tabular">{num(plan.monthly_reply_limit)}</td>
      <td className="px-4 py-3 font-mono text-sm tabular">{plan.businesses}</td>
      <td className="px-4 py-3">
        <div className="flex gap-2">
          <button
            type="button"
            className={primaryButton}
            disabled={!dirty || !valid || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                onSaved(
                  await api.adminPatchPlanConfig(plan.tier, { label: label.trim(), monthly_token_allocation: allocNum }),
                );
              } catch (e) {
                setError(errMsg(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={!dirty || busy}
            onClick={() => {
              setLabel(plan.label);
              setAlloc(String(plan.monthly_token_allocation));
            }}
          >
            Reset
          </button>
        </div>
        {error ? <p role="alert" className="mt-1 text-xs text-[#B91C1C]">{error}</p> : null}
      </td>
    </tr>
  );
}

export default function PlansPage() {
  const [plans, setPlans] = useState<AdminPlanRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setPlans(await api.adminPlans());
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!plans) return <Loading what="plans" />;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-[#1F1C18]">Subscription &amp; plans</h2>
        <p className="mt-0.5 text-xs text-[#6B645C]">Prices and the default monthly token allocation for each plan.</p>
      </div>
      <Table head={["Plan", "Price (₹/mo)", "Price ($/mo)", "Token allocation / period", "AI replies / mo", "Businesses", ""]}>
        {plans.map((p) => (
          <PlanEditor key={`${p.tier}-${p.label}-${p.monthly_token_allocation}`} plan={p} onSaved={setPlans} />
        ))}
      </Table>
      <Note>
        The token allocation is applied when a business is moved onto the plan (from its profile page). Businesses already on a plan keep their own allocation, so a change here
        never silently changes a paying customer&apos;s limit. Prices and AI-reply allowances are read from the billing code (backend/app/services/billing.py), which also drives
        checkout, so they are shown here but not editable.
      </Note>
    </div>
  );
}
