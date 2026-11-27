import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { submitInternRequirement } from "@/server/requirements/service";
import { FILE_POLICIES } from "@/shared/files";

const pathSchema = z.object({ requirementId: z.string().uuid() }).strict();
const submissionSchema = z.object({
  fileIds: z.array(z.string().uuid())
    .min(1)
    .max(FILE_POLICIES.REQUIREMENT_SUBMISSION.maxFiles)
    .refine((ids) => new Set(ids).size === ids.length, "Choose different files."),
  comment: z.string().trim().max(2_000).optional(),
}).strict();

export async function POST(request: Request, context: { params: Promise<{ requirementId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, submissionSchema);
    const submission = await submitInternRequirement(
      env.DB,
      actor,
      parsed.data.requirementId,
      input.fileIds,
      input.comment,
      requestId(request),
    );
    return success(request, submission, 201);
  });
}
