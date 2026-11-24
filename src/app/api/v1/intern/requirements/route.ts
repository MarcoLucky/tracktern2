import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, success } from "@/server/http";
import { listInternRequirements } from "@/server/requirements/service";

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await listInternRequirements(env.DB, actor));
  });
}
