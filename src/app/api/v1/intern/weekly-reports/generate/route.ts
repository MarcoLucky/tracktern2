import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, requestId, success } from "@/server/http";
import {
  generateInternWeeklyReport,
  queueInternWeeklyReportGeneration,
} from "@/server/accomplishments/weekly-service";

const bodySchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedVersion: z.number().int().min(0),
  expectedSourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  idempotencyKey: z.string().uuid(),
}).strict();

export async function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, bodySchema);
    if (request.headers.get("prefer")?.split(",").some((value) => value.split(";")[0].trim().toLowerCase() === "respond-async")) {
      const queued = await queueInternWeeklyReportGeneration(env.DB, actor, input);
      return success(request, queued, 202);
    }
    const result = await generateInternWeeklyReport(
      { DB: env.DB, FILES: env.FILES },
      actor,
      input,
      requestId(request),
    );
    return success(request, result, 200);
  });
}
