"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, Pagination, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { PrivateFileLink } from "@/components/shared/FileUpload";
import { PageTitle } from "@/components/shared/page-title";

type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };
type ReportPagination = { dailyReports: PaginationData; weeklyReports: PaginationData };

type DailyReport = {
  id: string;
  membershipId: string;
  title: string;
  activities: string;
  reportDate: string;
  status: string;
  submittedAt: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  versionNo: number;
  classroom: { id: string; name: string };
  files: FileMetadataDto[];
};

type WeeklyReport = {
  id: string;
  membershipId: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  submittedAt: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  generatedAt: string;
  classroom: { id: string; name: string };
  file: FileMetadataDto;
};

type ReportResponse = {
  dailyReports: DailyReport[];
  weeklyReports: WeeklyReport[];
  pagination: ReportPagination;
};

const PAGE_SIZE = 20;

function reportStatus(status: string): { label: string; variant: "success" | "warning" | "danger" | "neutral" } {
  switch (status) {
    case "DRAFT": return { label: "Draft", variant: "neutral" };
    case "SUBMITTED": return { label: "Submitted", variant: "warning" };
    case "APPROVED": return { label: "Approved", variant: "success" };
    case "NEEDS_REVISION": return { label: "Revision needed", variant: "danger" };
    case "GENERATED": return { label: "Generated", variant: "neutral" };
    default: return { label: status.replaceAll("_", " "), variant: "neutral" };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load Accomplishment Reports. Please try again.";
}

export function InternAccomplishments({ showPageTitle = true }: { showPageTitle?: boolean } = {}) {
  const [dailyReports, setDailyReports] = useState<DailyReport[]>([]);
  const [weeklyReports, setWeeklyReports] = useState<WeeklyReport[]>([]);
  const [pagination, setPagination] = useState<ReportPagination>({
    dailyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
    weeklyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
  });
  const [dailyPage, setDailyPage] = useState(1);
  const [weeklyPage, setWeeklyPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<ReportResponse>(
        `/api/v1/intern/accomplishments?dailyPage=${dailyPage}&weeklyPage=${weeklyPage}&pageSize=${PAGE_SIZE}`,
      );
      setDailyReports(response.data.dailyReports);
      setWeeklyReports(response.data.weeklyReports);
      setPagination(response.data.pagination);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [dailyPage, weeklyPage]);

  useEffect(() => { void load(); }, [load]);

  const totalReports = pagination.dailyReports.total + pagination.weeklyReports.total;

  return (
    <section>
      {showPageTitle && <PageTitle title="Accomplishment Reports" description="Review your daily and weekly reports, submission status, and Instructor feedback." />}
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading Accomplishment Reports…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : totalReports === 0 ? (
        <EmptyState title="No Accomplishment Reports yet" description="Your own daily and weekly report history will appear here." />
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="daily-reports-heading" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="daily-reports-heading" className="ui-heading-2 text-slate-950">Daily reports</h2>
              <p className="text-sm text-slate-600">{pagination.dailyReports.total} report(s)</p>
            </div>
            {dailyReports.length === 0 ? (
              <Card><p className="text-sm text-slate-600">No daily reports on this page.</p></Card>
            ) : (
              dailyReports.map((report) => {
                const status = reportStatus(report.status);
                return (
                  <Card key={report.id} className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="ui-heading-3 text-slate-950">{report.title}</h3>
                        <p className="mt-1 text-sm text-slate-600">{report.classroom.name} · {formatDate(report.reportDate)} · Version {report.versionNo}</p>
                      </div>
                      <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{report.activities}</p>
                    <p className="text-sm text-slate-600">Submitted: {formatDateTime(report.submittedAt)}</p>
                    {report.files.length > 0 && (
                      <ul className="space-y-1 text-sm">
                        {report.files.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}
                      </ul>
                    )}
                    {report.feedback && (
                      <Alert error={report.status === "NEEDS_REVISION"}>
                        <p className="font-semibold">Instructor feedback</p>
                        <p className="mt-1 whitespace-pre-wrap">{report.feedback}</p>
                        {report.reviewedAt && <p className="mt-2 text-xs">{formatDateTime(report.reviewedAt)}</p>}
                      </Alert>
                    )}
                  </Card>
                );
              })
            )}
            <Pagination page={pagination.dailyReports.page} pageCount={pagination.dailyReports.totalPages} onPageChange={setDailyPage} />
          </section>

          <section aria-labelledby="weekly-reports-heading" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="weekly-reports-heading" className="ui-heading-2 text-slate-950">Weekly reports</h2>
              <p className="text-sm text-slate-600">{pagination.weeklyReports.total} report(s)</p>
            </div>
            {weeklyReports.length === 0 ? (
              <Card><p className="text-sm text-slate-600">No weekly reports on this page.</p></Card>
            ) : (
              weeklyReports.map((report) => {
                const status = reportStatus(report.status);
                return (
                  <Card key={report.id} className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="ui-heading-3 text-slate-950">Week of {formatDate(report.weekStart)} – {formatDate(report.weekEnd)}</h3>
                        <p className="mt-1 text-sm text-slate-600">{report.classroom.name} · Generated {formatDateTime(report.generatedAt)}</p>
                      </div>
                      <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                    </div>
                    <p className="text-sm text-slate-600">Submitted: {formatDateTime(report.submittedAt)}</p>
                    <p className="text-sm"><PrivateFileLink file={report.file} /></p>
                    {report.feedback && (
                      <Alert error={report.status === "NEEDS_REVISION"}>
                        <p className="font-semibold">Instructor feedback</p>
                        <p className="mt-1 whitespace-pre-wrap">{report.feedback}</p>
                        {report.reviewedAt && <p className="mt-2 text-xs">{formatDateTime(report.reviewedAt)}</p>}
                      </Alert>
                    )}
                  </Card>
                );
              })
            )}
            <Pagination page={pagination.weeklyReports.page} pageCount={pagination.weeklyReports.totalPages} onPageChange={setWeeklyPage} />
          </section>
        </div>
      )}
    </section>
  );
}
