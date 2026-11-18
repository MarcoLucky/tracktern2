import { env } from "cloudflare:workers";
import {
  appendSetCookie,
  clearSessionCookie,
  resolveSession,
  revokeSession,
} from "@/server/auth/session";
import { handleApi, success } from "@/server/http";

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = await resolveSession(request.headers.get("cookie"), env);
    if (actor) await revokeSession(actor, env);
    return appendSetCookie(
      success(request, { loggedOut: true }),
      clearSessionCookie(env),
    );
  });
}
