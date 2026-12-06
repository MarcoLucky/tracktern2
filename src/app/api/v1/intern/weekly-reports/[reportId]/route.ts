import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, RequestError, success } from "@/server/http";
import { getInternWeeklyReport } from "@/server/accomplishments/weekly-service";

const pathSchema = z.object({ reportId: z.string().uuid() }).strict();

export async function GET(request: Request, context: { params: Promise<{ reportId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await getInternWeeklyReport(env.DB, actor, parsed.data.reportId));
  });
}
