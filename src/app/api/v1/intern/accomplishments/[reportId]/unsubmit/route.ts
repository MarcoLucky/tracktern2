import { env } from "cloudflare:workers";
import { z } from "zod";
import { resolveSession, requireActor } from "@/server/auth/session";
import { unsubmitInternDailyAccomplishment } from "@/server/accomplishments/service";
import { handleApi, parsePath, success } from "@/server/http";

const pathSchema = z.object({ reportId: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<Record<string, string>> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { reportId } = parsePath(await context.params, pathSchema);
    return success(request, await unsubmitInternDailyAccomplishment(env.DB, actor, reportId, request.headers.get("x-request-id") ?? undefined));
  });
}
