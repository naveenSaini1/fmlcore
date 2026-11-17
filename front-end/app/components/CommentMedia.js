"use client";

import { useEffect, useId, useState } from "react";
import { useReducedMotion } from "motion/react";
import { getCommentMedia } from "../../lib/api";

export function CommentAttachment({ media, compact = false }) {
  const reducedMotion = useReducedMotion();
  const [playing, setPlaying] = useState(true);
  const animated = media.kind === "gif";
  if (media.kind === "emoji") return <span role="img" aria-label={media.label} className={`comment-emoji ${compact ? "is-compact" : ""}`}>{media.emoji}</span>;
  return <div className={`comment-attachment ${compact ? "is-compact" : ""}`}>
    <img src={animated && playing && !reducedMotion ? media.url : media.poster_url} alt={media.label} width="320" height="240" loading="lazy" />
    {animated && <button type="button" className="comment-gif-toggle" disabled={!!reducedMotion} onClick={() => setPlaying(value => !value)} aria-label={`${playing ? "Pause" : "Play"} ${media.label} GIF`}>
      {reducedMotion ? "GIF · still" : playing ? "Ⅱ Pause" : "▶ GIF"}
    </button>}
  </div>;
}

export default function CommentMediaPicker({ onSelect, onClose }) {
  const reducedMotion = useReducedMotion();
  const [tab, setTab] = useState("sticker");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const id = useId();
  useEffect(() => {
    let active = true;
    setError("");
    getCommentMedia().then(data => { if (active) setItems(data); }).catch(() => {
      if (active) setError("Couldn't load reactions. Try again.");
    });
    return () => { active = false; };
  }, [attempt]);
  const filtered = items?.filter(item => item.kind === tab && `${item.label} ${item.tags}`.toLowerCase().includes(query.toLowerCase().trim()));

  return <section className="comment-media-picker" aria-label="Choose a sticker or GIF" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <div className="comment-picker-heading"><div><span className="comment-picker-eyebrow">A LITTLE LESS TYPING</span><h3>Say it with a reaction.</h3></div><button type="button" onClick={onClose} aria-label="Close reaction picker" className="comment-picker-close">×</button></div>
    <div className="comment-picker-tabs" aria-label="Reaction type">
      <button type="button" aria-pressed={tab === "sticker"} onClick={() => setTab("sticker")}>☺ Stickers</button>
      <button type="button" aria-pressed={tab === "gif"} onClick={() => setTab("gif")}>▶ GIFs</button>
      <button type="button" aria-pressed={tab === "emoji"} onClick={() => setTab("emoji")}>😂 Emoji</button>
    </div>
    <label className="sr-only" htmlFor={id}>Search reactions</label>
    <input id={id} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={tab === "sticker" ? "Find your mood…" : tab === "gif" ? "Search GIFs…" : "Search emoji…"} className="comment-picker-search" />
    <div className="comment-picker-pack"><span>FML ORIGINALS</span><span>{tab === "sticker" ? "Made for life's little disasters" : tab === "gif" ? "Small loops. Big feelings." : "The classics, plus FML energy."}</span></div>
    {error ? <p role="alert" className="comment-picker-status">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p> : !items ? <p role="status" className="comment-picker-status">Loading reactions…</p> : filtered.length === 0 ? <p role="status" className="comment-picker-status">No reactions found. Try “same”, “sad”, “hugs”, or “laugh”.</p> : <div className="comment-picker-grid">
      {filtered.map(item => <button key={item.id} type="button" onClick={() => onSelect(item)} aria-label={`Add ${item.label} ${item.kind}`} className="comment-picker-item">
        {item.kind === "emoji" ? <span aria-hidden="true" className="comment-picker-emoji">{item.emoji}</span> : <img src={item.kind === "gif" && !reducedMotion ? item.url : item.poster_url} alt="" width="320" height="240" loading="lazy" />}
        <span>{item.label}{item.kind === "gif" && <small>GIF</small>}</span>
      </button>)}
    </div>}
    <p className="comment-picker-footnote">One reaction. A whole feeling.</p>
  </section>;
}
