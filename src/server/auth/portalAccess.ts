import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import type { AccountRole } from "@/shared/api";
import { resolveSession } from "./session";

export async function canAccessPortal(role: AccountRole): Promise<boolean> {
  const requestHeaders = await headers();
  const actor = await resolveSession(requestHeaders.get("cookie"), env);
  return actor?.role === role;
}
