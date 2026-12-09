"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Card, EmptyState, Input, Select } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { ApiError, apiRequest } from "@/shared/api-client";

type Permission = "VIEW_ONLY" | "EDIT";
type CoInstructor = {
  id: string; instructorUserId: string; firstName: string; lastName: string;
  email: string; permission: Permission; createdAt: string; updatedAt: string;
  status: "PENDING" | "ACCEPTED";
};

export function ClassroomInstructors({
  classroomId,
  ownerName,
  ownerEmail,
  allowOwnershipTransfer,
  onOwnershipTransferred,
}: {
  classroomId: string;
  ownerName: string;
  ownerEmail: string;
  allowOwnershipTransfer: boolean;
  onOwnershipTransferred: (newOwnerName: string) => Promise<void> | void;
}) {
  const [instructors, setInstructors] = useState<CoInstructor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<CoInstructor | null>(null);
  const [transferTarget, setTransferTarget] = useState<CoInstructor | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await apiRequest<CoInstructor[]>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/instructors`);
      setInstructors(response.data);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to load classroom Instructors.");
    } finally { setLoading(false); }
  }, [classroomId]);
  useEffect(() => { void load(); }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage(""); setSaving(true);
    const form = new FormData(event.currentTarget);
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/instructors`, {
        method: "POST", body: { email: String(form.get("email") ?? "").trim(), permission: form.get("permission") },
      });
      setDialogOpen(false); setMessage("Invitation sent. The Instructor will gain access after accepting it."); await load();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to add this Instructor.");
    } finally { setSaving(false); }
  }

  async function update(instructor: CoInstructor, permission: Permission) {
    setError(""); setMessage(""); setSaving(true);
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/instructors/${encodeURIComponent(instructor.id)}`, { method: "PATCH", body: { permission } });
      setMessage(`Permission updated for ${instructor.firstName} ${instructor.lastName}.`); await load();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to update this permission.");
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!removeTarget) return;
    setError(""); setMessage(""); setSaving(true);
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/instructors/${encodeURIComponent(removeTarget.id)}`, { method: "DELETE" });
      setMessage(`${removeTarget.firstName} ${removeTarget.lastName} was removed and no longer has classroom access.`); setRemoveTarget(null); await load();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to remove this Instructor.");
    } finally { setSaving(false); }
  }

  async function transferOwnership() {
    if (!transferTarget) return;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await apiRequest(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/instructors/${encodeURIComponent(transferTarget.id)}/transfer-ownership`,
        { method: "POST", body: {} },
      );
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to transfer classroom ownership.");
      setTransferTarget(null);
      setSaving(false);
      return;
    }
    const newOwnerName = `${transferTarget.firstName} ${transferTarget.lastName}`;
    setTransferTarget(null);
    setSaving(false);
    await onOwnershipTransferred(newOwnerName);
  }

  return <section className="space-y-4" aria-labelledby="classroom-instructors-heading">
    <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
      <div>
        <h2 id="classroom-instructors-heading" className="ui-heading-2 text-slate-950">Classroom Instructors</h2>
        <p className="mt-1 text-sm text-slate-600">Add registered Instructors, choose their access, or transfer ownership to an accepted Co-Instructor.</p>
      </div>
      <Button type="button" className="w-full sm:w-auto" onClick={() => { setError(""); setDialogOpen(true); }}>Add Instructor</Button>
    </header>
    {error && <Alert error>{error}<div className="mt-2"><Button type="button" variant="secondary" onClick={() => void load()}>Try again</Button></div></Alert>}
    {message && <Alert>{message}</Alert>}
    <ul className="space-y-3">
      <li><Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="font-semibold text-slate-950">{ownerName} <span className="ml-2 rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-800">Classroom Owner</span></p><p className="text-sm text-slate-600">{ownerEmail}</p></div>
      </Card></li>
      {loading ? <li role="status" className="py-4 text-sm text-slate-600">Loading Instructors…</li> : instructors.length === 0 ? <li><EmptyState title="No Co-Instructors" description="Only the classroom owner can currently access this classroom." /></li> : instructors.map((instructor) => <li key={instructor.id}><Card className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(14rem,1fr)_auto] lg:items-center">
        <div className="min-w-0"><p className="break-words font-semibold text-slate-950">{instructor.firstName} {instructor.lastName} <span className={`ml-2 inline-block rounded-full px-2 py-1 text-xs ${instructor.status === "PENDING" ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-800"}`}>{instructor.status === "PENDING" ? "Invitation pending" : "Accepted"}</span></p><p className="mt-1 break-words text-sm text-slate-600 [overflow-wrap:anywhere]">{instructor.email}</p></div>
        <p className="text-xs leading-5 text-slate-600">{instructor.permission === "VIEW_ONLY" ? "Can view classroom records and authorized documents." : "Can review and approve or request revisions for attendance corrections, reports, and submissions."}</p>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <label className="sr-only" htmlFor={`permission-${instructor.id}`}>Permission for {instructor.firstName} {instructor.lastName}</label>
          <select id={`permission-${instructor.id}`} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={instructor.permission} disabled={saving} onChange={(event) => void update(instructor, event.target.value as Permission)}>
            <option value="VIEW_ONLY">View Only</option><option value="EDIT">Edit</option>
          </select>
          {allowOwnershipTransfer && instructor.status === "ACCEPTED" && (
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setTransferTarget(instructor)}>Transfer ownership</Button>
          )}
          <Button type="button" variant="danger" disabled={saving} onClick={() => setRemoveTarget(instructor)}>Remove</Button>
        </div>
      </Card></li>)}
    </ul>
    <Dialog open={dialogOpen} title="Add Instructor" description="The account must already be registered as an Instructor." onClose={() => { if (!saving) setDialogOpen(false); }} actions={<><Button type="button" variant="secondary" disabled={saving} onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" form="add-classroom-instructor" loading={saving}>Add Instructor</Button></>}>
      <form id="add-classroom-instructor" className="space-y-4" onSubmit={add}>
        <Input label="Instructor Email" name="email" type="email" maxLength={254} autoComplete="email" required />
        <Select label="Permission" name="permission" defaultValue="VIEW_ONLY"><option value="VIEW_ONLY">View Only</option><option value="EDIT">Edit</option></Select>
        <p className="text-sm text-slate-600">View Only can read classroom records. Edit can review attendance corrections, accomplishment reports, and requirement submissions. Classroom settings remain owner-only.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </form>
    </Dialog>
    <ConfirmDialog open={Boolean(removeTarget)} title="Remove Co-Instructor?" description={`${removeTarget?.firstName ?? "This Instructor"} will immediately lose access to this classroom.`} confirmLabel="Remove Instructor" destructive loading={saving} onClose={() => { if (!saving) setRemoveTarget(null); }} onConfirm={() => void remove()} />
    <ConfirmDialog
      open={Boolean(transferTarget)}
      title="Transfer classroom ownership?"
      description={`Transfer ownership to ${transferTarget ? `${transferTarget.firstName} ${transferTarget.lastName}` : "this Instructor"}? They will become the Classroom Owner, and you will remain as an EDIT Co-Instructor.`}
      confirmLabel="Transfer ownership"
      destructive
      loading={saving}
      onClose={() => { if (!saving) setTransferTarget(null); }}
      onConfirm={() => void transferOwnership()}
    />
  </section>;
}
