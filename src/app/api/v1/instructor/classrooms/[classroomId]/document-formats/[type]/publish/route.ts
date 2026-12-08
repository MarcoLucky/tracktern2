import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import { publishClassroomDocumentFormat } from "@/server/documents/service";
import { DOCUMENT_FORMAT_TYPES } from "@/server/documents/layout";

const pathSchema = z.object({
  classroomId: z.string().uuid(),
  type: z.enum(DOCUMENT_FORMAT_TYPES),
}).strict();
const bodySchema = z.object({ draftId: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ classroomId: string; type: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const body = await parseJson(request, bodySchema);
    return success(request, await publishClassroomDocumentFormat(
      env.DB,
      actor,
      parsed.data.classroomId,
      parsed.data.type,
      body.draftId,
      request.headers.get("x-request-id") ?? undefined,
    ));
  });
}
