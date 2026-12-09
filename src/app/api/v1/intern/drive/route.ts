import { env } from "cloudflare:workers";
import { requireActor, requireRole, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import { disconnectDrive, startDrive, type DriveEnvironment } from "@/server/drive/connection";
import { enforceRateLimit } from "@/server/rateLimit";
import { z } from "zod";

const runtime: DriveEnvironment = env;
const connectSchema = z.object({ switchAccount: z.boolean().default(false) }).strict();

async function intern(request: Request) {
  const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
  requireRole(actor, "INTERN");
  if (request.method !== "GET") {
    if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("X-Tracktern-Request") !== "1") {
      throw new RequestError(403, "INVALID_ORIGIN", "Open Accomplishment Reports to manage your connection.");
    }
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "drive-connection", actor.userId);
  }
  return actor;
}

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = await intern(request);
    const connection = await env.DB.prepare("SELECT email,subject,credential FROM drive_connections WHERE user_id=?")
      .bind(actor.userId).first<{email:string | null; subject:string | null; credential:string | null}>();
    const previous = await env.DB.prepare("SELECT COUNT(*) AS count FROM drive_connection_history WHERE user_id=? AND credential IS NOT NULL")
      .bind(actor.userId).first<{count:number}>();
    return success(request, {
      enabled: runtime.GOOGLE_DRIVE_ENABLED === "true",
      email: connection?.credential ? connection.email : null,
      connected: Boolean(connection?.subject && connection.credential),
      reconnect: Boolean(connection?.subject && !connection.credential),
      previousAccounts: previous?.count ?? 0,
    });
  });
}

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = await intern(request);
    const input = await parseJson(request, connectSchema);
    return success(request, await startDrive(env, actor, new URL(request.url).origin, input.switchAccount));
  });
}

export function DELETE(request: Request) {
  return handleApi(request, async () => success(request, await disconnectDrive(env, (await intern(request)).userId)));
}
