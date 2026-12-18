import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { z } from "zod";
import { handleApi, parseJson, parseQuery, success } from "@/server/http";
import { listInternAccomplishments } from "@/server/accomplishments/service";
import { saveInternDailyAccomplishment } from "@/server/accomplishments/daily-service";

const querySchema = z.object({
  dailyPage: z.coerce.number().int().min(1).max(100_000).default(1),
  weeklyPage: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
  classroomId: z.string().uuid().optional(),
}).strict();

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const query = parseQuery(request, querySchema);
    return success(request, await listInternAccomplishments(env.DB, actor, query));
  });
}

const submitSchema = z.object({
  attendanceId: z.string().uuid(),
  title: z.string().max(120),
  activities: z.string().max(10_000),
  attachmentIds: z.array(z.string().uuid()).max(5).default([]),
  idempotencyKey: z.string().uuid(),
}).strict();

export async function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, submitSchema);
    const result = await saveInternDailyAccomplishment(env.DB, actor, input, request.headers.get("x-request-id") ?? undefined);
    return success(request, result, 201);
  });
}
