"use client";

import { useState } from "react";
import { CommentForm } from "../../components/Comments";
import { CommentAttachment } from "../../components/CommentMedia";

export default function CommentPlayground() {
  const [comments, setComments] = useState([]);
  return <main className="mx-auto max-w-2xl px-4 py-10">
    <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-ink/60">Comment reactions · Local preview</p>
    <h1 className="font-display text-3xl font-extrabold">Some feelings need a sticker.</h1>
    <p className="mt-3 text-sm text-ink/70">Try the picker below. These preview comments stay on this page and disappear when you refresh.</p>
    <article className="mt-7 border-2 border-ink bg-white p-4 shadow-[5px_5px_0_var(--color-ink)] sm:p-6">
      <div className="flex items-center gap-2 text-xs font-bold"><span className="rounded-full bg-lime px-2 py-1 text-on-brand">DEMO STORY</span><span className="text-ink/60">College chaos</span></div>
      <p className="my-5 text-xl font-semibold">Spent two hours preparing for a meeting. Joined with my mic on and said “let’s get this over with.”</p>
      <div className="border-t border-ink/20 pt-4"><h2 className="mb-3 font-display font-bold">The comments get it.</h2>
        <CommentForm pending={false} onSubmit={async (body, anonymous, media) => {
          setComments(items => [...items, { id: Date.now(), body, anonymous, media }]);
          return true;
        }} />
        <div aria-live="polite">{comments.map(comment => <div key={comment.id} className="mt-4 border-t border-ink/15 pt-3">
          <p className="text-xs font-extrabold">{comment.anonymous ? "Anonymous" : "You"} <span className="font-normal text-ink/50">· just now · preview</span></p>
          {comment.body && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{comment.body}</p>}
          {comment.media && <CommentAttachment media={comment.media} />}
        </div>)}</div>
      </div>
    </article>
  </main>;
}
