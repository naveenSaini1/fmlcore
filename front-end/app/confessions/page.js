"use client";

import { useRouter } from "next/navigation";
import { useErrorToast } from "../components/ErrorToast";
import { useEffect, useMemo, useRef, useState } from "react";
import { createConfession, getConfessions, getRandomConfession, viewConfession } from "../../lib/api";
import { CATEGORIES, MOODS, moodByKey } from "../../lib/taxonomy";
import StoryWordLimit from "../components/StoryWordLimit";
import { limitStoryInput, wordCount, wordLimit } from "../../lib/membership";
import { useSession } from "../../lib/session";
import PostCard from "../components/PostCard";
import "./sky.css";
import "./interaction.css";

const COLORS = ["pink", "purple", "lime", "coral", "blue", "yellow", "orange", "mint", "lavender"];
const EMPTY_SKY = ["pink", "blue", "lavender", "mint", "yellow", "coral", "purple", "orange"];

function Balloon({ post, index, onPick, selected, onPop, onGone }) {
  const [popped, setPopped] = useState(false);
  const [gone, setGone] = useState(false);
  const mood = moodByKey(post.mood);
  const position = (post._skySlot ?? index) % 8;
  const x = [3, 26, 51, 76, 14, 38, 63, 83][position];
  const target = [95, 300, 175, 390, 455, 220, 345, 125][position];
  const drift = [-16, 13, -11, 18, 12, -17, 15, -12][position];
  const size = .82;
  const style = { "--x": `${x}%`, "--delay": `${position * 2.6}s`, "--duration": `${Math.max(.85, target / 40.05)}s`, "--target-y": `${target}px`, "--drift": `${drift}px`, "--size": `${size}`, "--balloon-width": `${90 * size}px`, "--balloon-height": `${208 * size}px` };
  if (gone) return null;
  return <button type="button" aria-label={post.body ? `Pop confession: ${post.body.slice(0, 60)}` : "Release the first confession"} onClick={async () => { if (!post.id) return onPick?.(post); if (popped) return; setPopped(true); try { const viewed = await viewConfession(post.id); onPop?.(viewed); onPick?.(viewed); setTimeout(() => { setGone(true); onGone?.(post.id); }, 760); } catch { setPopped(false); } }} className={`sky-balloon ${selected ? "is-selected" : ""} ${popped ? "is-popping" : ""}`} style={style}>
    <span className="balloon-rig"><span className={`balloon-body balloon-${post.balloon_color || "pink"}`}><i /></span><span className="balloon-knot" /><span className="balloon-string" /><span className="balloon-tag"><b>{mood.emoji} {mood.label}</b><small>{post.view_count || 0} views</small></span></span>
  </button>;
}

export default function ConfessionSkyPage() {
  const router = useRouter();
  const { user, ready: sessionReady } = useSession();
  const [posts, setPosts] = useState([]), [cursor, setCursor] = useState(null), [selected, setSelected] = useState(null), [open, setOpen] = useState(false), [error, setError] = useState(""), [popMessage, setPopMessage] = useState("");
  useErrorToast(error);
  const [form, setForm] = useState({ body: "", category: "Confessions", mood: "soft", isAnonymous: true, visibility: "public", balloonColor: "pink" });
  const [sending, setSending] = useState(false);
  const loadingCursor = useRef(null);
  const listGeneration = useRef(0);
  const loadedAccount = useRef(null);
  const visible = useMemo(() => posts.slice(0, 8), [posts]);
  const nextSlot = useRef(0);
  useEffect(() => {
    if (!sessionReady) return;
    const generation = ++listGeneration.current;
    loadedAccount.current = null;
    loadingCursor.current = null;
    nextSlot.current = 0;
    setPosts([]);
    setCursor(null);
    setSelected(null);
    setError("");
    getConfessions().then((data) => {
      if (generation !== listGeneration.current) return;
      loadedAccount.current = user?.id || "guest";
      setPosts(data.posts.map((post) => ({ ...post, _skySlot: nextSlot.current++ % 8 })));
      setCursor(data.next_cursor);
    }).catch((err) => { if (generation === listGeneration.current) setError(err.message); });
    return () => { listGeneration.current += 1; };
  }, [sessionReady, user?.id]);

  useEffect(() => {
    if (!sessionReady || loadedAccount.current !== (user?.id || "guest") || posts.length >= 8 || !cursor || loadingCursor.current) return;
    const request = { generation: listGeneration.current, cursor };
    loadingCursor.current = request;
    getConfessions(cursor).then((data) => {
      if (request.generation !== listGeneration.current) return;
      // Release before updating state so an empty page can advance to the next
      // cursor without getting stuck behind the previous request's flag.
      if (loadingCursor.current === request) loadingCursor.current = null;
      const additions = data.posts.map((post) => ({ ...post, _skySlot: nextSlot.current++ % 8 }));
      setPosts((current) => {
        const existing = new Set(current.map((post) => post.id));
        return [...current, ...additions.filter((post) => !existing.has(post.id))];
      });
      setCursor(data.next_cursor === request.cursor ? null : data.next_cursor);
    }).catch((err) => { if (request.generation === listGeneration.current) setError(err.message); })
      .finally(() => { if (loadingCursor.current === request) loadingCursor.current = null; });
  }, [sessionReady, user?.id, posts.length, cursor]);

  async function random() { const post = await getRandomConfession(); if (post) setSelected(post); }
  function updateViewed(post) { setPosts((items) => items.map((item) => item.id === post.id ? { ...post, _skySlot: item._skySlot } : item)); setPopMessage(`You popped it · ${post.view_count} views`); window.setTimeout(() => setPopMessage(""), 2600); }
  function removePopped(id) { setPosts((items) => items.filter((item) => item.id !== id)); }
  function openComposer() {
    if (user) setOpen(true);
    else router.push("/login");
  }

  async function submit(e) { e.preventDefault(); if (!user) return router.push("/login"); if (wordCount(form.body) > wordLimit(user)) return; setSending(true); setError(""); try { const post = await createConfession(form); if (post.visibility === "public") { const fallbackSlot = nextSlot.current++ % 8; setPosts((current) => { const [first, ...rest] = current; return [{ ...post, _skySlot: first?._skySlot ?? fallbackSlot }, ...rest, ...(first ? [first] : [])]; }); } setSelected(post); setOpen(false); setForm((f) => ({ ...f, body: "" })); } catch (err) { if (err.status === 401) router.push("/login"); else setError(err.message); } finally { setSending(false); } }
  return <>
    <main className="confession-sky">
      <header className="confession-page-header relative mx-auto mb-0 flex max-w-6xl flex-wrap items-center justify-between gap-4 border-4 border-ink bg-coral px-5 py-5 text-on-brand shadow-[7px_7px_0_var(--color-shadow)]">
        <div>
          <p className="font-note text-3xl leading-none">Some things are easier to tell strangers.</p>
          <h1 className="mt-2 font-display text-4xl font-extrabold leading-none sm:text-5xl">The Confession Sky</h1>
        </div>
        <button onClick={openComposer} className="release">+ Release a balloon</button>
      </header>
      <section className="sky-layout"><div className="sky-canvas" aria-label="Floating public confessions">{visible.map((p, i) => <Balloon key={p.id} post={p} index={p._skySlot ?? i} selected={selected?.id === p.id} onPick={setSelected} onPop={updateViewed} onGone={removePopped} />)}{!visible.length && !error ? <><div className="empty-balloons" aria-hidden>{EMPTY_SKY.map((color, i) => <Balloon key={color} index={i} post={{ balloon_color: color, category: "NEW", _skySlot: i }} onPick={openComposer} />)}</div></> : null}<button onClick={random} className="sky-random">Find me something random</button></div><aside className="sky-detail">{selected ? <><button onClick={() => setSelected(null)} className="detail-close">× close</button><PostCard post={selected} viewerId={user?.id} /></> : <div className="sky-intro"><span>☁</span><h2>Pick a balloon</h2><p>Every tag holds a thought someone needed to release.</p></div>}</aside></section>{open ? <div className="composer-backdrop"><form onSubmit={submit} className="sky-composer"><button type="button" onClick={() => setOpen(false)} className="detail-close">× close</button><h2>LET IT OUT.</h2><p>What&apos;s been living inside your head?</p><textarea required value={form.body} onChange={(e) => setForm({ ...form, body: limitStoryInput(form.body, e.target.value, wordLimit(user)) })} placeholder="write it down…" /><StoryWordLimit body={form.body} user={user} /><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select><select value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })}>{MOODS.map((x) => <option key={x.key} value={x.key}>{x.emoji} {x.label}</option>)}</select><div className="color-picks">{COLORS.map((c) => <button type="button" key={c} onClick={() => setForm({ ...form, balloonColor: c })} className={`pick balloon-${c} ${form.balloonColor === c ? "chosen" : ""}`} aria-label={c} />)}</div><label><input type="checkbox" checked={form.isAnonymous} onChange={(e) => setForm({ ...form, isAnonymous: e.target.checked })} /> Stay anonymous</label><label><input type="checkbox" checked={form.visibility === "private"} onChange={(e) => setForm({ ...form, visibility: e.target.checked ? "private" : "public" })} /> Keep private (only you can see it)</label><button disabled={sending || wordCount(form.body) > wordLimit(user)} className="release">{sending ? "Releasing…" : "RELEASE MY CONFESSION"}</button></form></div> : null}
    </main>
  </>;
}
