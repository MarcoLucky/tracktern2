import { and, eq, gt, isNull } from "drizzle-orm";
import { errors as joseErrors, jwtVerify } from "jose";
import { authSessions, internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import type { AccountRole, IdentityDto } from "@/shared/api";
import { RequestError } from "@/server/http";

export const SESSION_COOKIE_NAME = "tracktern_session";
export const SESSION_ISSUER = "tracktern";
export const SESSION_AUDIENCE = "tracktern-web";

export interface SessionEnvironment {
  DB: D1Database;
  SESSION_JWT_SECRET?: string;
}

export interface AuthenticatedActor {
  userId: string;
  role: AccountRole;
  identity: IdentityDto;
}

function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(valueParts.join("="));
    } catch {
      return null;
    }
  }
  return null;
}

async function digestJti(jti: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jti));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function resolveSession(cookieHeader: string | null, environment: SessionEnvironment): Promise<AuthenticatedActor | null> {
  const token = cookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!token) return null;
  if (!environment.SESSION_JWT_SECRET || environment.SESSION_JWT_SECRET.length < 32) {
    throw new Error("Session verification is not configured.");
  }

  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    ({ payload } = await jwtVerify(token, new TextEncoder().encode(environment.SESSION_JWT_SECRET), {
      algorithms: ["HS256"],
      audience: SESSION_AUDIENCE,
      issuer: SESSION_ISSUER,
      requiredClaims: ["sub", "sid", "jti", "iat", "exp"],
    }));
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) return null;
    throw error;
  }

  if (typeof payload.sub !== "string" || typeof payload.sid !== "string" || typeof payload.jti !== "string") {
    return null;
  }

  const database = createDatabase(environment.DB);
  const now = new Date().toISOString();
  const [record] = await database
    .select({
      userId: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      role: users.role,
      status: users.status,
      internCode: internProfiles.internCode,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .leftJoin(internProfiles, eq(internProfiles.userId, users.id))
    .where(and(
      eq(authSessions.id, payload.sid),
      eq(authSessions.userId, payload.sub),
      eq(authSessions.jtiHash, await digestJti(payload.jti)),
      isNull(authSessions.revokedAt),
      gt(authSessions.expiresAt, now),
      eq(users.status, "ACTIVE"),
    ))
    .limit(1);

  if (!record || (record.role !== "INTERN" && record.role !== "INSTRUCTOR")) return null;
  return {
    userId: record.userId,
    role: record.role,
    identity: {
      id: record.userId,
      firstName: record.firstName,
      lastName: record.lastName,
      role: record.role,
      ...(record.role === "INTERN" && record.internCode ? { internCode: record.internCode } : {}),
    },
  };
}

export function requireActor(actor: AuthenticatedActor | null): AuthenticatedActor {
  if (!actor) throw new RequestError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  return actor;
}

export function requireRole(actor: AuthenticatedActor, role: AccountRole): AuthenticatedActor {
  if (actor.role !== role) {
    throw new RequestError(403, "FORBIDDEN", "You do not have permission to do that.");
  }
  return actor;
}
