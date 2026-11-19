import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, success } from "@/server/http";
import { cancelUploadIntent } from "@/server/files/service";

const pathSchema = z.object({ intentId: z.string().uuid() }).strict();

export async function DELETE(request: Request, context: { params: Promise<{ intentId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    await cancelUploadIntent(actor, env, parsed.data.intentId);
    return success(request, { cancelled: true });
  });
}
