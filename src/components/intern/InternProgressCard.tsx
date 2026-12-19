"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";

type ProgressSummary = {
  classroom: { id: string; name: string } | null;
  targetMinutes: number;
  progressPercent: number;
  targetHours: string;
  renderedHours: string;
  remainingHours: string;
};

export function InternProgressCard() {
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await apiRequest<ProgressSummary>("/api/v1/intern/progress");
      setSummary(response.data);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Unable to load your hours. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("ternskool:attendance-changed", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("ternskool:attendance-changed", refresh);
    };
  }, [load]);

  return <section aria-labelledby="dashboard-hours-heading" className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
    <h2 id="dashboard-hours-heading" className="text-lg font-semibold text-slate-950">OJT progress</h2>
    {loading && <p role="status" className="mt-3 text-sm text-slate-600">Loading hours…</p>}
    {error && <Alert error><p>{error}</p><Button className="mt-3" type="button" onClick={() => void load()}>Try again</Button></Alert>}
    {!loading && !error && summary && <>
      <p className="mt-1 text-sm text-slate-600">{summary.classroom?.name ?? "No active classroom"}</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-slate-600">Target hours</dt><dd className="text-2xl font-bold tabular-nums text-slate-950">{summary.targetHours}</dd></div>
        <div><dt className="text-sm text-slate-600">Rendered hours</dt><dd className="text-2xl font-bold tabular-nums text-slate-950">{summary.renderedHours}</dd></div>
        <div><dt className="text-sm text-slate-600">Remaining hours</dt><dd className="text-2xl font-bold tabular-nums text-slate-950">{summary.remainingHours}</dd></div>
      </dl>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-label="Training progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={summary.progressPercent}>
        <div className="h-full bg-blue-700" style={{ width: `${summary.progressPercent}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-600">
        {summary.classroom && summary.targetMinutes > 0 ? `${summary.progressPercent}% complete. ` : ""}
        {summary.classroom ? "Open attendance is excluded from rendered hours." : "Join a classroom to start tracking hours. Archived records remain in My Class."}
      </p>
    </>}
  </section>;
}
