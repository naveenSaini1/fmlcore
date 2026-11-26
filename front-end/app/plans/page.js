"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, refreshSession } from "../../lib/api";
import { avatarPlan, planNames } from "../../lib/membership";
import { useSession } from "../../lib/session";

const button = "inline-flex min-h-11 items-center justify-center border-2 border-ink bg-lime px-4 py-2 font-extrabold disabled:opacity-50";
const money = amount => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount / 100);
const date = value => new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
const term = months => `${months} ${months === 1 ? "month" : "months"}`;

let checkoutScript;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  checkoutScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Checkout could not load."));
    script.onerror = () => reject(new Error("Checkout could not load. Try again."));
    document.head.append(script);
  }).catch(error => { checkoutScript = null; throw error; });
  return checkoutScript;
}

export default function PlansPage() {
  const { user, ready } = useSession();
  const [catalog, setCatalog] = useState(null);
  const [membership, setMembership] = useState(null);
  const [selected, setSelected] = useState(null);
  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState("idle");
  const [notice, setNotice] = useState("");

  const loadMembership = useCallback(() => api("/membership/me", { cache: "no-store", dedupe: false }).then(setMembership), []);
  useEffect(() => {
    api("/membership/plans", { cache: "no-store" }).then(setCatalog).catch(error => setNotice(error.message));
  }, []);
  useEffect(() => {
    if (ready && user?.id) loadMembership().catch(error => setNotice(error.message));
  }, [ready, user?.id, loadMembership]);

  const confirmed = useCallback(async (result) => {
    if (result.status === "paid") {
      setStatus("paid");
      setSelected(null);
      setNotice("Payment confirmed. Your membership and new-chat credits are ready.");
      await Promise.allSettled([loadMembership(), refreshSession()]);
      return true;
    }
    if (result.status === "failed") {
      setStatus("failed");
      setNotice("Payment did not go through. You can retry checkout.");
      return true;
    }
    if (result.status === "review") {
      setStatus("review");
      setNotice(`Payment requires review. Contact support with order ${result.id} before paying again.`);
      return true;
    }
    return false;
  }, [loadMembership]);

  useEffect(() => {
    if (!order || status !== "pending") return;
    let checks = 0;
    const timer = setInterval(async () => {
      if (++checks > 12) {
        clearInterval(timer);
        setNotice("Payment is still being confirmed. Check the order again before retrying payment.");
        return;
      }
      try {
        await confirmed(await api(`/membership/orders/${order.id}`, { cache: "no-store", dedupe: false }));
      } catch {}
    }, 5000);
    return () => clearInterval(timer);
  }, [order, status, confirmed]);

  const busy = ["opening", "checkout", "pending"].includes(status);
  async function pay() {
    if (!selected || busy) return;
    setStatus("opening");
    setNotice("");
    try {
      const purchase = await api("/membership/orders", { method: "POST", body: JSON.stringify({
        plan: selected.code, amount_paise: selected.amount_paise, months: selected.months,
      }) });
      setOrder(purchase);
      if (await confirmed(purchase)) return;
      if (purchase.status === "pending") {
        setStatus("pending");
        setNotice("Your payment is being confirmed.");
        return;
      }
      const Razorpay = await loadCheckout();
      const checkout = new Razorpay({
        key: purchase.key_id, order_id: purchase.provider_order_id, amount: purchase.amount_paise,
        currency: purchase.currency, name: "FMLCore", description: `${planNames[purchase.plan]} · ${term(purchase.months)}`,
        prefill: { email: user.email },
        modal: { ondismiss: () => setStatus(previous => previous === "checkout" ? "cancelled" : previous) },
        handler: async (payment) => {
          setStatus("pending");
          setNotice("Your payment is being confirmed.");
          try {
            const result = await api(`/membership/orders/${purchase.id}/verify`, {
              method: "POST", body: JSON.stringify({ payment_id: payment.razorpay_payment_id, signature: payment.razorpay_signature }),
            });
            await confirmed(result);
          } catch {
            setNotice("Payment confirmation is taking longer than expected. Check your order before paying again.");
          }
        },
      });
      checkout.on("payment.failed", () => setNotice("The payment did not go through. You can retry in Razorpay."));
      setStatus("checkout");
      checkout.open();
    } catch (error) {
      setStatus("failed");
      setNotice(error.message);
    }
  }

  function choose(plan) {
    setSelected(plan);
    setNotice("");
    setStatus("idle");
    requestAnimationFrame(() => document.getElementById("membership-checkout")?.focus());
  }

  return <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
    <Link href="/profile" className="font-bold underline">Back to profile</Link>
    <h1 className="mt-4 font-display text-4xl font-black sm:text-6xl">Plans & membership</h1>
    <p className="mt-3 max-w-2xl text-lg">Write longer posts and confessions and unlock more private chats. Pay once for each membership period.</p>
    {membership && <div className="my-6 flex flex-wrap gap-x-5 gap-y-1 border-2 border-ink bg-paper p-4">
      <strong>Your current plan: {planNames[membership.plan]}</strong>
      <span>{membership.chat_credits} new-chat credits available</span>
      {!membership.can_purchase && <span>Active until {date(membership.expires_at)}</span>}
    </div>}
    {catalog && !catalog.checkout_enabled && <p className="mt-5 border-2 border-ink bg-paper p-3">Online checkout is currently unavailable.</p>}
    {membership && !membership.can_purchase && <p className="mt-4">You can buy another plan after your current membership expires.</p>}
    {catalog && <div className="mt-6 grid gap-5 sm:grid-cols-3">
      {catalog.plans.map(plan => {
        const isCurrent = membership?.plan === plan.code;
        const isSelected = selected?.code === plan.code;
        return <article key={plan.code} data-current-plan={isCurrent ? "true" : undefined} className="membership-plan-card flex min-w-0 flex-col gap-3 border-4 border-ink bg-paper p-5 shadow-[5px_5px_0_var(--color-shadow)]">
        {isCurrent && <p className="membership-current-badge self-start px-3 py-1 text-sm font-extrabold">✓ Your current plan</p>}
        <div className="flex items-center gap-3">
          <span {...avatarPlan(plan.code)} className="h-7 w-7 rounded-full bg-white" aria-hidden="true" />
          <h2 className="font-display text-2xl font-extrabold">{planNames[plan.code]}</h2>
        </div>
        <p className="font-display text-3xl font-black">{money(plan.amount_paise)}</p>
        <p>For {term(plan.months)}</p>
        <ul className="mb-2 grow space-y-1">
          <li>{plan.word_limit.toLocaleString()} words per post or confession</li>
          <li>{plan.chat_grant} additional private chats</li>
        </ul>
        {isCurrent
          ? <p className="border-t-2 border-ink pt-3 font-bold">You’re on {planNames[plan.code]}.<span className="mt-1 block text-sm font-normal">Active until {date(membership.expires_at)}</span></p>
          : ready && !user && plan.enabled && catalog.checkout_enabled
          ? <Link href="/login" className={button}>Log in to choose</Link>
          : <button type="button" className={button} aria-pressed={isSelected} onClick={() => choose(plan)}
            disabled={!plan.enabled || !catalog.checkout_enabled || !membership?.can_purchase || busy || status === "review"}>
            {!plan.enabled ? "Unavailable" : isSelected ? "Selected" : `Choose ${planNames[plan.code]}`}
          </button>}
      </article>;})}
    </div>}
    <p className="mt-6">Your chats and unused chat credits stay available when membership expires.</p>
    {selected && <section id="membership-checkout" tabIndex={-1} className="mt-6 scroll-mt-5 border-4 border-ink bg-white p-5">
      <h2 className="font-display text-2xl font-extrabold">Pay for {planNames[selected.code]}</h2>
      <p className="mt-2">{money(selected.amount_paise)} for {term(selected.months)}. Includes {selected.chat_grant} new-chat credits.</p>
      <p>No automatic renewal.</p>
      {status === "cancelled" && <p className="mt-3">Checkout closed. You can reopen it when ready.</p>}
      {membership?.can_purchase && !["paid", "review"].includes(status) && <button type="button" className={`${button} mt-4`} disabled={busy} onClick={pay}>
        {status === "opening" ? "Opening checkout…" : "Pay with Razorpay"}
      </button>}
      {status === "pending" && order && <button className="mt-4 block font-bold underline" type="button" onClick={async () => {
        try {
          if (!await confirmed(await api(`/membership/orders/${order.id}`, { cache: "no-store", dedupe: false }))) {
            setNotice("Payment is still being confirmed.");
          }
        } catch (error) { setNotice(error.message); }
      }}>Check payment status</button>}
    </section>}
    {notice && <p role="status" className="mt-5 break-words border-2 border-ink bg-paper p-4">{notice}</p>}
  </main>;
}
