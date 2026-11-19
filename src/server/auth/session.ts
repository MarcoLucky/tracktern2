import { and, eq, gt, isNull } from "drizzle-orm";
import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { authSessions, internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import type { AccountRole, IdentityDto } from "@/shared/api";
import { RequestError } from "@/server/http";

export const SESSION_COOKIE_NAME = "tracktern_session";
export const SESSION_ISSUER = "tracktern";
export const SESSION_AUDIENCE = "tracktern-web";
// Keep the signed cookie valid across browser restarts. The D1 session remains
// authoritative, so logout and password reset can revoke it before this limit.
export const SESSION_ABSOLUTE_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

export interface SessionEnvironment {
  DB: D1Database;
  AUTH_SECRET?: string;
  SESSION_JWT_SECRET?: string;
  JWT_ISSUER?: string;
  JWT_AUDIENCE?: string;
  APP_ENV?: string;
}

export interface AuthenticatedActor {
  userId: string;
  sessionId: string;
  jti: string;
  sessionExpiresAt: string;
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

export function sessionSigningKey(environment: SessionEnvironment): Uint8Array {
  const secret = environment.AUTH_SECRET ?? environment.SESSION_JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Session signing is not configured.");
  }
  return new TextEncoder().encode(secret);
}

function sessionClaims(
  userId: string,
  sessionId: string,
  jti: string,
  issuedAt: number,
  expiresAt: number,
  environment: SessionEnvironment,
) {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setJti(jti)
    .setIssuer(environment.JWT_ISSUER ?? SESSION_ISSUER)
    .setAudience(environment.JWT_AUDIENCE ?? SESSION_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt);
}

export async function prepareSession(
  userId: string,
  environment: SessionEnvironment,
  userAgent?: string | null,
  expectedPasswordHash?: string,
  verification?: { challengeId: string; operationId: string },
): Promise<{ token: string; expiresAt: string; statement: D1PreparedStatement }> {
  const secret = sessionSigningKey(environment);
  const now = new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const sessionId = crypto.randomUUID();
  const jti = crypto.randomUUID();
  const sessionExpiresAt = new Date((nowSeconds + SESSION_ABSOLUTE_LIFETIME_SECONDS) * 1000).toISOString();
  const tokenExpiresAt = nowSeconds + SESSION_ABSOLUTE_LIFETIME_SECONDS;
  const token = await sessionClaims(userId, sessionId, jti, nowSeconds, tokenExpiresAt, environment).sign(secret);
  const userAgentHash = userAgent
    ? await digestJti(userAgent.slice(0, 512))
    : null;

  const statement = environment.DB.prepare(`
    INSERT INTO auth_sessions (id, user_id, jti_hash, issued_at, last_seen_at, expires_at, user_agent_hash)
    SELECT ?, id, ?, ?, ?, ?, ? FROM users
    WHERE id = ? AND status = 'ACTIVE' AND (? IS NULL OR password_hash = ?)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?))
  `).bind(
    sessionId,
    await digestJti(jti),
    now.toISOString(),
    now.toISOString(),
    sessionExpiresAt,
    userAgentHash,
    userId,
    expectedPasswordHash ?? null,
    expectedPasswordHash ?? null,
    verification?.challengeId ?? null,
    verification?.challengeId ?? null,
    verification?.operationId ?? null,
  );
  return { token, expiresAt: new Date(tokenExpiresAt * 1000).toISOString(), statement };
}

export async function createSession(
  userId: string,
  environment: SessionEnvironment,
  userAgent?: string | null,
  expectedPasswordHash?: string,
): Promise<{ token: string; expiresAt: string }> {
  const prepared = await prepareSession(userId, environment, userAgent, expectedPasswordHash);
  const inserted = await prepared.statement.run();
  if (inserted.meta.changes !== 1) {
    throw new RequestError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  return { token: prepared.token, expiresAt: prepared.expiresAt };
}

export async function rotateSession(
  actor: AuthenticatedActor,
  environment: SessionEnvironment,
): Promise<{ token: string; expiresAt: string } | null> {
  const secret = sessionSigningKey(environment);
  const now = new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const sessionExpiresAt = Math.floor(Date.parse(actor.sessionExpiresAt) / 1000);
  if (!Number.isFinite(sessionExpiresAt) || sessionExpiresAt <= nowSeconds) return null;

  const jti = crypto.randomUUID();
  const tokenExpiresAt = sessionExpiresAt;
  const token = await sessionClaims(actor.userId, actor.sessionId, jti, nowSeconds, tokenExpiresAt, environment).sign(secret);
  const result = await environment.DB.prepare(`
    UPDATE auth_sessions
    SET jti_hash = ?, last_seen_at = ?
    WHERE id = ? AND user_id = ? AND jti_hash = ?
      AND revoked_at IS NULL AND expires_at > ?
  `).bind(
    await digestJti(jti),
    now.toISOString(),
    actor.sessionId,
    actor.userId,
    await digestJti(actor.jti),
    now.toISOString(),
  ).run();
  if (result.meta.changes !== 1) return null;
  return { token, expiresAt: new Date(tokenExpiresAt * 1000).toISOString() };
}

export async function revokeSession(actor: AuthenticatedActor, environment: SessionEnvironment): Promise<void> {
  await environment.DB.prepare(`
    UPDATE auth_sessions SET revoked_at = ?
    WHERE id = ? AND user_id = ? AND jti_hash = ? AND revoked_at IS NULL
  `).bind(
    new Date().toISOString(),
    actor.sessionId,
    actor.userId,
    await digestJti(actor.jti),
  ).run();
}

export function sessionCookie(token: string, expiresAt: string, environment: SessionEnvironment): string {
  const maxAge = Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000));
  const secure = environment.APP_ENV === "local" ? "" : "; Secure";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Expires=${new Date(expiresAt).toUTCString()}${secure}`;
}

export function clearSessionCookie(environment: SessionEnvironment): string {
  const secure = environment.APP_ENV === "local" ? "" : "; Secure";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`;
}

export function appendSetCookie(response: Response, cookie: string): Response {
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function resolveSession(cookieHeader: string | null, environment: SessionEnvironment): Promise<AuthenticatedActor | null> {
  const token = cookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!token) return null;

  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    ({ payload } = await jwtVerify(token, sessionSigningKey(environment), {
      algorithms: ["HS256"],
      audience: environment.JWT_AUDIENCE ?? SESSION_AUDIENCE,
      issuer: environment.JWT_ISSUER ?? SESSION_ISSUER,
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
  const jtiHash = await digestJti(payload.jti);
  const [record] = await database
    .select({
      sessionId: authSessions.id,
      userId: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      role: users.role,
      status: users.status,
      internCode: internProfiles.internCode,
      sessionExpiresAt: authSessions.expiresAt,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .leftJoin(internProfiles, eq(internProfiles.userId, users.id))
    .where(and(
      eq(authSessions.id, payload.sid),
      eq(authSessions.userId, payload.sub),
      eq(authSessions.jtiHash, jtiHash),
      isNull(authSessions.revokedAt),
      gt(authSessions.expiresAt, now),
      eq(users.status, "ACTIVE"),
    ))
    .limit(1);

  if (
    !record
    || (record.role !== "INTERN" && record.role !== "INSTRUCTOR")
    || typeof payload.exp !== "number"
    || payload.exp * 1000 > Date.parse(record.sessionExpiresAt)
  ) return null;

  const lastSeen = await environment.DB.prepare(`
    UPDATE auth_sessions SET last_seen_at = ?
    WHERE id = ? AND user_id = ? AND jti_hash = ? AND revoked_at IS NULL AND expires_at > ?
  `).bind(now, record.sessionId, record.userId, jtiHash, now).run();
  if (lastSeen.meta.changes !== 1) return null;

  return {
    userId: record.userId,
    sessionId: record.sessionId,
    jti: payload.jti,
    sessionExpiresAt: record.sessionExpiresAt,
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
