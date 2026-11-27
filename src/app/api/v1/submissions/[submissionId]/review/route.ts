import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { reviewRequirementSubmission } from "@/server/requirements/service";

const pathSchema = z.object({ submissionId: z.string().uuid() }).strict();
const reviewSchema = z.object({
  status: z.enum(["ACCEPTED", "NEEDS_REVISION"]),
  feedback: z.string().trim().max(4_000).optional(),
}).strict().refine(
  (value) => value.status !== "NEEDS_REVISION" || Boolean(value.feedback?.trim()),
  { path: ["feedback"], message: "Feedback is required for a revision request." },
);

export async function POST(request: Request, context: { params: Promise<{ submissionId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, reviewSchema);
    const submission = await reviewRequirementSubmission(
      env.DB,
      actor,
      parsed.data.submissionId,
      input.status,
      input.feedback,
      requestId(request),
    );
    return success(request, submission);
  });
}
