import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, parseQuery, RequestError, requestId, success } from "@/server/http";
import {
  addInstructorClassroomIntern,
  getInstructorClassroomRoster,
} from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(100).optional(),
  attendanceStatus: z.enum(["OPEN", "COMPLETE", "FLAGGED", "NONE"]).optional(),
}).strict();
const addInternSchema = z.object({
  internCode: z.string().regex(/^\d{5}$/).refine((value) => value !== "00000", "Enter a valid Intern ID."),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const roster = await getInstructorClassroomRoster(env.DB, actor, parsed.data.classroomId, env.APP_TIMEZONE, query);
    const { pagination, ...data } = roster;
    return success(request, data, 200, { pagination });
  });
}

export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, addInternSchema);
    const result = await addInstructorClassroomIntern(
      env.DB,
      actor,
      parsed.data.classroomId,
      input.internCode,
      requestId(request),
    );
    return success(request, result, 201);
  });
}
