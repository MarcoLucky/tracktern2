import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import {
  getAccountProfile,
  instructorProfilePatchSchema,
  internProfilePatchSchema,
  updateAccountProfile,
} from "@/server/profiles/service";
import { handleApi, parseJson, success } from "@/server/http";

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await getAccountProfile(env, actor));
  });
}

export function PATCH(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();

    if (actor.role === "INTERN") {
      const patch = await parseJson(request, internProfilePatchSchema);
      return success(request, await updateAccountProfile(
        env,
        actor,
        { role: "INTERN", patch },
        requestId,
      ));
    }

    const patch = await parseJson(request, instructorProfilePatchSchema);
    return success(request, await updateAccountProfile(
      env,
      actor,
      { role: "INSTRUCTOR", patch },
      requestId,
    ));
  });
}
