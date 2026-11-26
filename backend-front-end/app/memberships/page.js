"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readApiResponse } from "../lib/api-response.mjs";

async function api(path, options = {}) {
  return readApiResponse(await fetch(`/api/admin/membership${path}`, {
    credentials: "include", cache: "no-store", ...options,
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
  }));
}

const money = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount / 100);
const date = (value) => value ? new Date(value).toLocaleString() : "—";

function PlanForm({ plan, onSave }) {
  const [price, setPrice] = useState(String(plan.amount_paise / 100));
  const [months, setMonths] = useState(plan.months);
  const [enabled, setEnabled] = useState(plan.enabled);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      await onSave(plan.code, { amount_paise: Math.round(Number(price) * 100), months: Number(months), enabled });
      setNotice("Plan saved.");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="card membership-plan-form" onSubmit={save}>
    <h3 style={{ textTransform: "capitalize" }}>{plan.code}</h3>
    <p>{plan.word_limit.toLocaleString()} words · {plan.chat_grant} additional chats</p>
    <label>Price (₹)<input type="number" min="1" max="100000" step="0.01" value={price} onChange={event => setPrice(event.target.value)} required /></label>
    <label>Duration (months)<input type="number" min="1" max="36" step="1" value={months} onChange={event => setMonths(event.target.value)} required /></label>
    <label><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Available to purchase</label>
    <button disabled={busy} type="submit">{busy ? "Saving…" : "Save plan"}</button>
    {notice && <p role="status">{notice}</p>}
  </form>;
}

export default function MembershipAdmin() {
  const [catalog, setCatalog] = useState(null);
  const [results, setResults] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/plans").then(setCatalog).catch(err => setError(err.message));
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`/orders?page=${page}`).then(data => {
      if (active) setResults(data);
    }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);

  async function save(code, values) {
    const result = await api(`/plans/${code}`, { method: "PATCH", body: JSON.stringify(values) });
    setCatalog(current => ({ ...current, plans: current.plans.map(plan => plan.code === code ? result : plan) }));
  }

  return <main className="shell membership-admin">
    <nav className="admin-tabs" aria-label="Admin pages">
      <Link className="admin-tab" href="/">Overview</Link>
      <Link className="admin-tab" href="/match-explorer">Match Explorer</Link>
      <Link className="admin-tab active" href="/memberships">Memberships</Link>
    </nav>
    <h1>Memberships</h1>
    {error && <p role="alert">{error} <Link href="/">Back to admin sign-in</Link></p>}
    {catalog && <>
      <h2>Plan prices and duration</h2>
      <p>Checkout is {catalog.checkout_enabled ? "enabled" : "disabled"}.</p>
      <div className="membership-plan-grid">
        {catalog.plans.map(plan => <PlanForm key={plan.code} plan={plan} onSave={save} />)}
      </div>
    </>}
    {results && <section className="card">
      <h2>Purchases</h2>
      {results.orders.length ? <div className="membership-order-table"><table>
        <thead><tr><th>Customer</th><th>Purchase</th><th>Payment</th><th>Membership</th><th>Provider references</th></tr></thead>
        <tbody>{results.orders.map(order => <tr key={order.id}>
          <td><strong>@{order.username}</strong><br />{order.email}</td>
          <td>{order.plan} · {money(order.amount_paise)}<br />{order.months} month(s) · {order.chat_grant} chats</td>
          <td>{order.status}<br />Opened {date(order.created_at)}<br />Paid {date(order.paid_at)}{order.review_reason && <p>{order.review_reason}</p>}</td>
          <td>Current plan: {order.current_plan}<br />Starts {date(order.starts_at)}<br />Expires {date(order.expires_at)}</td>
          <td>{order.provider_order_id || "—"}<br />{order.provider_payment_id || "—"}</td>
        </tr>)}</tbody>
      </table></div> : <p>No purchase orders yet.</p>}
      <div className="admin-tabs">
        <button disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page}</span>
        <button disabled={loading || !results.has_more} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>
    </section>}
  </main>;
}
