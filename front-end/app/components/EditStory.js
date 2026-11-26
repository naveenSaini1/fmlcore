"use client";

import { showErrorToast } from "./ErrorToast";
import { useState } from "react";
import { editPost } from "../../lib/api";

import StoryWordLimit from "./StoryWordLimit";
import { useSession } from "../../lib/session";
import { limitStoryInput, wordCount, wordLimit } from "../../lib/membership";

export default function EditStory({ post, onSave, onCancel }) {
  const { user } = useSession();
  const [body, setBody] = useState(post.body ?? "");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (saving || !body.trim() || wordCount(body) > wordLimit(user)) return;
    setSaving(true);
    try {
      onSave(await editPost(post.id, body.trim()));
    } catch (err) {
      showErrorToast(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} className="post-body mt-3 space-y-2">
    <label className="block text-sm font-bold">
      {post.surface === "confession" ? "Edit confession" : "Edit post"}
      <textarea autoFocus required rows={5} value={body} disabled={saving} onChange={event => setBody(limitStoryInput(body, event.target.value, wordLimit(user)))} className="mt-1 block w-full border-2 border-ink bg-white p-2" />
    </label>
    <StoryWordLimit body={body} user={user} />
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={saving || !body.trim() || body.trim() === post.body || wordCount(body) > wordLimit(user)} className="border-2 border-ink bg-lime px-3 py-2 text-sm font-bold disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button>
      <button type="button" onClick={onCancel} disabled={saving} className="border-2 border-ink bg-white px-3 py-2 text-sm font-bold">Cancel</button>
    </div>
  </form>;
}
