import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { updateInstructorRequirement } from "@/server/requirements/service";

const pathSchema = z.object({
  classroomId: z.string().uuid(),
  requirementId: z.string().uuid(),
}).strict();
const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  instructions: z.string().trim().min(1).max(10_000).optional(),
  deadlineAt: z.string().datetime({ offset: true }).optional(),
  templateFileId: z.string().uuid().nullable().optional(),
  status: z.enum(["OPEN", "CLOSED"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Update at least one field.",
});

export async function PATCH(request: Request, context: { params: Promise<{ classroomId: string; requirementId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, updateSchema);
    const requirement = await updateInstructorRequirement(
      env.DB,
      actor,
      parsed.data.classroomId,
      parsed.data.requirementId,
      input,
      requestId(request),
    );
    return success(request, requirement);
  });
}
