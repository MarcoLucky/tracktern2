import { env } from "cloudflare:workers";
import { z } from "zod";
import { requireActor, resolveSession } from "@/server/auth/session";
import { getInternProgress } from "@/server/attendance/progress-service";
import { handleApi, parseQuery, success } from "@/server/http";

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    parseQuery(request, z.object({}).strict());
    return success(request, await getInternProgress(env.DB, actor));
  });
}
