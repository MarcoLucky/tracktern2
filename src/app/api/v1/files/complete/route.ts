import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, success } from "@/server/http";
import { completeUpload } from "@/server/files/service";

const schema = z.object({ uploadIntentId: z.string().uuid() }).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, schema);
    const file = await completeUpload(actor, env, input.uploadIntentId);
    return success(request, file, 201);
  });
}
