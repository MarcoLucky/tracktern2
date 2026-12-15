import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { getInternArchiveSnapshot } from "./archive-snapshot";
import { RequestError } from "@/server/http";

type ArchivedItem = { title: string; body: string; status: string; date: string;
  submissionStatus?: string | null; attachments?: string | Array<{ id: string; name: string }> };

function items(value: string): ArchivedItem[] {
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed) ? parsed as ArchivedItem[] : [];
}

export async function getInternArchiveSection(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  section: "announcements" | "requirements" | "accomplishments",
  page: number,
) {
  requireRole(actor, "INTERN");
  const snapshot = await getInternArchiveSnapshot(database, actor.userId, classroomId);
  if (!snapshot) {
    const legacy = await database.prepare(`SELECT m.id FROM classroom_memberships m
      INNER JOIN classrooms c ON c.id=m.classroom_id
      WHERE m.intern_user_id=? AND c.id=? AND c.status='ARCHIVED' LIMIT 1`)
      .bind(actor.userId, classroomId).first<{ id: string }>();
    if (!legacy) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const source = section === "announcements"
      ? `SELECT a.title, a.body, a.status, a.published_at AS date FROM announcements a
         WHERE a.classroom_id=? AND a.published_at IS NOT NULL`
      : section === "requirements"
        ? `SELECT r.title, r.instructions AS body, r.status, r.deadline_at AS date FROM requirements r
           WHERE r.classroom_id=?`
        : `SELECT title, body, status, date FROM (
            SELECT d.title, d.activities AS body, d.status, a.attendance_date AS date
            FROM daily_accomplishment_reports d INNER JOIN attendance_records a ON a.id=d.attendance_id
            WHERE d.membership_id=?
            UNION ALL
            SELECT 'Weekly report' AS title, w.week_start || ' to ' || w.week_end AS body,
              w.status, w.week_start AS date FROM weekly_accomplishment_reports w WHERE w.membership_id=?
          )`;
    const values = section === "accomplishments" ? [legacy.id, legacy.id] : [classroomId];
    const rows = await database.prepare(`SELECT * FROM (${source}) ORDER BY date DESC LIMIT 1000`)
      .bind(...values).all<ArchivedItem>();
    return { records: rows.results.slice((page - 1) * 25, page * 25), total: rows.results.length, page };
  }
  let records: ArchivedItem[];
  if (section === "announcements") records = items(snapshot.announcements_json);
  else if (section === "requirements") records = items(snapshot.requirements_json);
  else {
    const stored = JSON.parse(snapshot.accomplishments_json) as { daily: string | ArchivedItem[]; weekly: string | ArchivedItem[] };
    const daily = typeof stored.daily === "string" ? items(stored.daily) : stored.daily;
    const weekly = typeof stored.weekly === "string" ? items(stored.weekly) : stored.weekly;
    records = [...daily, ...weekly];
  }
  records.sort((a, b) => b.date.localeCompare(a.date));
  return { records: records.slice((page - 1) * 25, page * 25), total: records.length, page };
}
