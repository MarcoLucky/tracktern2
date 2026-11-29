"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate } from "@/shared/date-format";
import { Alert, Card, EmptyState, Pagination, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { formatFileSize, PrivateFileLink } from "@/components/shared/FileUpload";
import type { FileMetadataDto } from "@/shared/files";

export type AnnouncementDto = {
  id: string;
  classroomId: string;
  title: string;
  body: string;
  status: "ACTIVE" | "ARCHIVED";
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { firstName: string; lastName: string };
  attachments?: FileMetadataDto[];
};

export function AnnouncementCard({ announcement, actions, view = "intern" }: {
  announcement: AnnouncementDto;
  actions?: ReactNode;
  view?: "instructor" | "intern";
}) {
  const [detailOpen, setDetailOpen] = useState(false);
  const date = announcement.publishedAt ?? announcement.createdAt;
  const formattedDate = date ? formatDate(date) : null;
  const imageAttachments = announcement.attachments?.filter((file) => file.mimeType.startsWith("image/")) ?? [];
  const otherAttachments = announcement.attachments?.filter((file) => !file.mimeType.startsWith("image/")) ?? [];

  function confirmDownload(event: MouseEvent<HTMLAnchorElement>, file: FileMetadataDto) {
    if (view === "intern" && !window.confirm(`Are you sure you want to download "${file.originalName}"?`)) {
      event.preventDefault();
    }
  }

  return (
    <Card
      className={view === "intern" ? "cursor-pointer transition-shadow hover:shadow-md" : undefined}
      onClick={(event) => {
        if (view !== "intern") return;
        const target = event.target;
        if (target instanceof Element && target.closest("a, button")) return;
        setDetailOpen(true);
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="ui-heading-3 min-w-0 flex-1 break-words text-slate-950">
          {view === "intern" ? (
            <button
              type="button"
              className="rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              onClick={() => setDetailOpen(true)}
            >
              {announcement.title}
            </button>
          ) : announcement.title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {view === "intern" && date && formattedDate && (
            <time className="text-sm text-slate-500" dateTime={date}>{formattedDate}</time>
          )}
          {announcement.status === "ARCHIVED" && <StatusBadge>Archived</StatusBadge>}
          {actions}
        </div>
      </div>
      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 line-clamp-4">{announcement.body}</p>
      {otherAttachments.length > 0 && (
        <section aria-label="Announcement attachments" className="mt-4 space-y-3">
          <ul className="space-y-3">
            {otherAttachments.map((file) => (
              <li key={file.id} className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                  <PrivateFileLink file={file} onClick={(event) => confirmDownload(event, file)} />
                  <span className="text-slate-500">{formatFileSize(file.sizeBytes)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view === "instructor" && date && formattedDate && (
        <div className="mt-4 text-right text-sm text-slate-500">
          <time dateTime={date}>{formattedDate}</time>
        </div>
      )}
      {view === "intern" && (
        <Dialog open={detailOpen} title={announcement.title} onClose={() => setDetailOpen(false)}>
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            {imageAttachments.length > 0 && (
              <ul aria-label="Announcement images" className="space-y-3">
                {imageAttachments.map((file) => (
                  <li key={file.id}>
                    <img
                      className="max-h-96 w-full rounded-lg border border-slate-200 object-contain"
                      src={`/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`}
                      alt={file.originalName}
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{announcement.body}</p>
            {otherAttachments.length > 0 && (
              <section aria-label="Announcement files" className="border-t border-slate-200 pt-3">
                <ul className="space-y-2">
                  {otherAttachments.map((file) => (
                    <li key={file.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                      <PrivateFileLink file={file} onClick={(event) => confirmDownload(event, file)} />
                      <span className="text-slate-500">{formatFileSize(file.sizeBytes)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </Dialog>
      )}
    </Card>
  );
}

export function AnnouncementFeed({ classroomId, pageSize = 10, heading = "Announcements", description, showSeeMore = false }: {
  classroomId?: string;
  pageSize?: number;
  heading?: string;
  description?: string;
  showSeeMore?: boolean;
}) {
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (classroomId) query.set("classroomId", classroomId);
      const response = await apiRequest<AnnouncementDto[]>(`/api/v1/intern/announcements?${query.toString()}`);
      setAnnouncements(response.data);
      setPageCount(response.meta?.pagination?.totalPages ?? 0);
      const effectivePage = response.meta?.pagination?.page;
      if (effectivePage && effectivePage !== page) setPage(effectivePage);
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : "Unable to load announcements. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [classroomId, page, pageSize, reloadKey]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  return (
    <section aria-labelledby="announcement-feed-heading" className="space-y-4">
      <h2 id="announcement-feed-heading" className="ui-heading-2 text-slate-950">{heading}</h2>
      {description && <p className="-mt-2 text-sm text-slate-600">{description}</p>}
      {loading ? (
        <p role="status" className="py-6 text-sm text-slate-600">Loading announcements…</p>
      ) : error ? (
        <Alert error>
          <p>{error}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); setReloadKey((key) => key + 1); }}>Try again</Button>
        </Alert>
      ) : announcements.length === 0 ? (
        <EmptyState title="No announcements yet" description="Your Instructor’s classroom announcements will appear here." />
      ) : (
        <>
          <ul className="space-y-4">
            {announcements.map((announcement) => (
              <li key={announcement.id}><AnnouncementCard announcement={announcement} /></li>
            ))}
          </ul>
          {showSeeMore ? (
            <div className="text-right">
              <Link className="text-sm font-semibold text-blue-800 underline underline-offset-2 hover:text-blue-950" href="/intern/my-class?section=announcements">
                See more announcements
              </Link>
            </div>
          ) : (
            <Pagination page={page} pageCount={pageCount} onPageChange={(nextPage) => { setLoading(true); setPage(nextPage); }} />
          )}
        </>
      )}
    </section>
  );
}
