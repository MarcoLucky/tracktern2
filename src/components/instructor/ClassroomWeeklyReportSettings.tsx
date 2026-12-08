"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, Select } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ClassroomWeeklyReportSettings({
  classroomId,
  disabled = false,
}: {
  classroomId: string;
  disabled?: boolean;
}) {
  const [dueDay, setDueDay] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const response = await apiRequest<{ dueDay: number }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/weekly-report-settings`,
      );
      setDueDay(response.data.dueDay);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to load the weekly report deadline.");
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (dueDay === null) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await apiRequest<{ dueDay: number }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/weekly-report-settings`,
        { method: "PUT", body: { dueDay } },
      );
      setDueDay(response.data.dueDay);
      setMessage("Weekly report deadline saved.");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to save the weekly report deadline.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3">
      <header>
        <h2 className="ui-heading-2 text-slate-950">Weekly report deadline</h2>
        <p className="mt-1 text-sm text-slate-600">Choose the recurring weekday for weekly PDF submissions. Deadlines are 11:59 PM Asia/Manila.</p>
      </header>
      <Card className="space-y-4">
        {message && <Alert>{message}</Alert>}
        {error && <Alert error>{error}</Alert>}
        {loading ? (
          <p role="status" className="text-slate-600">Loading weekly report settings…</p>
        ) : dueDay === null ? (
          <Button type="button" variant="secondary" onClick={() => void load()}>Try again</Button>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Select
              label="Submission weekday"
              value={String(dueDay)}
              disabled={disabled || saving}
              onChange={(event) => setDueDay(Number(event.target.value))}
            >
              {DAY_NAMES.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
            </Select>
            <Button type="button" loading={saving} disabled={disabled} onClick={() => void save()}>
              Save deadline
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
