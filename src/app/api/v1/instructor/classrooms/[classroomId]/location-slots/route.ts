import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { createLocationSlot, getInstructorLocationSettings } from "@/server/locations/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const bodySchema = z.object({ label: z.string().trim().min(1).max(80), radiusM: z.number().int().min(1000).max(3000) }).strict();
export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const params = pathSchema.safeParse(await context.params);
    if (!params.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await getInstructorLocationSettings(env.DB, actor, params.data.classroomId));
  });
}
export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const params = pathSchema.safeParse(await context.params);
    if (!params.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const body = await parseJson(request, bodySchema);
    return success(request, await createLocationSlot(env.DB, actor, params.data.classroomId, body.label, body.radiusM, requestId(request)), 201);
  });
}
