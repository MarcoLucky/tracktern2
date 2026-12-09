import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, RequestError, success } from "@/server/http";
import { listInstructorAttendance } from "@/server/attendance/service";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  date: dateSchema.optional(),
  dateFrom: dateSchema.optional(),
  dateTo: dateSchema.optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["OPEN", "COMPLETE", "FLAGGED"]).optional(),
  correctionsOnly: z.literal("true").optional(),
}).strict().superRefine((query, context) => {
  if (query.date && (query.dateFrom || query.dateTo)) {
    context.addIssue({ code: "custom", path: ["date"], message: "Choose a single date or a date range, not both." });
  }
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
    context.addIssue({ code: "custom", path: ["dateTo"], message: "End date must be on or after start date." });
  }
});

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsedPath = pathSchema.safeParse(await context.params);
    if (!parsedPath.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const result = await listInstructorAttendance(
      env.DB,
      actor,
      parsedPath.data.classroomId,
      { ...query, correctionsOnly: query.correctionsOnly === "true" },
      env.APP_TIMEZONE,
    );
    return success(request, result.records, 200, {
      pagination: result.pagination,
      summary: result.summary,
      selectedDate: result.selectedDate,
    });
  });
}
