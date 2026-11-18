"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export function NavigationGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const checking = useRef(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    function checkDestination(event: MouseEvent) {
      if (
        event.defaultPrevented
        || event.button !== 0
        || event.metaKey
        || event.ctrlKey
        || event.shiftKey
        || event.altKey
        || !(event.target instanceof Element)
      ) {
        return;
      }

      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;

      const destination = new URL(anchor.href);
      if (
        destination.origin !== window.location.origin
        || destination.pathname.startsWith("/api/")
      ) {
        return;
      }

      const current = new URL(window.location.href);
      if (destination.pathname === current.pathname && destination.search === current.search) return;

      event.preventDefault();
      setMessage(null);
      if (checking.current) return;
      checking.current = true;

      void (async () => {
        try {
          const response = await fetch(destination.href, {
            method: "HEAD",
            credentials: "same-origin",
            cache: "no-store",
          });
          if (!response.ok) {
            setMessage("That page isn't available yet. You're still on this page.");
            return;
          }
          router.push(`${destination.pathname}${destination.search}${destination.hash}`);
        } catch (error) {
          console.error(JSON.stringify({
            event: "navigation_check_failed",
            errorType: error instanceof Error ? error.name : "unknown",
          }));
          setMessage("We couldn't check that page. You're still on this page. Please try again.");
        } finally {
          checking.current = false;
        }
      })();
    }

    document.addEventListener("click", checkDestination, true);
    return () => document.removeEventListener("click", checkDestination, true);
  }, [router, pathname]);

  if (!message) return null;

  return (
    <div
      className="fixed left-4 right-4 top-4 z-[100] mx-auto flex max-w-xl items-start justify-between gap-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-lg"
      role="alert"
    >
      <p>{message}</p>
      <button
        aria-label="Dismiss page navigation message"
        className="shrink-0 font-semibold underline underline-offset-2"
        onClick={() => setMessage(null)}
        type="button"
      >
        Dismiss
      </button>
    </div>
  );
}
