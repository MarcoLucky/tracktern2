"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";
import { LocationMap, type MapPoint } from "@/components/shared/LocationMap";

type Slot = { id: string; label: string; radiusM: number; active: boolean; pin: null | { id: string; companyName: string; latitude: number; longitude: number; createdAt: string } };
type Data = { slots: Slot[] };
export function InstructorInternLocations({ classroomId, membershipId, internName, onClose }: { classroomId: string; membershipId: string; internName: string; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [resetTarget, setResetTarget] = useState<Slot | null>(null);
  const [resetting, setResetting] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try { const response = await apiRequest<Data>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/memberships/${encodeURIComponent(membershipId)}/locations`); setData(response.data); }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to load saved locations."); }
    finally { setLoading(false); }
  }, [classroomId, membershipId]);
  useEffect(() => { void load(); }, [load]);
  const points: MapPoint[] = data?.slots.filter((slot) => slot.pin).map((slot) => ({ latitude: slot.pin!.latitude, longitude: slot.pin!.longitude, label: slot.pin!.companyName, radiusM: slot.radiusM })) ?? [];
  async function reset() {
    if (!resetTarget) return;
    setResetting(true); setError("");
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/memberships/${encodeURIComponent(membershipId)}/locations/${encodeURIComponent(resetTarget.id)}`, { method: "DELETE" });
      setResetTarget(null); await load();
    } catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to reset this location."); }
    finally { setResetting(false); }
  }
  return <>
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/50 p-3 sm:grid sm:place-items-center" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="intern-location-title" className="mx-auto my-3 max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl sm:my-0">
        <div className="flex items-start justify-between gap-3"><div><h2 id="intern-location-title" className="ui-heading-2">{internName} · Locations</h2><p className="mt-1 text-sm text-slate-600">Saved pins and their attendance radius.</p></div><Button variant="ghost" type="button" onClick={onClose}>Close</Button></div>
        {error && <div className="mt-4"><Alert error>{error}</Alert></div>}
        {loading ? <p role="status" className="py-6 text-slate-600">Loading locations…</p> : data ? <div className="mt-4 space-y-4">
          {points.length > 0 && <LocationMap points={points} />}
          {data.slots.map((slot) => <Card key={slot.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-950">{slot.label}</h3><p className="mt-1 text-sm text-slate-600">Radius: {slot.radiusM.toLocaleString()} m · {slot.active ? "Active" : "Inactive"}</p>
              {slot.pin ? <><p className="mt-1 text-sm text-slate-800">{slot.pin.companyName}</p><p className="text-xs text-slate-500">{slot.pin.latitude.toFixed(6)}, {slot.pin.longitude.toFixed(6)}</p></> : <p className="mt-1 text-sm text-slate-500">No saved pin</p>}</div>
              {slot.pin && <Button type="button" variant="danger" onClick={() => setResetTarget(slot)}>Reset location</Button>}
            </div>
          </Card>)}
        </div> : null}
      </section>
    </div>
    <ConfirmDialog open={resetTarget !== null} title="Reset this location?" description={`This revokes the saved pin for ${internName}. Existing attendance evidence remains; the Intern can save a replacement.`} confirmLabel="Reset location" destructive loading={resetting} onConfirm={() => void reset()} onClose={() => { if (!resetting) setResetTarget(null); }} />
  </>;
}
