import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { updateInstructorAnnouncement } from "@/server/announcements/service";
import { FILE_POLICIES } from "@/shared/files";

const pathSchema = z.object({ classroomId: z.string().uuid(), announcementId: z.string().uuid() }).strict();
const attachmentIdsSchema = z.array(z.string().uuid()).max(FILE_POLICIES.ANNOUNCEMENT_ATTACHMENT.maxFiles).refine((ids) => new Set(ids).size === ids.length, {
  message: "Choose up to five different attachments.",
});
const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(10_000).optional(),
  attachmentIds: attachmentIdsSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Provide announcement content or attachments to update.",
});

export async function PATCH(request: Request, context: { params: Promise<{ classroomId: string; announcementId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, updateSchema);
    const announcement = await updateInstructorAnnouncement(
      env.DB,
      actor,
      parsed.data.classroomId,
      parsed.data.announcementId,
      input,
      requestId(request),
      env,
    );
    return success(request, announcement);
  });
}
