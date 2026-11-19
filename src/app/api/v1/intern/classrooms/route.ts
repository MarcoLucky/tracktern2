import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, success } from "@/server/http";
import { listInternClassrooms } from "@/server/classrooms/service";

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const classrooms = await listInternClassrooms(env.DB, actor);
    return success(request, classrooms);
  });
}
