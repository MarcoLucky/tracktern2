import { eq } from "drizzle-orm";
import { internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import type { IdentityDto } from "@/shared/api";
import { verifyPassword } from "./password";
import { normalizeEmail, registrationEmailKey } from "@/server/auth/challenges";
import { readPendingRegistration, readRegistrationCookie, type PendingRegistration } from "@/server/auth/registrationState";
import type { DispatchEnvironment } from "@/server/integrations/resend";

export async function resumePendingRegistration(
  environment: DispatchEnvironment, cookie: string | null, email: string, password: string,
): Promise<PendingRegistration | null> {
  const normalized = normalizeEmail(email);
  if (await environment.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(normalized).first()) {
    await verifyPassword(password, null);
    return null;
  }
  let pending = await readPendingRegistration(environment, normalized);
  if (!pending && cookie) {
    try {
      const saved = await readRegistrationCookie(environment, cookie);
      if (!saved.legacyUserId && normalizeEmail(saved.email) === normalized) pending = saved;
    } catch (error) {
      if (!(error instanceof RequestError) || error.code !== "REGISTRATION_EXPIRED") throw error;
    }
  }
  const matches = await verifyPassword(password, pending?.passwordHash ?? null);
  if (!pending || !matches || pending.legacyUserId || normalizeEmail(pending.email) !== normalized) return null;
  const emailKey = await registrationEmailKey(environment, email);
  const current = await environment.DB.prepare(`
    SELECT id FROM email_challenges WHERE id = ? AND email = ? AND purpose = 'REGISTRATION_VERIFICATION'
      AND user_id IS NULL AND consumed_at IS NULL
      AND id = (SELECT id FROM email_challenges WHERE email = ? AND purpose = 'REGISTRATION_VERIFICATION'
        ORDER BY created_at DESC, rowid DESC LIMIT 1)
  `).bind(pending.challengeId, emailKey, emailKey).first();
  return current ? pending : null;
}

export async function authenticatePasswordWithProof(
  databaseBinding: D1Database,
  email: string,
  password: string,
): Promise<{ identity: IdentityDto; passwordHash: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const database = createDatabase(databaseBinding);
  const [user] = await database
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      passwordHash: users.passwordHash,
      role: users.role,
      status: users.status,
      internCode: internProfiles.internCode,
    })
    .from(users)
    .leftJoin(internProfiles, eq(internProfiles.userId, users.id))
    .where(eq(users.normalizedEmail, normalizedEmail))
    .limit(1);

  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !passwordMatches || !user.passwordHash) {
    throw new RequestError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  if (user.status === "PENDING_VERIFICATION") {
    throw new RequestError(403, "EMAIL_NOT_VERIFIED", "Please verify your email before signing in.");
  }
  if (
    user.status !== "ACTIVE"
    || (user.role !== "INTERN" && user.role !== "INSTRUCTOR")
  ) {
    throw new RequestError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  return { passwordHash: user.passwordHash, identity: {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    ...(user.role === "INTERN" && user.internCode ? { internCode: user.internCode } : {}),
  } };
}

export async function authenticatePassword(databaseBinding: D1Database, email: string, password: string): Promise<IdentityDto> {
  return (await authenticatePasswordWithProof(databaseBinding, email, password)).identity;
}
