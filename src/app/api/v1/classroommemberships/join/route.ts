import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";
import { joinClassroomByCode } from "@/server/classrooms/service";

const schema = z.object({
  code: z.string().trim().min(1).max(16).regex(/^[a-zA-Z0-9-]+$/),
}).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    await enforceRateLimit(request, env.QDTR_RATE_LIMITER, "classroom-code", actor.userId);
    const input = await parseJson(request, schema);
    const membership = await joinClassroomByCode(env.DB, actor, input.code);
    return success(request, membership, 201);
  });
}
