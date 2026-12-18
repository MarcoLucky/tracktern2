import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, success } from "@/server/http";
import { listInternAttendance } from "@/server/attendance/service";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const statusSchema = z.enum(["OPEN", "COMPLETE", "FLAGGED"]);
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
  month: monthSchema.optional(),
  dateFrom: dateSchema.optional(),
  dateTo: dateSchema.optional(),
  status: statusSchema.optional(),
  classroomId: z.string().uuid().optional(),
}).strict().superRefine((query, context) => {
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
    context.addIssue({ code: "custom", path: ["dateTo"], message: "End date must be on or after start date." });
  }
});

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const query = parseQuery(request, querySchema);
    const result = await listInternAttendance(env, actor, query);
    return success(request, result.attendance, 200, { pagination: result.pagination });
  });
}
