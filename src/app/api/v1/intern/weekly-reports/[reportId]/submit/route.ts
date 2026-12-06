import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { submitInternWeeklyReport } from "@/server/accomplishments/weekly-service";

const pathSchema = z.object({ reportId: z.string().uuid() }).strict();
const bodySchema = z.object({
  versionId: z.string().uuid(),
  expectedVersion: z.number().int().min(1),
  idempotencyKey: z.string().uuid(),
}).strict();

export async function POST(request: Request, context: { params: Promise<{ reportId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, bodySchema);
    return success(request, await submitInternWeeklyReport(
      env.DB,
      actor,
      parsed.data.reportId,
      input,
      requestId(request),
    ));
  });
}
