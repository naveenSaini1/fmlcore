"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getMe, refreshSession } from "./api";
import { sessionStore } from "./session-store";

export function useSession() {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot, sessionStore.getServerSnapshot);
}

export function SessionProvider({ children }) {
  const { user } = useSession();
  useEffect(() => {
    if (!user?.id) return;
    const refresh = () => refreshSession().catch(() => {});
    window.addEventListener("focus", refresh);
    const left = Date.parse(user.membership_expires_at) - Date.now();
    const timeout = user.membership_plan !== "free" && left > 0
      ? setTimeout(refresh, Math.min(left + 25, 2_147_483_647)) : undefined;
    return () => {
      window.removeEventListener("focus", refresh);
      clearTimeout(timeout);
    };
  }, [user?.id, user?.membership_plan, user?.membership_expires_at]);
  useEffect(() => {
    const sync = () => { getMe().catch(() => {}); };
    const crossTab = (event) => {
      if (event.key !== "fmlcore-session-change") return;
      sessionStore.invalidate();
      sync();
    };
    sync();
    window.addEventListener("storage", crossTab);
    // Legacy callers can announce auth/profile changes; successful mutations
    // already updated the store, so these calls reuse the same snapshot.
    window.addEventListener("fmlcore:auth-change", sync);
    window.addEventListener("fmlcore:profile-change", sync);
    return () => {
      window.removeEventListener("storage", crossTab);
      window.removeEventListener("fmlcore:auth-change", sync);
      window.removeEventListener("fmlcore:profile-change", sync);
    };
  }, []);
  return children;
}
