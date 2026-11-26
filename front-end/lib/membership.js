export const planNames = { free: "Free", classic: "Classic", medium: "Medium", high: "High" };
const wordLimits = { free: 1000, classic: 1500, medium: 2000, high: 3000 };

export function currentPlan(user) {
  return user?.membership_expires_at && Date.parse(user.membership_expires_at) > Date.now()
    ? user.membership_plan || "free" : "free";
}

export function wordLimit(user) {
  return wordLimits[currentPlan(user)] ?? wordLimits.free;
}

export function wordCount(value) {
  return value.match(/[^\p{White_Space}\u001c-\u001f]+/gu)?.length ?? 0;
}

export function limitStoryInput(previous, next, limit) {
  const count = wordCount(next);
  if (count <= limit) return next;
  // Existing stories can exceed a downgraded plan. Let users shorten them.
  const previousCount = wordCount(previous);
  if (count < previousCount || (count === previousCount && next.length < previous.length)) return next;
  return previous;
}

export function avatarPlan(plan) {
  if (!plan || plan === "free" || !planNames[plan]) return {};
  return { "data-membership-avatar": plan, title: `${planNames[plan]} membership` };
}
