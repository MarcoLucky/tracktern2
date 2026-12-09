import { getInternReportMembership } from "@/server/accomplishments/membership";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import {
  loadClassroomLogo,
  requirePublishedClassroomDocumentFormats,
  type DocumentFormatEnvironment,
} from "@/server/documents/service";
import { validateDocumentLayout } from "@/server/documents/layout";
import { renderDocumentPdf, type DocumentRenderData } from "@/server/documents/render";
import { RequestError } from "@/server/http";
import { formatTime } from "@/shared/date-format";

type MonthlyAttendanceRow = {
  date: string;
  timeInAt: string;
  timeOutAt: string | null;
  durationMinutes: number | null;
  timezone: string;
  status: "OPEN" | "COMPLETE" | "FLAGGED";
};

function monthRange(month: string): { start: string; end: string; year: number; number: number } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new RequestError(422, "INVALID_MONTH_FILTER", "Choose a valid attendance month.");
  }
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const number = Number(monthText);
  const nextMonth = number === 12 ? 1 : number + 1;
  const nextYear = number === 12 ? year + 1 : year;
  return {
    start: `${month}-01`,
    end: `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}-01`,
    year,
    number,
  };
}

export async function generateInternMonthlyDtrPdf(
  environment: DocumentFormatEnvironment,
  actor: AuthenticatedActor,
  month: string,
): Promise<Uint8Array> {
  requireRole(actor, "INTERN");
  const range = monthRange(month);
  const membership = await getInternReportMembership(environment.DB, actor.userId, true);
  await requirePublishedClassroomDocumentFormats(environment.DB, membership.classroomId, ["MONTHLY_DTR"]);

  const format = await environment.DB.prepare(`
    SELECT v.layout_json AS layoutJson
    FROM document_formats f
    INNER JOIN document_format_versions v
      ON v.id = f.published_version_id AND v.format_id = f.id AND v.state = 'PUBLISHED'
    WHERE f.classroom_id = ? AND f.type = 'MONTHLY_DTR'
    LIMIT 1
  `).bind(membership.classroomId).first<{ layoutJson: string }>();
  if (!format) {
    throw new RequestError(
      409,
      "DOCUMENT_FORMATS_NOT_PUBLISHED",
      "Your instructor must publish the Monthly DTR format in Classroom Settings before you can download a Monthly DTR.",
    );
  }
  const layout = validateDocumentLayout("MONTHLY_DTR", JSON.parse(format.layoutJson));
  const attendance = await environment.DB.prepare(`
    SELECT attendance_date AS date, time_in_at AS timeInAt, time_out_at AS timeOutAt,
      duration_minutes AS durationMinutes, timezone, status
    FROM attendance_records
    WHERE membership_id = ? AND intern_user_id = ?
      AND attendance_date >= ? AND attendance_date < ?
    ORDER BY attendance_date, time_in_at, id
  `).bind(membership.id, actor.userId, range.start, range.end).all<MonthlyAttendanceRow>();
  const records = attendance.results;
  const totalMinutes = records.reduce((total, record) => total + (record.durationMinutes ?? 0), 0);
  const fullName = `${membership.internFirstName} ${membership.internLastName}`;
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00.000Z`));
  const data: DocumentRenderData = {
    fields: {
      "intern.fullName": fullName,
      "intern.internCode": membership.internCode,
      "intern.companyName": membership.companyName ?? "",
      "instructor.fullName": `${membership.instructorFirstName} ${membership.instructorLastName}`,
      "classroom.name": membership.classroomName,
      "month.label": monthLabel,
      "month.year": range.year,
      "month.number": range.number,
      "totals.hours": (totalMinutes / 60).toFixed(2),
      "totals.minutes": String(totalMinutes),
      "signature.internLabel": fullName,
      "signature.instructorLabel": `${membership.instructorFirstName} ${membership.instructorLastName}`,
    },
    repeats: {
      "monthly.attendance": records.map((record) => ({
        "attendance.date": record.date,
        "attendance.timeIn": formatTime(record.timeInAt, record.timezone),
        "attendance.timeOut": record.timeOutAt ? formatTime(record.timeOutAt, record.timezone) : "—",
        "attendance.hours": record.durationMinutes === null ? "" : (record.durationMinutes / 60).toFixed(2),
        "attendance.status": record.status === "OPEN"
          ? "Open"
          : record.status === "FLAGGED" ? "Flagged" : "Complete",
      })),
    },
  };

  return renderDocumentPdf(
    layout,
    data,
    (assetId) => loadClassroomLogo(environment, membership.classroomId, assetId),
  );
}
