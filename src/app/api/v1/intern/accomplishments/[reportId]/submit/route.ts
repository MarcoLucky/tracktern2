import { env } from "cloudflare:workers";
import { z } from "zod";
import { resolveSession, requireActor } from "@/server/auth/session";
import { submitInternDailyAccomplishment } from "@/server/accomplishments/service";
import { handleApi, parseJson, parsePath, success } from "@/server/http";

const pathSchema = z.object({ reportId: z.string().uuid() }).strict();
const bodySchema = z.object({
  title: z.string().max(120),
  activities: z.string().max(10_000),
  attachmentIds: z.array(z.string().uuid()).max(5).default([]),
}).strict();

export async function POST(request: Request, context: { params: Promise<Record<string, string>> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { reportId } = parsePath(await context.params, pathSchema);
    const body = await parseJson(request, bodySchema);
    return success(request, await submitInternDailyAccomplishment(env.DB, actor, { ...body, reportId }, request.headers.get("x-request-id") ?? undefined));
  });
}
