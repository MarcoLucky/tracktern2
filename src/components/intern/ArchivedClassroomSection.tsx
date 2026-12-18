"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "@/shared/api-client";
import { Alert, Card, EmptyState } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";

type FileRef = { id: string; name: string };
type RecordItem = { title: string; body: string; status: string; date: string; submissionStatus?: string | null;
  feedback?: string | null; attachments?: string | FileRef[]; template?: string | FileRef | null; file?: string | FileRef | null };

function savedFiles(row: RecordItem): FileRef[] {
  const parse = (value: string | FileRef | FileRef[] | null | undefined): FileRef | FileRef[] | null => {
    if (typeof value !== "string") return value ?? null;
    try { return JSON.parse(value) as FileRef | FileRef[]; } catch { return null; }
  };
  const attachments = parse(row.attachments);
  return [...(Array.isArray(attachments) ? attachments : []), ...[parse(row.template), parse(row.file)].filter((file): file is FileRef => Boolean(file && !Array.isArray(file)))];
}

export function ArchivedClassroomSection({ classroomId, section }: {
  classroomId: string;
  section: "announcements" | "requirements" | "accomplishments";
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ records: RecordItem[]; total: number; page: number } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await apiRequest<{ records: RecordItem[]; total: number; page: number }>(
        `/api/v1/classrooms/${encodeURIComponent(classroomId)}/archive-view?section=${section}&page=${page}`,
      );
      setData(result.data);
    } catch (caught) { setError(caught instanceof ApiError ? caught.message : "Unable to load classroom history."); }
    finally { setLoading(false); }
  }, [classroomId, section, page]);
  useEffect(() => { void load(); }, [load]);
  return <section className="space-y-4">
    <h2 className="ui-heading-2">{section === "accomplishments" ? "Accomplishment Reports" : section === "requirements" ? "Requirements" : "Announcements"}</h2>
    <p className="text-sm text-slate-600">Saved classroom information is read-only after archive.</p>
    {loading && <p role="status">Loading saved information…</p>}
    {error && <Alert error><p>{error}</p><Button className="mt-3" type="button" onClick={() => void load()}>Try again</Button></Alert>}
    {!loading && !error && data && (data.total === 0 ? <EmptyState title="No saved records" description="This classroom has no records in this section." /> : <>
      <ul className="space-y-3">{data.records.map((row, index) => <li key={`${row.date}-${row.title}-${index}`}><Card>
        <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{row.title}</h3><span className="text-sm text-slate-600">{row.status}{row.submissionStatus ? ` · Submission: ${row.submissionStatus}` : ""}</span></div>
        <p className="mt-1 text-sm text-slate-600">{row.date}</p><p className="mt-3 whitespace-pre-wrap text-sm">{row.body}</p>
        {row.feedback && <p className="mt-3 text-sm"><span className="font-semibold">Feedback:</span> {row.feedback}</p>}
        {savedFiles(row).length > 0 && <ul className="mt-3 space-y-1">{savedFiles(row).map((file) => <li key={file.id}>
          <a className="text-sm font-medium text-blue-700 underline" href={`/api/v1/files/${encodeURIComponent(file.id)}/download`}>
            {file.name}
          </a>
        </li>)}</ul>}
      </Card></li>)}</ul>
      {data.total > 25 && <div className="flex items-center gap-3"><Button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {Math.ceil(data.total / 25)}</span><Button type="button" disabled={page >= Math.ceil(data.total / 25)} onClick={() => setPage(page + 1)}>Next</Button></div>}
    </>)}
  </section>;
}
