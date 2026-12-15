import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, parseQuery, RequestError, requestId, success } from "@/server/http";
import {
  createInstructorRequirement,
  listInstructorRequirements,
} from "@/server/requirements/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
}).strict();
const requirementSchema = z.object({
  title: z.string().trim().min(1).max(120),
  instructions: z.string().trim().min(1).max(10_000),
  deadlineAt: z.string().datetime({ offset: true }),
  templateFileId: z.string().uuid().nullable().optional(),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const result = await listInstructorRequirements(env.DB, actor, parsed.data.classroomId, query);
    return success(request, result, 200, { pagination: result.pagination });
  });
}

export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, requirementSchema);
    const requirement = await createInstructorRequirement(
      env.DB,
      actor,
      parsed.data.classroomId,
      input,
      requestId(request),
    );
    return success(request, requirement, 201);
  });
}
