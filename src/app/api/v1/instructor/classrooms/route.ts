import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, success } from "@/server/http";
import { createInstructorClassroom, listInstructorClassrooms } from "@/server/classrooms/service";
import { COURSE_OPTIONS } from "@/shared/courses";

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  course: z.enum(COURSE_OPTIONS),
  targetHours: z.number().positive().refine(
    (hours) => {
      const minutes = hours * 60;
      return Number.isSafeInteger(Math.round(minutes)) && Math.abs(minutes - Math.round(minutes)) < 1e-8;
    },
    { message: "Enter target hours in whole-minute increments." },
  ),
  semester: z.string().trim().min(1).max(60),
  academicYear: z.string().trim().min(1).max(20),
}).strict();

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const classrooms = await listInstructorClassrooms(env.DB, actor);
    return success(request, classrooms);
  });
}

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, createSchema);
    const { targetHours, ...details } = input;
    const classroom = await createInstructorClassroom(env.DB, actor, {
      ...details,
      targetMinutes: targetHours * 60,
    });
    return success(request, classroom, 201);
  });
}
