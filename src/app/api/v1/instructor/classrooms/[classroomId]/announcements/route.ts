import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, parseQuery, RequestError, requestId, success } from "@/server/http";
import { createInstructorAnnouncement, listInstructorAnnouncements } from "@/server/announcements/service";
import { FILE_POLICIES } from "@/shared/files";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
}).strict();
const attachmentIdsSchema = z.array(z.string().uuid()).max(FILE_POLICIES.ANNOUNCEMENT_ATTACHMENT.maxFiles).refine((ids) => new Set(ids).size === ids.length, {
  message: "Choose up to five different attachments.",
});
const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(10_000),
  attachmentIds: attachmentIdsSchema.optional(),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const result = await listInstructorAnnouncements(env.DB, actor, parsed.data.classroomId, query);
    return success(request, { classroomId: parsed.data.classroomId, announcements: result.announcements }, 200, { pagination: result.pagination });
  });
}

export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, createSchema);
    const announcement = await createInstructorAnnouncement(env.DB, actor, parsed.data.classroomId, input, requestId(request));
    return success(request, announcement, 201);
  });
}
