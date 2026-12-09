"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, StatusBadge, Textarea } from "@/components/shared/controls";
import { BackIcon, Button, ButtonLink } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";
import { FileUpload, PrivateFileLink } from "@/components/shared/FileUpload";
import { PrivateFilePreviewCard } from "@/components/shared/PrivateFilePreviewCard";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type RequirementStatus = "OPEN" | "CLOSED" | "ARCHIVED";
type SubmissionStatus = "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION";

type Submission = {
  id: string;
  requirementId: string;
  membershipId: string;
  comment: string | null;
  status: SubmissionStatus;
  submittedAt: string;
  reviewedBy: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  versionNo: number;
  files: FileMetadataDto[];
};

type RequirementDetail = {
  id: string;
  classroomId: string;
  title: string;
  instructions: string;
  deadlineAt: string;
  template: FileMetadataDto | null;
  status: RequirementStatus;
  createdAt: string;
  updatedAt: string;
  submissions: Submission[];
};

function statusVariant(status: SubmissionStatus): "success" | "warning" | "danger" {
  if (status === "ACCEPTED") return "success";
  if (status === "NEEDS_REVISION") return "danger";
  return "warning";
}

function statusLabel(status: SubmissionStatus): string {
  switch (status) {
    case "SUBMITTED": return "Submitted";
    case "ACCEPTED": return "Accepted";
    case "NEEDS_REVISION": return "Revision needed";
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function InternRequirementSubmission({
  requirementId,
  returnToClassroom = false,
}: {
  requirementId: string;
  returnToClassroom?: boolean;
}) {
  const [detail, setDetail] = useState<RequirementDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailError, setDetailError] = useState("");
  const [files, setFiles] = useState<FileMetadataDto[]>([]);
  const [comment, setComment] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitMessage, setSubmitMessage] = useAutoDismissMessage();
  const [unsubmitTarget, setUnsubmitTarget] = useState<Submission | null>(null);
  const [unsubmitting, setUnsubmitting] = useState(false);

  const loadDetail = useCallback(async () => {
    setDetailError("");
    try {
      const response = await apiRequest<RequirementDetail>(
        `/api/v1/intern/requirements/${encodeURIComponent(requirementId)}`,
      );
      setDetail(response.data);
    } catch (error) {
      setDetailError(errorMessage(error, "Unable to load this requirement. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [requirementId]);

  useEffect(() => { void loadDetail(); }, [loadDetail]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setSubmitError("");
    setSubmitMessage("");
    if (uploading) {
      setSubmitError("Wait for your files to finish uploading.");
      return;
    }
    if (files.length === 0) {
      setSubmitError("Upload at least one file before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/requirements/${encodeURIComponent(detail.id)}/submissions`, {
        method: "POST",
        body: { fileIds: files.map((file) => file.id), comment: comment.trim() || undefined },
      });
      setFiles([]);
      setComment("");
      setSubmitMessage("Your submission was received.");
      await loadDetail();
    } catch (error) {
      setSubmitError(errorMessage(error, "Unable to submit your files. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function unsubmit() {
    if (!unsubmitTarget) return;
    setUnsubmitting(true);
    setSubmitError("");
    setSubmitMessage("");
    try {
      await apiRequest(`/api/v1/intern/submissions/${encodeURIComponent(unsubmitTarget.id)}`, { method: "DELETE" });
      setUnsubmitTarget(null);
      setSubmitMessage("Your submission was removed.");
      await loadDetail();
    } catch (error) {
      setSubmitError(errorMessage(error, "Unable to unsubmit your work. Please try again."));
    } finally {
      setUnsubmitting(false);
    }
  }

  const latest = detail?.submissions[0] ?? null;
  const deadlinePassed = detail ? Date.now() > Date.parse(detail.deadlineAt) : false;
  const canSubmit = Boolean(
    detail
    && detail.status === "OPEN"
    && !deadlinePassed
    && (!latest || latest.status === "NEEDS_REVISION"),
  );
  const returnHref = returnToClassroom ? "/intern/my-class?section=requirements" : "/intern/requirements";

  return (
    <section className="space-y-5">
      <ButtonLink
        aria-label="Back to requirements"
        className="size-10 px-0 py-0"
        href={returnHref}
        title="Back to requirements"
        variant="secondary"
      >
        <BackIcon />
      </ButtonLink>
      <header className="mb-6 flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="ui-heading-1 min-w-0 break-words text-slate-950">My submission</h1>
          {latest && <p className="mt-1 text-slate-600">Submitted {formatDateTime(latest.submittedAt)}</p>}
        </div>
        {latest && <StatusBadge variant={statusVariant(latest.status)}>{statusLabel(latest.status)}</StatusBadge>}
      </header>

      {loading ? (
        <p role="status" className="py-6 text-slate-600">Loading submission details…</p>
      ) : detailError ? (
        <Alert error>
          <p>{detailError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void loadDetail(); }}>
            Try again
          </Button>
        </Alert>
      ) : detail ? (
        <>
          {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
          {submitMessage && <Alert>{submitMessage}</Alert>}
          {detail.template && (
            <Card className="w-full max-w-xs space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Template</p>
              <div className="flex min-w-0 items-center gap-2">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-semibold text-slate-700">
                  {detail.template.originalName.includes(".")
                    ? detail.template.originalName.split(".").pop()?.toUpperCase() ?? "FILE"
                    : "FILE"}
                </span>
                <p className="min-w-0 break-words text-sm font-medium text-slate-950 [overflow-wrap:anywhere]">
                  {detail.template.originalName}
                </p>
              </div>
              <PrivateFileLink
                file={detail.template}
                inline={detail.template.mimeType === "application/pdf" || detail.template.mimeType.startsWith("image/")}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Open template
              </PrivateFileLink>
            </Card>
          )}

          <Card className="space-y-6">
            {latest ? (
              <>
                {latest.files.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Submitted File</p>
                    <div className="space-y-2">
                      {latest.files.map((file) => <PrivateFilePreviewCard key={file.id} file={file} layout="row" />)}
                    </div>
                  </div>
                )}
                {latest.comment && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Your comment</p>
                    <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-slate-700">{latest.comment}</p>
                  </div>
                )}
                {latest.feedback && (
                  <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
                    <p className="font-semibold text-slate-900">Instructor feedback</p>
                    <p className="mt-1 whitespace-pre-wrap">{latest.feedback}</p>
                  </div>
                )}
                {latest.status === "SUBMITTED" && (
                  <Button type="button" variant="danger" onClick={() => setUnsubmitTarget(latest)}>
                    Unsubmit
                  </Button>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-600">You have not submitted this requirement.</p>
            )}
          </Card>

          {canSubmit ? (
            <form className="space-y-4" onSubmit={(event) => void submit(event)}>
              <h2 className="text-base font-semibold text-slate-950">
                {latest?.status === "NEEDS_REVISION" ? "Submit a revision" : "Submit your work"}
              </h2>
              <FileUpload
                purpose="REQUIREMENT_SUBMISSION"
                parentId={detail.id}
                value={files}
                onChange={setFiles}
                onBusyChange={setUploading}
                disabled={submitting}
              />
              <Textarea label="Comment" rows={3} maxLength={2_000} value={comment} onChange={(event) => setComment(event.target.value)} />
              <Button type="submit" loading={submitting} disabled={uploading}>Submit</Button>
            </form>
          ) : latest?.status === "SUBMITTED" ? (
            <Alert>Your latest version is awaiting Instructor review.</Alert>
          ) : latest?.status === "ACCEPTED" ? null
          : deadlinePassed && detail.status === "OPEN" ? (
            <Alert error>Late submissions and revisions are not accepted.</Alert>
          ) : (
            <Alert>Submissions are closed for this requirement.</Alert>
          )}
        </>
      ) : null}

      <ConfirmDialog
        open={unsubmitTarget !== null}
        title="Unsubmit this work?"
        description="This permanently removes the latest version that is awaiting review. Earlier versions, if any, remain stored."
        confirmLabel="Unsubmit"
        destructive
        loading={unsubmitting}
        onConfirm={() => { void unsubmit(); }}
        onClose={() => { if (!unsubmitting) setUnsubmitTarget(null); }}
      />
    </section>
  );
}
