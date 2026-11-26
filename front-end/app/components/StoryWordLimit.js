"use client";

import { currentPlan, wordCount, wordLimit } from "../../lib/membership";

export default function StoryWordLimit({ body, user }) {
  const count = wordCount(body);
  const limit = wordLimit(user);
  const over = count > limit;
  const plan = currentPlan(user);
  return (
    <div className="mt-2 grid gap-2 text-sm font-semibold">
      <span className="text-right">{count.toLocaleString()} / {limit.toLocaleString()} words</span>
      {count >= limit && <div role="status" className="flex flex-wrap items-center gap-2 border-2 border-ink bg-paper p-3 text-ink">
        <span className="min-w-0 flex-1 basis-48">
          {over ? `Shorten your story to ${limit.toLocaleString()} words to publish it on your current plan.`
            : `You’ve reached your ${limit.toLocaleString()}-word limit. Edit or remove words to keep writing.`}
        </span>
        {plan !== "high" && <a href="/plans" target="_blank" rel="noopener"
          className="inline-flex min-h-11 items-center border-2 border-ink bg-lime px-3 font-extrabold">
          View plans <span className="sr-only">(opens in a new tab)</span>
        </a>}
      </div>}
    </div>
  );
}
