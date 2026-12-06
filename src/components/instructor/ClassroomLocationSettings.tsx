"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, Input } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";

type Slot = { id: string; label: string; radiusM: number; active: boolean; lockedCount: number };
type Settings = { locationRequired: boolean; activeSlotCount: number; slots: Slot[] };
export function ClassroomLocationSettings({ classroomId, disabled = false }: { classroomId: string; disabled?: boolean }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { label: string; radiusM: string }>>({});
  const [newLabel, setNewLabel] = useState("");
  const [newRadius, setNewRadius] = useState("1000");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deactivateTarget, setDeactivateTarget] = useState<Slot | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await apiRequest<Settings>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-slots`);
      setSettings(response.data);
      setDrafts(Object.fromEntries(response.data.slots.map((slot) => [slot.id, { label: slot.label, radiusM: String(slot.radiusM) }])));
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to load location settings."); }
    finally { setLoading(false); }
  }, [classroomId]);
  useEffect(() => { void load(); }, [load]);

  async function updatePolicy(enabled: boolean) {
    if (!settings) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await apiRequest<Settings>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-policy`,
        { method: "PATCH", body: { enabled } },
      );
      setSettings(response.data);
      setMessage(`Location checks ${enabled ? "enabled" : "disabled"}.`);
    }
    catch (reason) { setError(reason instanceof ApiError && reason.code === "LOCATION_SLOTS_REQUIRED" ? "Add an active location before enabling checks." : reason instanceof ApiError ? reason.message : "Unable to update the location policy."); }
    finally { setSaving(false); }
  }
  async function addSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = await apiRequest<Settings>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-slots`,
        { method: "POST", body: { label: newLabel, radiusM: Number(newRadius) } },
      );
      setSettings(response.data);
      setNewLabel("");
      setNewRadius("1000");
      setMessage("Location added.");
    }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to add this location."); }
    finally { setSaving(false); }
  }
  async function saveSlot(slot: Slot) {
    const draft = drafts[slot.id]; if (!draft) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await apiRequest<Settings>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-slots/${encodeURIComponent(slot.id)}`,
        { method: "PATCH", body: { label: draft.label, radiusM: Number(draft.radiusM) } },
      );
      setSettings(response.data);
      setMessage("Location saved.");
    }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to save this location."); }
    finally { setSaving(false); }
  }
  async function deactivateSlot() {
    if (!deactivateTarget) return;
    setSaving(true); setError("");
    try {
      const response = await apiRequest<Settings>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-slots/${encodeURIComponent(deactivateTarget.id)}`,
        { method: "PATCH", body: { active: false } },
      );
      setSettings(response.data);
      setDeactivateTarget(null);
      setMessage("Location deactivated. Its records are retained.");
    } catch (reason) {
      setError(
        reason instanceof ApiError && reason.code === "POLICY_CHANGED"
          ? "Disable location checks or keep another active slot before deactivating this one."
          : reason instanceof ApiError ? reason.message : "Unable to deactivate this location.",
      );
    }
    finally { setSaving(false); }
  }

  const heading = (
    <header>
      <h2 className="ui-heading-2 text-slate-950">Locations</h2>
      <p className="mt-1 text-sm text-slate-600">When enabled, each time-in and time-out checks the Intern’s fresh browser location against their saved pins. Browser GPS can be spoofed and is not proof of physical presence.</p>
    </header>
  );
  if (loading) return <section className="space-y-4">{heading}<Card><p role="status" className="text-slate-600">Loading location settings…</p></Card></section>;
  return <section className="space-y-4">
    {heading}
    <Card>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
      <div><p className="font-semibold text-slate-900">Location checks</p><p className="mt-1 text-sm text-slate-600">{settings?.activeSlotCount ?? 0} active {settings?.activeSlotCount === 1 ? "slot" : "slots"}</p></div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={settings?.locationRequired ?? false}
          aria-label="Require classroom location for attendance"
          disabled={disabled || saving || (!settings?.locationRequired && (settings?.activeSlotCount ?? 0) === 0)}
          onClick={() => void updatePolicy(!settings?.locationRequired)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full border disabled:opacity-50 ${settings?.locationRequired ? "border-blue-700 bg-blue-700" : "border-slate-400 bg-slate-300"}`}
        >
          <span
            aria-hidden="true"
            className={`inline-block size-4 rounded-full bg-white shadow ${settings?.locationRequired ? "translate-x-5" : "translate-x-1"}`}
          />
        </button>
        <span className="text-sm font-medium">{settings?.locationRequired ? "Enabled" : "Disabled"}</span>
      </div>
    </div>
    {error && <div className="mt-3"><Alert error>{error}</Alert></div>}{message && <div className="mt-3"><Alert>{message}</Alert></div>}
    <ul className="mt-4 space-y-3">{settings?.slots.map((slot) => <li key={slot.id} className="grid gap-3 rounded-lg border border-slate-200 p-4 md:grid-cols-[1fr_10rem_auto] md:items-end">
      <Input
        label="Location name"
        maxLength={80}
        disabled={disabled || !slot.active}
        value={drafts[slot.id]?.label ?? slot.label}
        onChange={(event) => setDrafts((current) => ({
          ...current,
          [slot.id]: {
            ...current[slot.id],
            label: event.target.value,
            radiusM: current[slot.id]?.radiusM ?? String(slot.radiusM),
          },
        }))}
      />
      <Input
        label="Radius (meters)"
        type="number"
        min="1000"
        max="3000"
        step="1"
        disabled={disabled || !slot.active}
        value={drafts[slot.id]?.radiusM ?? String(slot.radiusM)}
        onChange={(event) => setDrafts((current) => ({
          ...current,
          [slot.id]: {
            ...current[slot.id],
            label: current[slot.id]?.label ?? slot.label,
            radiusM: event.target.value,
          },
        }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 text-xs text-slate-600">
          {slot.active ? `Active · ${slot.lockedCount} pin(s)` : "Inactive"}
        </span>
        {slot.active ? (
          <>
            <Button type="button" variant="secondary" disabled={disabled || saving} onClick={() => void saveSlot(slot)}>
              Save
            </Button>
            <Button type="button" variant="danger" disabled={disabled || saving} onClick={() => setDeactivateTarget(slot)}>
              Deactivate
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || saving || (settings?.activeSlotCount ?? 0) >= 2}
            loading={saving}
            onClick={async () => {
              setSaving(true);
              setError("");
              try {
                const response = await apiRequest<Settings>(
                  `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/location-slots/${encodeURIComponent(slot.id)}`,
                  { method: "PATCH", body: { active: true } },
                );
                setSettings(response.data);
                setMessage("Location activated.");
              } catch (reason) {
                setError(reason instanceof ApiError ? reason.message : "Unable to activate this location.");
              } finally {
                setSaving(false);
              }
            }}
          >
            Activate
          </Button>
        )}
      </div>
    </li>)}</ul>
    {(settings?.activeSlotCount ?? 0) < 2 && <form className="mt-5 grid gap-3 border-t border-slate-200 pt-5 md:grid-cols-[1fr_10rem_auto] md:items-end" onSubmit={(event) => void addSlot(event)}>
      <Input label="New location name" maxLength={80} required disabled={disabled || saving} value={newLabel} onChange={(event) => setNewLabel(event.target.value)} />
      <Input label="Radius (meters)" type="number" min="1000" max="3000" step="1" required disabled={disabled || saving} value={newRadius} onChange={(event) => setNewRadius(event.target.value)} />
      <Button type="submit" disabled={disabled || saving || !newLabel.trim()} loading={saving}>Add Location</Button>
    </form>}
    <p className="mt-3 text-xs text-slate-500">OpenFreeMap displays saved pins and radii. Intern location permission is requested only when they confirm a required DTR action.</p>
    <ConfirmDialog
      open={deactivateTarget !== null}
      title="Deactivate location?"
      description="Interns will no longer be able to use this slot. Saved pins and attendance evidence are retained."
      confirmLabel="Deactivate"
      destructive
      loading={saving}
      onConfirm={() => void deactivateSlot()}
      onClose={() => {
        if (!saving) setDeactivateTarget(null);
      }}
    />
    </Card>
  </section>;
}
