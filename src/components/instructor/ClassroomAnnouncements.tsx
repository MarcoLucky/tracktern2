"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, EmptyState, Input, Pagination, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { AnnouncementCard, type AnnouncementDto } from "@/components/shared/announcements";
import { FileUpload } from "@/components/shared/FileUpload";
import type { FileMetadataDto } from "@/shared/files";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type AnnouncementList = { classroomId: string; announcements: AnnouncementDto[] };
type FormValues = { title: string; body: string };
const PAGE_SIZE = 10;

function emptyForm(): FormValues {
  return { title: "", body: "" };
}

export function ClassroomAnnouncements({ classroomId, classroomStatus, readOnly = false }: {
  classroomId: string;
  classroomStatus: "ACTIVE" | "ARCHIVED";
  readOnly?: boolean;
}) {
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useAutoDismissMessage();
  const [reloadKey, setReloadKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementDto | null>(null);
  const [form, setForm] = useState<FormValues>(emptyForm());
  const [files, setFiles] = useState<FileMetadataDto[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<AnnouncementDto | null>(null);
  const [archiving, setArchiving] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<AnnouncementList>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/announcements?page=${page}&pageSize=${PAGE_SIZE}`,
      );
      setAnnouncements(response.data.announcements);
      setPageCount(response.meta?.pagination?.totalPages ?? 0);
      const effectivePage = response.meta?.pagination?.page;
      if (effectivePage && effectivePage !== page) setPage(effectivePage);
    } catch (error) {
      setLoadError(error instanceof ApiError ? error.message : "Unable to load announcements. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [classroomId, page, reloadKey]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setFiles([]);
    setFormError("");
    setActionError("");
    setActionMessage("");
    setFormOpen(true);
  }

  function openEdit(announcement: AnnouncementDto) {
    setEditing(announcement);
    setForm({ title: announcement.title, body: announcement.body });
    setFiles(announcement.attachments ?? []);
    setFormError("");
    setActionError("");
    setActionMessage("");
    setFormOpen(true);
  }

  async function saveAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setActionError("");
    setActionMessage("");
    const title = form.title.trim();
    const body = form.body.trim();
    if (uploadingFiles) {
      setFormError("Wait for file uploads to finish before publishing.");
      return;
    }
    if (!title || title.length > 120 || !body || body.length > 10_000) {
      setFormError("Enter a title up to 120 characters and an announcement up to 10,000 characters.");
      return;
    }

    setSaving(true);
    try {
      const path = `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/announcements`;
      await apiRequest(editing ? `${path}/${encodeURIComponent(editing.id)}` : path, {
        method: editing ? "PATCH" : "POST",
        body: { title, body, attachmentIds: files.map((file) => file.id) },
      });
      setFormOpen(false);
      setEditing(null);
      setActionMessage(editing ? "Announcement updated." : "Announcement published.");
      setLoading(true);
      await load();
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Unable to save this announcement. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveAnnouncement() {
    if (!archiveTarget) return;
    setArchiving(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/announcements/${encodeURIComponent(archiveTarget.id)}/archive`,
        { method: "POST", body: {} },
      );
      setArchiveTarget(null);
      setActionMessage("Announcement archived. It remains available in classroom history.");
      setLoading(true);
      await load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Unable to archive this announcement. Please try again.");
    } finally {
      setArchiving(false);
    }
  }

  function closeComposer() {
    if (saving || uploadingFiles) return;
    const savedIds = new Set(editing?.attachments?.map((file) => file.id) ?? []);
    for (const file of files) {
      if (!savedIds.has(file.id)) {
        void apiRequest(`/api/v1/files/${encodeURIComponent(file.id)}`, { method: "DELETE" }).catch(() => undefined);
      }
    }
    setFormOpen(false);
    setFormError("");
  }

  const activeList = announcements.map((announcement) => (
    <li key={announcement.id}>
      <AnnouncementCard
        announcement={announcement}
        view="instructor"
        actions={!readOnly && classroomStatus === "ACTIVE" && announcement.status === "ACTIVE" ? (
          <>
            <Button
              type="button"
              variant="secondary"
              className="size-10 shrink-0 !p-0 border-slate-200 text-slate-600"
              aria-label="Edit announcement"
              title="Edit announcement"
              onClick={() => openEdit(announcement)}
            >
              <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                <path d="m15 5 4 4" />
              </svg>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="size-10 shrink-0 !p-0 border-slate-200 text-red-700 hover:bg-red-50"
              aria-label="Archive announcement"
              title="Archive announcement"
              onClick={() => setArchiveTarget(announcement)}
            >
              <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="5" rx="1" />
                <path d="M5 9v11h14V9M10 13h4" />
              </svg>
            </Button>
          </>
        ) : undefined}
      />
    </li>
  ));

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="ui-heading-2 text-slate-950">Announcements</h2>
          <p className="mt-1 text-sm text-slate-600">Archived announcements stay visible here for classroom history.</p>
        </div>
        {!readOnly && classroomStatus === "ACTIVE" && (
          <Button type="button" onClick={openCreate}>Create announcement</Button>
        )}
      </div>
      {actionError && <Alert error>{actionError}</Alert>}
      {actionMessage && <Alert>{actionMessage}</Alert>}
      {loading ? (
        <p role="status" className="py-6 text-sm text-slate-600">Loading announcements…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); setReloadKey((key) => key + 1); }}>Try again</Button>
        </Alert>
      ) : announcements.length === 0 ? (
        <EmptyState
          title="No announcements yet"
          description={classroomStatus === "ACTIVE" ? "Publish an announcement to share it with current classroom members." : "This classroom has no announcement history."}
        />
      ) : (
        <>
          <ul className="space-y-4">{activeList}</ul>
          <Pagination page={page} pageCount={pageCount} onPageChange={(nextPage) => { setLoading(true); setPage(nextPage); }} />
        </>
      )}

      <Dialog
        open={formOpen}
        title={editing ? "Edit announcement" : "Create announcement"}
        description="Announcements are plain text, with optional image and PDF attachments."
        onClose={closeComposer}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={saving || uploadingFiles} onClick={closeComposer}>Cancel</Button>
            <Button type="submit" form="announcement-form" loading={saving} disabled={uploadingFiles}>{editing ? "Save changes" : "Publish announcement"}</Button>
          </>
        }
      >
        <form id="announcement-form" className="space-y-4" onSubmit={saveAnnouncement}>
          <Input
            label="Title"
            maxLength={120}
            required
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
          />
          <Textarea
            label="Announcement body"
            hint="Up to 10,000 characters. Plain text only."
            maxLength={10_000}
            rows={7}
            required
            value={form.body}
            onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
          />
          <p className="text-right text-xs text-slate-500" aria-live="polite">{form.body.length.toLocaleString()} / 10,000 characters</p>
          <FileUpload
            purpose="ANNOUNCEMENT_ATTACHMENT"
            parentId={classroomId}
            value={files}
            onChange={setFiles}
            onBusyChange={setUploadingFiles}
            disabled={saving}
            deleteOnRemove={(file) => !editing?.attachments?.some((savedFile) => savedFile.id === file.id)}
          />
          {formError && <p className="text-sm text-red-700" role="alert">{formError}</p>}
        </form>
      </Dialog>

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive announcement?"
        description="It will disappear from current Intern announcement feeds and remain available in classroom history."
        confirmLabel="Archive announcement"
        destructive
        loading={archiving}
        onConfirm={() => { void archiveAnnouncement(); }}
        onClose={() => { if (!archiving) setArchiveTarget(null); }}
      />
    </section>
  );
}
