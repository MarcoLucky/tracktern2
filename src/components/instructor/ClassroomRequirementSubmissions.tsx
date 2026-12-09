"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime, formatTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, EmptyState, Pagination, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { BackIcon, Button, ButtonLink } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { PrivateFilePreviewCard } from "@/components/shared/PrivateFilePreviewCard";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type SubmissionStatus = "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION";
type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };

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
  intern: {
    firstName: string;
    lastName: string;
    profileImageId: string | null;
  };
};

type SubmissionListResponse = {
  requirementId: string;
  requirement: {
    id: string;
    classroomId: string;
    title: string;
    classroomStatus: string;
    permission: "OWNER" | "VIEW_ONLY" | "EDIT";
  };
  submissions: Submission[];
};

const PAGE_SIZE = 20;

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

export function ClassroomRequirementSubmissions({
  classroomId,
  requirementId,
}: {
  classroomId: string;
  requirementId: string;
}) {
  const [requirement, setRequirement] = useState<SubmissionListResponse["requirement"] | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [pagination, setPagination] = useState<PaginationData>({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionMessage, setActionMessage] = useAutoDismissMessage();
  const [reviewing, setReviewing] = useState<Submission | null>(null);
  const [feedback, setFeedback] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewingAction, setReviewingAction] = useState(false);
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const [approvingAll, setApprovingAll] = useState(false);
  const [approveAllError, setApproveAllError] = useState("");

  const loadSubmissions = useCallback(async (requestedPage: number) => {
    setLoadError("");
    try {
      const response = await apiRequest<SubmissionListResponse>(
        `/api/v1/instructor/requirements/${encodeURIComponent(requirementId)}/submissions?page=${requestedPage}&pageSize=${PAGE_SIZE}`,
      );
      if (
        response.data.requirementId !== requirementId
        || response.data.requirement.id !== requirementId
        || response.data.requirement.classroomId !== classroomId
      ) {
        setRequirement(null);
        setSubmissions([]);
        setLoadError("The requested requirement was not found in this classroom.");
        return;
      }
      setRequirement(response.data.requirement);
      setSubmissions(response.data.submissions);
      setPagination(response.meta?.pagination ?? {
        page: requestedPage,
        pageSize: PAGE_SIZE,
        total: response.data.submissions.length,
        totalPages: 1,
      });
    } catch (error) {
      setLoadError(errorMessage(error, "Unable to load submissions. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [classroomId, requirementId]);

  useEffect(() => {
    setLoading(true);
    void loadSubmissions(page);
  }, [loadSubmissions, page]);

  async function submitReview(status: "ACCEPTED" | "NEEDS_REVISION") {
    if (!reviewing) return;
    setReviewError("");
    if (status === "NEEDS_REVISION" && !feedback.trim()) {
      setReviewError("Add feedback before requesting a revision.");
      return;
    }
    setReviewingAction(true);
    try {
      await apiRequest(`/api/v1/submissions/${encodeURIComponent(reviewing.id)}/review`, {
        method: "POST",
        body: { status, feedback: feedback.trim() || undefined },
      });
      setReviewing(null);
      setFeedback("");
      setActionMessage(status === "ACCEPTED" ? "Submission accepted." : "Revision requested.");
      await loadSubmissions(page);
    } catch (error) {
      setReviewError(errorMessage(error, "Unable to save the review. Please try again."));
    } finally {
      setReviewingAction(false);
    }
  }

  async function approveAll() {
    setApproveAllError("");
    setApprovingAll(true);
    try {
      const response = await apiRequest<{ approvedCount: number }>(
        `/api/v1/instructor/requirements/${encodeURIComponent(requirementId)}/submissions/approve-all`,
        { method: "POST" },
      );
      setApproveAllOpen(false);
      setActionMessage(response.data.approvedCount === 0
        ? "No pending submissions to approve."
        : `${response.data.approvedCount} submission${response.data.approvedCount === 1 ? "" : "s"} approved.`);
      await loadSubmissions(page);
    } catch (error) {
      setApproveAllError(errorMessage(error, "Unable to approve all pending submissions. Please try again."));
    } finally {
      setApprovingAll(false);
    }
  }

  const classroomActive = requirement?.classroomStatus === "ACTIVE";

  return (
    <section className="space-y-5">
      <ButtonLink
        aria-label="Back to requirements"
        className="size-10 px-0 py-0"
        variant="secondary"
        href={`/instructor/classrooms/${encodeURIComponent(classroomId)}?section=requirements`}
        title="Back to requirements"
      >
        <BackIcon />
      </ButtonLink>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="ui-heading-1 text-slate-950">Submissions</h1>
          <p className="ui-description mt-2 text-slate-600">
            {requirement ? `Requirement: ${requirement.title}` : "Review files and feedback for this classroom requirement."}
          </p>
        </div>
        {!loading && !loadError && (
          <p className="pt-1 text-sm font-medium text-slate-600">
            {pagination.total} Intern submission{pagination.total === 1 ? "" : "s"}
          </p>
        )}
      </div>

      {actionMessage && <Alert>{actionMessage}</Alert>}
      {approveAllError && <Alert error>{approveAllError}</Alert>}
      {loading ? (
        <p role="status" className="py-6 text-slate-600">Loading submissions…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void loadSubmissions(page); }}>
            Try again
          </Button>
        </Alert>
      ) : submissions.length === 0 ? (
        <EmptyState title="No submissions yet" description="Submissions from enrolled Interns will appear here." />
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            {classroomActive && (
              <div className="flex flex-wrap gap-2">
                <ButtonLink
                  href={`/api/v1/instructor/requirements/${encodeURIComponent(requirementId)}/submissions/download-all`}
                  target="_blank"
                  rel="noreferrer"
                  variant="primary"
                >
                  Download all
                </ButtonLink>
                {requirement?.permission !== "VIEW_ONLY" && <Button type="button" variant="success" onClick={() => setApproveAllOpen(true)}>
                  Approve all
                </Button>}
              </div>
            )}
          </div>
          <Table aria-label="Requirement submissions">
            <thead>
              <tr>
                <th scope="col">Intern</th>
                <th scope="col">Date</th>
                <th scope="col">Time submitted</th>
                <th scope="col">Status and feedback</th>
                <th scope="col">Reviewed at</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {submissions.map((submission) => {
                return (
                  <tr key={submission.id}>
                    <td>
                      <div className="flex min-w-48 items-center gap-3">
                        <img
                          src={submission.intern.profileImageId
                            ? `/api/v1/files/${encodeURIComponent(submission.intern.profileImageId)}/download?inline=1`
                            : "/no_profile/no_profile_icon.avif"}
                          alt=""
                          width={40}
                          height={40}
                          className="size-10 shrink-0 rounded-full border border-slate-200 object-cover"
                        />
                        <p className="font-semibold text-slate-950">{submission.intern.firstName} {submission.intern.lastName}</p>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">{formatDate(submission.submittedAt)}</td>
                    <td className="whitespace-nowrap tabular-nums">{formatTime(submission.submittedAt)}</td>
                    <td className="min-w-48">
                      <StatusBadge variant={statusVariant(submission.status)}>{statusLabel(submission.status)}</StatusBadge>
                    </td>
                    <td className="whitespace-nowrap">{formatDateTime(submission.reviewedAt, "—")}</td>
                    <td>
                      {requirement?.permission !== "VIEW_ONLY" && (submission.status === "SUBMITTED" || submission.status === "ACCEPTED") && classroomActive ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => { setReviewing(submission); setFeedback(""); setReviewError(""); }}
                        >
                          {submission.status === "ACCEPTED" ? "Request revision" : "Review"}
                        </Button>
                      ) : <span className="text-sm text-slate-500">No action</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination page={pagination.page} pageCount={pagination.totalPages} onPageChange={setPage} />
        </div>
      )}

      <Dialog
        open={reviewing !== null}
        title={reviewing ? `${reviewing.intern.firstName} ${reviewing.intern.lastName}` : "Review submission"}
        onClose={() => {
          if (!reviewingAction) {
            setReviewing(null);
            setFeedback("");
          }
        }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={reviewingAction} onClick={() => { setReviewing(null); setFeedback(""); }}>Cancel</Button>
            {requirement?.permission !== "VIEW_ONLY" && <Button type="button" variant="danger" loading={reviewingAction} disabled={reviewingAction} onClick={() => void submitReview("NEEDS_REVISION")}>Request revision</Button>}
            {requirement?.permission !== "VIEW_ONLY" && reviewing?.status !== "ACCEPTED" && (
              <Button type="button" variant="success" loading={reviewingAction} disabled={reviewingAction} onClick={() => void submitReview("ACCEPTED")}>Accept submission</Button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {reviewing && (
            <>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Submitted files</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {reviewing.files.map((file) => <PrivateFilePreviewCard key={file.id} file={file} />)}
                </div>
              </div>
              {reviewing.comment && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">Intern comment</h3>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{reviewing.comment}</p>
                </div>
              )}
              {reviewing.feedback && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">Previous Instructor feedback</h3>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{reviewing.feedback}</p>
                </div>
              )}
            </>
          )}
          <Textarea label="Instructor feedback" rows={4} maxLength={4_000} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
          {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
        </div>
      </Dialog>

      <ConfirmDialog
        open={approveAllOpen}
        title="Approve all pending submissions?"
        description="This approves every pending submission for this requirement across all pages. Submissions that have already been reviewed will not change."
        confirmLabel="Approve all"
        confirmVariant="success"
        loading={approvingAll}
        onConfirm={() => void approveAll()}
        onClose={() => {
          if (!approvingAll) setApproveAllOpen(false);
        }}
      />
    </section>
  );
}
