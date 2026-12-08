import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, RequestError, success } from "@/server/http";
import { listInstructorWeeklyReportDashboard } from "@/server/accomplishments/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  search: z.string().trim().max(100).default(""),
  status: z.enum(["ALL", "SUBMITTED", "REVIEWED", "NEEDS_REVISION"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    return success(request, await listInstructorWeeklyReportDashboard(
      env.DB,
      actor,
      parsed.data.classroomId,
      query,
    ));
  });
}
