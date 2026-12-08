import { z } from "zod";
import { env } from "cloudflare:workers";
import { FILE_PURPOSES } from "@/shared/files";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";
import { createUploadIntent } from "@/server/files/service";

const schema = z.object({
  purpose: z.enum(FILE_PURPOSES),
  parentId: z.string().uuid().optional(),
  originalName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(100),
  sizeBytes: z.number().int().positive().max(20 * 1024 * 1024),
}).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    await enforceRateLimit(request, env.FILES_RATE_LIMITER, "file-upload-intent", actor.userId);
    const input = await parseJson(request, schema);
    if (input.purpose === "PROFILE_IMAGE" && input.parentId && input.parentId !== actor.userId) {
      throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    }
    const intent = await createUploadIntent(actor, env, input);
    return success(request, intent, 201);
  });
}
