import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, requestId, success } from "@/server/http";
import { resetInternLocationPin } from "@/server/locations/service";

const pathSchema = z.object({ classroomId: z.string().uuid(), membershipId: z.string().uuid(), slotId: z.string().uuid() }).strict();
export async function DELETE(request: Request, context: { params: Promise<{ classroomId: string; membershipId: string; slotId: string }> }) {
  return handleApi(request, async () => {
    const params = pathSchema.safeParse(await context.params);
    if (!params.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await resetInternLocationPin(env.DB, actor, params.data.classroomId, params.data.membershipId, params.data.slotId, requestId(request)));
  });
}
