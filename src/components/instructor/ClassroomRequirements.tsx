"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, Input, Pagination, Select, StatusBadge, Textarea } from "@/components/shared/controls";
import { Button, ButtonLink } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { FileUpload } from "@/components/shared/FileUpload";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type RequirementStatus = "OPEN" | "CLOSED" | "ARCHIVED";

type Requirement = {
  id: string;
  classroomId: string;
  title: string;
  instructions: string;
  deadlineAt: string;
  template: FileMetadataDto | null;
  status: RequirementStatus;
  createdAt: string;
  updatedAt: string;
};

type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };
type RequirementListResponse = { classroomId: string; requirements: Requirement[] };

const PAGE_SIZE = 20;
const FETCH_PAGE_SIZE = 50;

function manilaInput(value?: string): string {
  const date = value ? new Date(value) : new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function deadlinePayload(value: string): string {
  return `${value}:00+08:00`;
}

function statusVariant(status: RequirementStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "OPEN") return "success";
  return "neutral";
}

function statusLabel(status: RequirementStatus): string {
  switch (status) {
    case "OPEN": return "Open";
    case "CLOSED": return "Closed";
    case "ARCHIVED": return "Archived";
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function RequirementActionIcon({ name }: { name: "view" | "edit" | "close" | "reopen" | "archive" }) {
  const paths = {
    view: (
      <>
        <path d="M2.25 12s3.5-6 9.75-6 9.75 6 9.75 6-3.5 6-9.75 6S2.25 12 2.25 12Z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    edit: (
      <>
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
        <path d="m15 5 4 4" />
      </>
    ),
    close: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),
    reopen: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 7.5-1.8M15.5 3.5v3h-3" />
      </>
    ),
    archive: (
      <>
        <path d="M3 4h18l1 5H2l1-5Z" />
        <path d="M4 9v11h16V9M10 13h4" />
      </>
    ),
  };

  return (
    <svg aria-hidden="true" className="size-7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

export function ClassroomRequirements({
  classroomId,
  classroomStatus,
  ownerOnly = false,
}: {
  classroomId: string;
  classroomStatus: "ACTIVE" | "ARCHIVED";
  ownerOnly?: boolean;
}) {
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedStatusFilter, setAppliedStatusFilter] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useAutoDismissMessage();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Requirement | null>(null);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [deadline, setDeadline] = useState("");
  const [templateFiles, setTemplateFiles] = useState<FileMetadataDto[]>([]);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [requirementToChangeStatus, setRequirementToChangeStatus] = useState<Requirement | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [requirementToArchive, setRequirementToArchive] = useState<Requirement | null>(null);
  const [archiving, setArchiving] = useState(false);

  const loadRequirements = useCallback(async () => {
    setLoadError("");
    try {
      const baseUrl = `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements`;
      const response = await apiRequest<RequirementListResponse>(`${baseUrl}?page=1&pageSize=${FETCH_PAGE_SIZE}`);
      const pagination = response.meta?.pagination as PaginationData | undefined;
      const rest = pagination && pagination.totalPages > 1
        ? await Promise.all(Array.from({ length: pagination.totalPages - 1 }, (_, index) =>
          apiRequest<RequirementListResponse>(`${baseUrl}?page=${index + 2}&pageSize=${FETCH_PAGE_SIZE}`),
        ))
        : [];
      setRequirements([...response.data.requirements, ...rest.flatMap((result) => result.data.requirements)]);
    } catch (error) {
      setLoadError(errorMessage(error, "Unable to load requirements. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [classroomId, page]);

  useEffect(() => {
    setLoading(true);
    void loadRequirements();
  }, [loadRequirements]);

  function resetForm() {
    setEditing(null);
    setTitle("");
    setInstructions("");
    setDeadline("");
    setTemplateFiles([]);
  }

  function openCreateDialog() {
    resetForm();
    setActionError("");
    setDialogOpen(true);
  }

  function openEditDialog(requirement: Requirement) {
    setEditing(requirement);
    setTitle(requirement.title);
    setInstructions(requirement.instructions);
    setDeadline(manilaInput(requirement.deadlineAt));
    setTemplateFiles(requirement.template ? [requirement.template] : []);
    setActionError("");
    setDialogOpen(true);
  }

  async function saveRequirement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError("");
    if (uploadingTemplate) {
      setActionError("Wait for the template upload to finish before saving.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: title.trim(),
        instructions: instructions.trim(),
        deadlineAt: deadlinePayload(deadline),
        templateFileId: templateFiles[0]?.id ?? null,
      };
      if (editing) {
        await apiRequest(
          `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements/${encodeURIComponent(editing.id)}`,
          { method: "PATCH", body },
        );
        setActionMessage("Requirement updated.");
      } else {
        await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements`, {
          method: "POST",
          body,
        });
        setActionMessage("Requirement published.");
      }
      setDialogOpen(false);
      resetForm();
      setLoading(true);
      await loadRequirements();
    } catch (error) {
      setActionError(errorMessage(error, "Unable to save this requirement. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus() {
    if (!requirementToChangeStatus) return;
    const requirement = requirementToChangeStatus;
    setActionError("");
    setActionMessage("");
    setChangingStatus(true);
    try {
      await apiRequest(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements/${encodeURIComponent(requirement.id)}`,
        { method: "PATCH", body: { status: requirement.status === "OPEN" ? "CLOSED" : "OPEN" } },
      );
      setRequirementToChangeStatus(null);
      setActionMessage(requirement.status === "OPEN" ? "Requirement closed." : "Requirement reopened.");
      setLoading(true);
      await loadRequirements();
    } catch (error) {
      setRequirementToChangeStatus(null);
      setActionError(errorMessage(error, "Unable to update this requirement. Please try again."));
    } finally {
      setChangingStatus(false);
    }
  }

  async function archiveRequirement() {
    if (!requirementToArchive) return;
    setArchiving(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements/${encodeURIComponent(requirementToArchive.id)}/archive`,
        { method: "POST" },
      );
      setRequirementToArchive(null);
      setActionMessage("Requirement archived. Submission history remains available.");
      setLoading(true);
      await loadRequirements();
    } catch (error) {
      setActionError(errorMessage(error, "Unable to archive this requirement. Please try again."));
    } finally {
      setArchiving(false);
    }
  }

  const busy = saving || uploadingTemplate;
  const filteredRequirements = useMemo(() => {
    const query = appliedSearch.trim().toLocaleLowerCase();
    return requirements.filter((requirement) => {
      if (appliedStatusFilter && requirement.status !== appliedStatusFilter) return false;
      if (!query) return true;
      return [requirement.title, requirement.instructions, requirement.template?.originalName ?? ""]
        .some((value) => value.toLocaleLowerCase().includes(query));
    });
  }, [appliedSearch, appliedStatusFilter, requirements]);
  const pageCount = Math.ceil(filteredRequirements.length / PAGE_SIZE);
  const visibleRequirements = filteredRequirements.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const counts = useMemo(() => ({
    total: requirements.length,
    open: requirements.filter((item) => item.status === "OPEN").length,
    closed: requirements.filter((item) => item.status === "CLOSED").length,
    archived: requirements.filter((item) => item.status === "ARCHIVED").length,
  }), [requirements]);

  function commitFilters() {
    setAppliedSearch(search.trim());
    setAppliedStatusFilter(statusFilter);
    setPage(1);
    setFiltersOpen(false);
  }

  function openFilters() {
    setSearch(appliedSearch);
    setStatusFilter(appliedStatusFilter);
    setFiltersOpen(true);
  }

  function discardFilters() {
    setSearch(appliedSearch);
    setStatusFilter(appliedStatusFilter);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setAppliedSearch("");
    setAppliedStatusFilter("");
    setPage(1);
    setFiltersOpen(false);
  }

  const appliedFilterCount = Number(Boolean(appliedSearch)) + Number(Boolean(appliedStatusFilter));

  return (
    <section className="space-y-5">
      {actionError && <Alert error>{actionError}</Alert>}
      {actionMessage && <Alert>{actionMessage}</Alert>}

      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="ui-heading-2 text-slate-950">Requirements</h2>
          <p className="mt-1 text-sm text-slate-600">Post classroom work and review Intern submissions.</p>
        </div>
        {!ownerOnly && <Button className="w-full sm:w-auto" type="button" disabled={classroomStatus !== "ACTIVE"} onClick={openCreateDialog}>
          Create requirement
        </Button>}
      </div>

      {classroomStatus !== "ACTIVE" && <Alert>This classroom is archived. Requirements and submissions are read-only.</Alert>}
      {loading ? (
        <p role="status" className="py-6 text-slate-600">Loading requirements…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void loadRequirements(); }}>Try again</Button>
        </Alert>
      ) : requirements.length === 0 ? (
        <EmptyState title="No requirements yet" description="Create the first classroom requirement for enrolled Interns." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {([ ["Total requirements", counts.total], ["Open", counts.open], ["Closed", counts.closed], ["Archived", counts.archived] ] as const).map(([label, value]) => (
              <Card key={label} className="flex min-h-20 min-w-0 items-center border-slate-200 p-3 sm:p-4">
                <div className="min-w-0">
                  <p className="break-words text-xs text-slate-600">{label}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-slate-950">{value}</p>
                </div>
              </Card>
            ))}
          </div>

          <form className="hidden items-end gap-3 lg:grid lg:grid-cols-[minmax(12rem,1fr)_minmax(10rem,0.6fr)_auto]" onSubmit={(event) => { event.preventDefault(); setPage(1); }}>
            <Input label="Search requirements" placeholder="Search title or instructions" value={search} onChange={(event) => { setSearch(event.target.value); setAppliedSearch(event.target.value.trim()); setPage(1); }} />
            <Select label="Status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setAppliedStatusFilter(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
            <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
            <p className="text-sm text-slate-600" aria-live="polite">
              {appliedFilterCount ? `${appliedFilterCount} filter${appliedFilterCount === 1 ? "" : "s"} applied` : "No filters applied"}
            </p>
            <Button type="button" variant="primary" className="min-h-11" onClick={openFilters}>
              <span className="flex items-center gap-2">
                <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
                  <path d="M4 6h16M7 12h10m-7 6h4" />
                </svg>
                Filters
              </span>
            </Button>
          </div>
          <Dialog
            open={filtersOpen}
            title="Filter requirements"
            description="Choose filters and save to refresh the list."
            className="max-sm:mb-0 max-sm:mt-auto max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
            onClose={discardFilters}
            actions={
              <>
                <Button type="button" variant="secondary" onClick={discardFilters}>Cancel</Button>
                <Button type="button" variant="primary" onClick={commitFilters}>Save Filters</Button>
              </>
            }
          >
            <div className="space-y-4">
              <Input label="Search requirements" placeholder="Search title or instructions" value={search} onChange={(event) => setSearch(event.target.value)} />
              <Select label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="CLOSED">Closed</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
              <Button type="button" variant="ghost" onClick={() => { setSearch(""); setStatusFilter(""); }}>
                Clear filters
              </Button>
            </div>
          </Dialog>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>{filteredRequirements.length} {filteredRequirements.length === 1 ? "requirement" : "requirements"}</span>
          </div>
          {visibleRequirements.length === 0 ? (
            <EmptyState title="No matching requirements" description="Try a different search or status filter." />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {visibleRequirements.map((requirement) => (
                <Card key={requirement.id} className="flex h-full flex-col gap-4 border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words font-semibold text-slate-950">{requirement.title}</h3>
                      <p className="mt-1 text-xs text-slate-600">Posted {formatDate(requirement.createdAt)}</p>
                    </div>
                    <StatusBadge variant={statusVariant(requirement.status)}>{statusLabel(requirement.status)}</StatusBadge>
                  </div>
                  <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <div><p className="text-xs text-slate-600">Due date</p><p className="font-medium text-slate-900">{formatDateTime(requirement.deadlineAt)}</p></div>
                    {requirement.template && <div className="truncate"><p className="text-xs text-slate-600">Template</p><p className="truncate font-medium text-slate-900" title={requirement.template.originalName}>{requirement.template.originalName}</p></div>}
                  </div>
                  <p className="line-clamp-2 whitespace-pre-wrap text-sm text-slate-700">{requirement.instructions}</p>
                  <div className="mt-auto hidden flex-wrap justify-end gap-1 border-t border-slate-100 pt-3 lg:flex">
                      <ButtonLink
                        variant="ghost"
                        className="size-12 p-2"
                        aria-label="View submissions"
                        title="View submissions"
                        href={`/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements/${encodeURIComponent(requirement.id)}/submissions`}
                      >
                        <RequirementActionIcon name="view" />
                      </ButtonLink>
                      {!ownerOnly && classroomStatus === "ACTIVE" && requirement.status !== "ARCHIVED" && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            className="size-12 p-2"
                            aria-label="Edit requirement"
                            title="Edit requirement"
                            onClick={() => openEditDialog(requirement)}
                          >
                            <RequirementActionIcon name="edit" />
                          </Button>
                          <Button
                            type="button"
                            variant={requirement.status === "OPEN" ? "success" : "neutral"}
                            className="size-12 p-2"
                            aria-label={requirement.status === "OPEN" ? "Close requirement" : "Reopen requirement"}
                            title={requirement.status === "OPEN" ? "Close requirement" : "Reopen requirement"}
                            onClick={() => { setActionError(""); setRequirementToChangeStatus(requirement); }}
                          >
                            <RequirementActionIcon name={requirement.status === "OPEN" ? "close" : "reopen"} />
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            className="size-12 p-2"
                            aria-label="Archive requirement"
                            title="Archive requirement"
                            onClick={() => setRequirementToArchive(requirement)}
                          >
                            <RequirementActionIcon name="archive" />
                          </Button>
                        </>
                      )}
                  </div>
                  <div className="mt-auto grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 lg:hidden">
                    <ButtonLink
                      variant="secondary"
                      className="min-h-11"
                      href={`/instructor/classrooms/${encodeURIComponent(classroomId)}/requirements/${encodeURIComponent(requirement.id)}/submissions`}
                    >
                      View submissions
                    </ButtonLink>
                    {!ownerOnly && classroomStatus === "ACTIVE" && requirement.status !== "ARCHIVED" && (
                      <>
                        <Button type="button" variant="secondary" className="min-h-11" onClick={() => openEditDialog(requirement)}>Edit</Button>
                        <Button
                          type="button"
                          variant={requirement.status === "OPEN" ? "success" : "neutral"}
                          className="min-h-11"
                          onClick={() => { setActionError(""); setRequirementToChangeStatus(requirement); }}
                        >
                          {requirement.status === "OPEN" ? "Close" : "Reopen"}
                        </Button>
                        <Button type="button" variant="danger" className="min-h-11" onClick={() => setRequirementToArchive(requirement)}>Archive</Button>
                      </>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}

      <Dialog
        open={dialogOpen}
        title={editing ? "Edit requirement" : "Create requirement"}
        description="Deadlines use Manila time. New submissions and revisions close when the deadline passes."
        onClose={() => { if (!busy) { setDialogOpen(false); resetForm(); } }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { setDialogOpen(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" form="requirement-form" loading={saving} disabled={uploadingTemplate}>
              {editing ? "Save changes" : "Publish requirement"}
            </Button>
          </>
        }
      >
        <form id="requirement-form" className="space-y-4" onSubmit={(event) => void saveRequirement(event)}>
          <Input label="Requirement Title" maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} />
          <Input
            label="Deadline"
            type="datetime-local"
            required
            value={deadline}
            min={manilaInput()}
            hint="Displayed and enforced in Asia/Manila."
            onChange={(event) => setDeadline(event.target.value)}
          />
          <Textarea label="Instructions" rows={6} maxLength={10_000} required value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          <FileUpload
            purpose="REQUIREMENT_TEMPLATE"
            parentId={classroomId}
            value={templateFiles}
            onChange={setTemplateFiles}
            onBusyChange={setUploadingTemplate}
            deleteOnRemove={false}
          />
          {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
        </form>
      </Dialog>

      <ConfirmDialog
        open={requirementToChangeStatus !== null}
        title={requirementToChangeStatus?.status === "OPEN" ? "Close requirement?" : "Reopen requirement?"}
        description={requirementToChangeStatus?.status === "OPEN"
          ? `Closing ${requirementToChangeStatus.title} will stop new Intern submissions. Existing submissions are preserved.`
          : `Reopening ${requirementToChangeStatus?.title ?? "this requirement"} will allow eligible Interns to submit again.`}
        confirmLabel={requirementToChangeStatus?.status === "OPEN" ? "Close requirement" : "Reopen requirement"}
        destructive={requirementToChangeStatus?.status === "OPEN"}
        loading={changingStatus}
        onConfirm={() => { void changeStatus(); }}
        onClose={() => { if (!changingStatus) setRequirementToChangeStatus(null); }}
      />
      <ConfirmDialog
        open={requirementToArchive !== null}
        title="Archive requirement?"
        description={`This stops new submissions and preserves existing versions${requirementToArchive ? ` for ${requirementToArchive.title}` : ""}.`}
        confirmLabel="Archive requirement"
        destructive
        loading={archiving}
        onConfirm={() => { void archiveRequirement(); }}
        onClose={() => { if (!archiving) setRequirementToArchive(null); }}
      />
    </section>
  );
}
