import { env } from "cloudflare:workers";
import { z } from "zod";
import { resolveSession, requireActor } from "@/server/auth/session";
import { getInternDailyAccomplishment, updateInternDailyAccomplishment } from "@/server/accomplishments/daily-service";
import { handleApi, parseJson, parsePath, requestId, success } from "@/server/http";

const pathSchema = z.object({ reportId: z.string().uuid() }).strict();
const updateSchema = z.object({
  title: z.string().max(120),
  activities: z.string().max(10_000),
  attachmentIds: z.array(z.string().uuid()).max(5).default([]),
  expectedVersion: z.number().int().min(1),
}).strict();

export async function GET(request: Request, context: { params: Promise<Record<string, string>> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { reportId } = parsePath(await context.params, pathSchema);
    return success(request, await getInternDailyAccomplishment(env.DB, actor, reportId));
  });
}

export async function PATCH(request: Request, context: { params: Promise<Record<string, string>> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { reportId } = parsePath(await context.params, pathSchema);
    const input = await parseJson(request, updateSchema);
    const result = await updateInternDailyAccomplishment(
      env.DB,
      actor,
      reportId,
      input,
      requestId(request),
    );
    return success(request, result);
  });
}
