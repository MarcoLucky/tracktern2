import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import { getClassroomDocumentFormat, saveClassroomDocumentFormat } from "@/server/documents/service";
import { DOCUMENT_FORMAT_TYPES } from "@/server/documents/layout";

const pathSchema = z.object({
  classroomId: z.string().uuid(),
  type: z.enum(DOCUMENT_FORMAT_TYPES),
}).strict();
const bodySchema = z.object({
  layout: z.record(z.string(), z.unknown()),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string; type: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await getClassroomDocumentFormat(env.DB, actor, parsed.data.classroomId, parsed.data.type));
  });
}

export async function PUT(request: Request, context: { params: Promise<{ classroomId: string; type: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const body = await parseJson(request, bodySchema);
    return success(request, await saveClassroomDocumentFormat(
      env.DB,
      actor,
      parsed.data.classroomId,
      parsed.data.type,
      body.layout,
      request.headers.get("x-request-id") ?? undefined,
    ));
  });
}
