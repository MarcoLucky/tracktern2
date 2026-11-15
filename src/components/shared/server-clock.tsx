"use client";

import { useEffect, useState } from "react";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "short",
  day: "2-digit",
});
const timeFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

export function ServerClock({ serverTimestamp }: { serverTimestamp: number }) {
  const [timestamp, setTimestamp] = useState(serverTimestamp);

  useEffect(() => {
    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      setTimestamp(serverTimestamp + performance.now() - startedAt);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [serverTimestamp]);

  const date = new Date(timestamp);
  const isoTimestamp = date.toISOString();

  return (
    <div role="group" aria-label="Synchronized Manila server clock">
      <p className="font-mono text-[9px] uppercase tracking-wide text-slate-500">Synchronized server clock</p>
      <time data-testid="server-clock-time" dateTime={isoTimestamp} className="mt-1 block font-mono text-2xl font-semibold leading-tight text-slate-950 sm:text-3xl">
        {timeFormatter.format(date)}
      </time>
      <time dateTime={isoTimestamp} className="mt-1 block font-mono text-[10px] text-slate-600">
        {dateFormatter.format(date)} · UTC+8 Manila
      </time>
    </div>
  );
}
