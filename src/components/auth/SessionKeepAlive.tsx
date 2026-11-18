"use client";

import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import type { IdentityDto } from "@/shared/api";

const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export function SessionKeepAlive() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let lastRefreshAt = Date.now();
    let pending = false;

    async function refresh() {
      if (pending) return;
      pending = true;
      lastRefreshAt = Date.now();
      try {
        await apiRequest<IdentityDto>("/api/v1/auth/refresh", { method: "POST", body: {} });
        setMessage(null);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          window.location.replace("/login?error=session_expired");
          return;
        }
        setMessage("We couldn't refresh your session. Check your connection; you may need to sign in again.");
      } finally {
        pending = false;
      }
    }

    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    function onVisibilityChange() {
      if (document.visibilityState === "visible" && Date.now() - lastRefreshAt >= REFRESH_INTERVAL_MS) {
        void refresh();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return message ? <p className="text-sm text-red-800" role="alert">{message}</p> : null;
}
