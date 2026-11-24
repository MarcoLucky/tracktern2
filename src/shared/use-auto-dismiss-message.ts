"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const AUTO_DISMISS_MESSAGE_DURATION_MS = 1_500;

export function useAutoDismissMessage(initialMessage = ""): [string, (message: string) => void] {
  const [message, setMessage] = useState(initialMessage);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showMessage = useCallback((nextMessage: string) => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setMessage(nextMessage);
    if (nextMessage) {
      timer.current = setTimeout(() => {
        timer.current = null;
        setMessage("");
      }, AUTO_DISMISS_MESSAGE_DURATION_MS);
    }
  }, []);

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  return [message, showMessage];
}
