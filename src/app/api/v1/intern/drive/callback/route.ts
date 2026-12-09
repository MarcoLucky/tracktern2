import { env } from "cloudflare:workers";
import { requireActor, requireRole, resolveSession } from "@/server/auth/session";
import { finishDrive } from "@/server/drive/connection";
import { RequestError, requestId } from "@/server/http";

export async function GET(request: Request) {
  const destination = new URL("/intern/accomplishment-reports", request.url);
  const id = requestId(request);
  try {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    requireRole(actor, "INTERN");
    const result = await finishDrive(env, actor, new URL(request.url), id);
    const outcome = result.switched ? "switched" : "connected";
    destination.searchParams.set("drive", result.storageQuota === "unknown" ? `${outcome}-quota-unknown` : outcome);
  } catch (error) {
    if (!(error instanceof RequestError)) {
      console.error(JSON.stringify({
        event: "drive_oauth_callback_failed",
        requestId: id,
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
    destination.searchParams.set("drive", error instanceof RequestError ? error.code : "DRIVE_UNAVAILABLE");
  }
  return new Response(null, { status: 303, headers: { Location: destination.href, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
