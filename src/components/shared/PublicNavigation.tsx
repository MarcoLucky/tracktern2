import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { resolveSession } from "@/server/auth/session";
import { PublicNavigationClient } from "./PublicNavigationClient";

export async function PublicNavigation() {
  const requestHeaders = await headers();
  const actor = await resolveSession(requestHeaders.get("cookie"), env);
  const dashboardHref = actor?.role === "INTERN"
    ? "/intern"
    : actor?.role === "INSTRUCTOR"
      ? "/instructor"
      : null;

  return <PublicNavigationClient dashboardHref={dashboardHref} />;
}
