import { env } from "cloudflare:workers";
import {
  appendSetCookie,
  clearSessionCookie,
  resolveSession,
  rotateSession,
  sessionCookie,
} from "@/server/auth/session";
import { failure, handleApi, success } from "@/server/http";

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = await resolveSession(request.headers.get("cookie"), env);
    if (!actor) {
      return appendSetCookie(
        failure(request.headers.get("x-request-id") ?? crypto.randomUUID(), 401, "UNAUTHENTICATED", "Please sign in to continue."),
        clearSessionCookie(env),
      );
    }

    const rotated = await rotateSession(actor, env);
    if (!rotated) {
      return appendSetCookie(
        failure(request.headers.get("x-request-id") ?? crypto.randomUUID(), 401, "UNAUTHENTICATED", "Please sign in to continue."),
        clearSessionCookie(env),
      );
    }

    return appendSetCookie(
      success(request, actor.identity),
      sessionCookie(rotated.token, rotated.expiresAt, env),
    );
  });
}
