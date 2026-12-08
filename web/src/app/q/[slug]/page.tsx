"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  api,
  ApiError,
  type CustomerProfile,
  type CustomerTokenItem,
  type PublicQueueResponse,
} from "@/lib/api";
import { usePolling } from "@/components/chat/usePolling";
import {
  isCustomerApp,
  shouldShowApkDownloadPrompt,
  upsertSavedBusiness,
} from "@/lib/mobileApp";
import { OpenInAppBanner } from "@/components/OpenInAppBanner";

export default function PublicQueueTrackerPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [sessionKey, setSessionKey] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [data, setData] = useState<PublicQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inCustomerApp, setInCustomerApp] = useState(false);
  const [showAppPrompt, setShowAppPrompt] = useState(false);
  const [handoffFrom, setHandoffFrom] = useState<string>("");
  // Customer account (when the business requires a login to request tokens).
  const [customerToken, setCustomerToken] = useState<string>("");
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [myTokens, setMyTokens] = useState<CustomerTokenItem[]>([]);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const customerKey = `zl_customer_${slug}`;

  useEffect(() => {
    const appMode = isCustomerApp();
    setInCustomerApp(appMode);
    setShowAppPrompt(shouldShowApkDownloadPrompt());

    if (typeof window === "undefined") return;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const handoffSession = urlParams.get("session")?.trim();
      const handoffPhone = urlParams.get("phone")?.trim();
      // A business's own website can pre-fill the token form, e.g. a gaming
      // cafe sending the seats and time picked on its floor plan:
      // /q/<slug>?name=Aarav&phone=98...&notes=PC 1 (bean bag) · 7pm–9pm
      const handoffName = urlParams.get("name")?.trim().slice(0, 120);
      const handoffNotes = urlParams.get("notes")?.trim().slice(0, 500);
      const handoffSource = urlParams.get("source")?.trim().slice(0, 60);
      if (handoffSession) {
        setSessionKey(handoffSession);
      }
      if (handoffName) setName(handoffName);
      if (handoffNotes) setNotes(handoffNotes);
      if (handoffSource) setHandoffFrom(handoffSource);
      if (handoffPhone) {
        if (slug) {
          window.localStorage.setItem(`zl_queue_phone_${slug}`, handoffPhone);
        }
        setPhone(handoffPhone);
      }
      // Keep personal details out of the address bar and browser history.
      if (handoffPhone || handoffName) {
        urlParams.delete("phone");
        urlParams.delete("name");
        const qs = urlParams.toString();
        const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
        window.history.replaceState(null, "", cleanUrl);
      }
    } catch {
      // Ignore URL/storage restrictions
    }
  }, [slug]);

  useEffect(() => {
    if (!slug || typeof window === "undefined") return;
    const saved = window.localStorage.getItem(`zl_queue_phone_${slug}`);
    if (saved) setPhone(saved);
    try {
      const savedCustomer = window.localStorage.getItem(`zl_customer_${slug}`);
      if (savedCustomer) setCustomerToken(savedCustomer);
    } catch {
      // Storage blocked: the customer logs in again.
    }
  }, [slug]);

  const logOut = useCallback(() => {
    setCustomerToken("");
    setCustomer(null);
    setMyTokens([]);
    try {
      window.localStorage.removeItem(customerKey);
    } catch {
      // ignore
    }
  }, [customerKey]);

  const loadCustomer = useCallback(async () => {
    if (!slug || !customerToken) return;
    try {
      const [me, mine] = await Promise.all([
        customer ? Promise.resolve(customer) : api.customerMe(slug, customerToken),
        api.customerTokens(slug, customerToken),
      ]);
      setCustomer(me);
      setMyTokens(mine.tokens);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) logOut();
    }
  }, [slug, customerToken, customer, logOut]);

  useEffect(() => {
    void loadCustomer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, customerToken]);

  usePolling(() => loadCustomer(), 8000, !!slug && !!customerToken && !submitting);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const session =
        authMode === "register"
          ? await api.customerRegister(slug, {
              name: name.trim(),
              email: email.trim(),
              password,
              phone: phone.trim(),
            })
          : await api.customerLogin(slug, { email: email.trim(), password });
      try {
        window.localStorage.setItem(customerKey, session.access_token);
      } catch {
        // ignore
      }
      setPassword("");
      setCustomer(session.customer);
      setCustomerToken(session.access_token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign you in.");
    } finally {
      setSubmitting(false);
    }
  };

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!slug) return;
      if (!opts?.silent) setLoading(true);
      try {
        let handoffPhone: string | undefined;
        let handoffSession: string | undefined;
        if (typeof window !== "undefined") {
          const urlParams = new URLSearchParams(window.location.search);
          handoffPhone = urlParams.get("phone")?.trim() || undefined;
          handoffSession = urlParams.get("session")?.trim() || undefined;
        }
        const savedPhone =
          handoffPhone ||
          (typeof window !== "undefined"
            ? window.localStorage.getItem(`zl_queue_phone_${slug}`) || undefined
            : undefined);
        const res = await api.getPublicQueue(slug, {
          session_key: sessionKey || handoffSession || undefined,
          phone: savedPhone,
        });
        setData(res);
        setSessionKey((prev) => prev || res.session_key);
        setError(null);
        upsertSavedBusiness({
          slug,
          business_name: res.business_name,
          business_category: "business",
          booking_enabled: true,
        });
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof ApiError ? err.message : "Could not load live queue.");
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [slug, sessionKey]
  );

  useEffect(() => {
    void load();
  }, [load]);

  usePolling(() => load({ silent: true }), 8000, !!slug && !submitting);

  const handleRequestToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || submitting) return;
    if (!customerToken && (!name.trim() || !phone.trim())) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.requestPublicToken(
        slug,
        {
          customer_name: customerToken ? undefined : name.trim(),
          customer_phone: customerToken ? undefined : phone.trim(),
          session_key: sessionKey || data?.session_key,
          notes: notes.trim() || undefined,
        },
        customerToken || undefined
      );
      if (customerToken) await loadCustomer();
      if (typeof window !== "undefined" && !customerToken) {
        window.localStorage.setItem(`zl_queue_phone_${slug}`, phone.trim());
      }
      await load({ silent: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not request token.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-[#6B645C]">
        Loading live queue…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-[#A33D1E]">{error}</p>
        {slug && (
          <Link
            href={`/b/${encodeURIComponent(slug)}?mode=chat`}
            className="mt-4 inline-flex items-center rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#143326]"
          >
            Open Assistant Chat
          </Link>
        )}
      </div>
    );
  }

  if (!data) return null;

  // A logged-in customer's own token comes from their account; otherwise from the saved phone.
  const accountToken =
    myTokens.find((t) => ["pending_approval", "waiting", "called"].includes(t.status)) ?? null;
  const myToken = customerToken ? accountToken : data.my_token;
  const needsLogin = !!data.require_customer_login && !customerToken;

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      {!inCustomerApp && showAppPrompt && (
        <div className="mb-4">
          <OpenInAppBanner
            variant="bar"
            deepLinkPath={`/q/${encodeURIComponent(slug)}`}
            deepLinkParams={{
              session: sessionKey || data.session_key || undefined,
              phone: phone.trim() || undefined,
            }}
            onDismiss={() => setShowAppPrompt(false)}
          />
        </div>
      )}

      <div className="mb-4 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
          Live Queue
        </p>
        <h1 className="font-display text-2xl font-semibold text-[#1F1C18]">
          {data.business_name}
        </h1>
        <p className="mt-1 text-xs text-[#6B645C]">
          {data.session_label} · {data.queue_date}
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {inCustomerApp && (
            <Link
              href="/app"
              className="inline-flex items-center rounded-full border border-[#E5DEC9] bg-white px-3 py-1 text-xs font-medium text-[#1B4332] transition hover:bg-[#F8FBF9]"
            >
              ← All Businesses
            </Link>
          )}
          <Link
            href={`/b/${encodeURIComponent(slug)}?mode=chat`}
            className="inline-flex items-center rounded-full border border-[#E5DEC9] bg-white px-3 py-1 text-xs font-medium text-[#1B4332] transition hover:bg-[#F8FBF9]"
          >
            ← Open Assistant Chat
          </Link>
        </div>
      </div>

      {/* Session Picker */}
      {data.sessions.length > 1 && (
        <div className="mb-4 flex flex-wrap justify-center gap-1.5">
          {data.sessions.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSessionKey(s.key)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                data.session_key === s.key
                  ? "bg-[#1B4332] text-white"
                  : "border border-[#E5DEC9] bg-white text-[#575049]"
              }`}
            >
              {s.label} ({s.start}–{s.end})
            </button>
          ))}
        </div>
      )}

      {/* Live Counter Card */}
      <div className="rounded-3xl border border-[#D4E2D9] bg-[#1B4332] p-6 text-center text-white shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wider text-[#B7D7C5]">
          Now Serving Token
        </p>
        <div className="mt-2 font-mono text-5xl font-bold">
          {data.now_serving_number !== null ? `#${data.now_serving_number}` : "—"}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#143326] p-3 text-xs">
          <div>
            <p className="text-[#B7D7C5]">Waiting</p>
            <p className="mt-0.5 text-base font-semibold">{data.waiting_count}</p>
          </div>
          <div>
            <p className="text-[#B7D7C5]">Est. Wait</p>
            <p className="mt-0.5 text-base font-semibold">~{data.est_wait_minutes} min</p>
          </div>
        </div>
        {data.queue_paused && (
          <p className="mt-3 rounded-xl bg-[#C25934] px-3 py-1.5 text-xs font-medium">
            Queue is temporarily paused by reception
          </p>
        )}
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-[#F2C6B8] bg-[#FDF2EE] px-4 py-2.5 text-xs text-[#A33D1E]">
          {error}
        </div>
      )}

      {customer && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-[#E5DEC9] bg-white px-4 py-2.5 text-xs text-[#575049]">
          <span>
            Signed in as <span className="font-semibold text-[#1F1C18]">{customer.name}</span> ·{" "}
            {customer.email}
          </span>
          <button type="button" onClick={logOut} className="font-medium text-[#1B4332] underline">
            Log out
          </button>
        </div>
      )}

      {/* Patient's Own Token Status */}
      {myToken && (
        <div className="mt-4 rounded-2xl border border-[#D4E2D9] bg-white p-5 shadow-sm">
          {myToken.status === "pending_approval" ? (
            <div className="text-center">
              <span className="inline-block rounded-full bg-[#FEF6E6] px-3 py-1 text-xs font-semibold text-[#9A6312]">
                Pending Reception Approval
              </span>
              <p className="mt-2 text-sm text-[#1F1C18]">
                Your request is with reception. Your token number will appear here automatically
                once accepted.
              </p>
            </div>
          ) : myToken.status === "called" ? (
            <div className="text-center">
              <span className="inline-block rounded-full bg-[#E8F3EC] px-3 py-1 text-xs font-semibold text-[#1B4332]">
                It&apos;s Your Turn!
              </span>
              <p className="mt-2 font-mono text-3xl font-bold text-[#1B4332]">
                Token #{myToken.token_number}
              </p>
              <p className="mt-1 text-xs text-[#6B645C]">Please proceed to reception now.</p>
            </div>
          ) : myToken.status === "waiting" ? (
            <div className="text-center">
              <p className="text-xs font-medium uppercase tracking-wider text-[#6B645C]">
                Your Confirmed Token
              </p>
              <p className="mt-1 font-mono text-3xl font-bold text-[#1B4332]">
                #{myToken.token_number}
              </p>
              <p className="mt-2 text-sm font-medium text-[#1F1C18]">
                {myToken.people_ahead === 0
                  ? "You are next!"
                  : `${myToken.people_ahead} ${myToken.people_ahead === 1 ? "person" : "people"} ahead · ~${myToken.est_wait_minutes} min`}
              </p>
            </div>
          ) : (
            <div className="text-center text-xs text-[#6B645C]">
              Token #{myToken.token_number ?? "—"} status: {myToken.status}
            </div>
          )}
        </div>
      )}

      {/* Request Token Form */}
      {needsLogin && (
        <form
          onSubmit={handleAuth}
          className="mt-4 space-y-3 rounded-2xl border border-[#E5DEC9] bg-white p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-[#1F1C18]">
            {authMode === "login" ? "Log in to request a token" : "Create your account"}
          </h2>
          <p className="text-xs text-[#6B645C]">
            {data.business_name} takes online token requests from signed-in customers only.
          </p>
          {handoffFrom && notes && (
            <div className="rounded-xl border border-[#D4E2D9] bg-[#F8FBF9] px-3 py-2 text-xs text-[#1F1C18]">
              <p className="font-semibold text-[#1B4332]">From {handoffFrom}</p>
              <p className="mt-0.5">{notes}</p>
            </div>
          )}
          {authMode === "register" && (
            <>
              <input
                type="text"
                required
                placeholder="Your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
              />
              <input
                type="tel"
                required
                placeholder="10-digit WhatsApp / mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
              />
            </>
          )}
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
          />
          <input
            type="password"
            required
            minLength={authMode === "register" ? 8 : undefined}
            autoComplete={authMode === "register" ? "new-password" : "current-password"}
            placeholder={authMode === "register" ? "Password (8+ characters)" : "Password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-50"
          >
            {submitting ? "Please wait…" : authMode === "login" ? "Log in" : "Create account"}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode(authMode === "login" ? "register" : "login");
              setError(null);
            }}
            className="w-full text-xs font-medium text-[#1B4332] underline"
          >
            {authMode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
          </button>
        </form>
      )}

      {!needsLogin && (!myToken ||
        ["served", "skipped", "cancelled"].includes(myToken.status)) && (
        <form
          onSubmit={handleRequestToken}
          className="mt-4 space-y-3 rounded-2xl border border-[#E5DEC9] bg-white p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-[#1F1C18]">Book a Token from Home</h2>
          <p className="text-xs text-[#6B645C]">
            {customer
              ? "Reception will approve your request and your token number will appear here."
              : "Enter your name and mobile number. Reception will approve and send your token number."}
          </p>
          {handoffFrom && notes && (
            <div className="rounded-xl border border-[#D4E2D9] bg-[#F8FBF9] px-3 py-2 text-xs text-[#1F1C18]">
              <p className="font-semibold text-[#1B4332]">From {handoffFrom}</p>
              <p className="mt-0.5">{notes}</p>
            </div>
          )}
          {!customer && (
            <>
              <input
                type="text"
                required
                placeholder="Your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
              />
              <input
                type="tel"
                required
                placeholder="10-digit WhatsApp / mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
              />
            </>
          )}
          <input
            type="text"
            placeholder="Reason / visit note (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-[#E5DEC9] px-3 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={submitting || data.queue_paused}
            className="w-full rounded-xl bg-[#1B4332] py-3 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-50"
          >
            {submitting ? "Requesting…" : "Request Token"}
          </button>
        </form>
      )}
    </div>
  );
}
