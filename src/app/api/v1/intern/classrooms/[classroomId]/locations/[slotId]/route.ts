import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { createInternLocationPin } from "@/server/locations/service";

const pathSchema = z.object({ classroomId: z.string().uuid(), slotId: z.string().uuid() }).strict();
const bodySchema = z.object({ companyName: z.string().trim().min(1).max(120), mapAddress: z.string().trim().max(240).nullable().optional(), latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict();
export async function POST(request: Request, context: { params: Promise<{ classroomId: string; slotId: string }> }) {
  return handleApi(request, async () => {
    const params = pathSchema.safeParse(await context.params);
    if (!params.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const body = await parseJson(request, bodySchema);
    return success(request, await createInternLocationPin(env.DB, actor, params.data.classroomId, params.data.slotId, body, requestId(request)), 201);
  });
}
