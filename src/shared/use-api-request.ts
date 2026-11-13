"use client";

import { useRef, useState } from "react";
import { ApiError } from "./api-client";

export function useApiRequest<T>() {
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function run(request: () => Promise<T>): Promise<T | undefined> {
    if (pendingRef.current) return undefined;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      return await request();
    } catch (caught) {
      if (!(caught instanceof ApiError)) throw caught;
      setError(caught);
      return undefined;
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }
  return { run, pending, error };
}
