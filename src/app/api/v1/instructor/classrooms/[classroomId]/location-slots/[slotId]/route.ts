import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { updateLocationSlot } from "@/server/locations/service";

const pathSchema = z.object({ classroomId: z.string().uuid(), slotId: z.string().uuid() }).strict();
const bodySchema = z.object({ label: z.string().trim().min(1).max(80).optional(), radiusM: z.number().int().min(1000).max(3000).optional(), active: z.boolean().optional() }).strict().refine((body) => Object.keys(body).length > 0);
export async function PATCH(request: Request, context: { params: Promise<{ classroomId: string; slotId: string }> }) {
  return handleApi(request, async () => {
    const params = pathSchema.safeParse(await context.params);
    if (!params.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const body = await parseJson(request, bodySchema);
    return success(request, await updateLocationSlot(env.DB, actor, params.data.classroomId, params.data.slotId, body, requestId(request)));
  });
}
