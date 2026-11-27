import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { deleteFile } from "@/server/files/service";
import { handleApi, RequestError, requestId, success } from "@/server/http";
import { unsubmitInternRequirement } from "@/server/requirements/service";

const pathSchema = z.object({ submissionId: z.string().uuid() }).strict();

export async function DELETE(request: Request, context: { params: Promise<{ submissionId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const result = await unsubmitInternRequirement(env.DB, actor, parsed.data.submissionId, requestId(request));
    for (const fileId of result.fileIds) {
      await deleteFile(actor, env, fileId, { skipIfReferenced: true });
    }
    return success(request, { deleted: result.deleted });
  });
}
