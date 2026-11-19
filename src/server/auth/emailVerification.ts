import { codeHash, consumeChallenge, createChallenge, normalizeEmail, registrationEmailKey, verifyChallenge } from "@/server/auth/challenges";
import { duplicateEmailError, emailExists, generateInternCode, type InternIdGenerator } from "@/server/auth/registration";
import { deletePendingRegistration, deleteRecipient, storePendingRegistration, storeRecipient, type PendingRegistration } from "@/server/auth/registrationState";
import { verifyPassword } from "@/server/auth/password";
import { prepareSession, type SessionEnvironment } from "@/server/auth/session";
import type { DispatchEnvironment } from "@/server/integrations/resend";
import { RequestError } from "@/server/http";

const invalidCode = () => new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");

export async function beginLegacyVerification(
  environment: DispatchEnvironment, email: string, password: string,
): Promise<PendingRegistration> {
  const user = await environment.DB.prepare(`
    SELECT id, first_name, last_name, email, password_hash, role
    FROM users WHERE normalized_email = ? AND status = 'PENDING_VERIFICATION'
  `).bind(normalizeEmail(email)).first<{
    id: string; first_name: string; last_name: string; email: string; password_hash: string | null; role: string;
  }>();
  if (!user || !user.password_hash || !await verifyPassword(password, user.password_hash)
    || (user.role !== "INTERN" && user.role !== "INSTRUCTOR")) {
    throw new RequestError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const latest = await environment.DB.prepare(`
    SELECT id FROM email_challenges WHERE user_id = ? AND email = ? AND purpose = 'REGISTRATION_VERIFICATION'
      AND expires_at > ? AND consumed_at IS NULL AND attempts < max_attempts
      AND id = (SELECT id FROM email_challenges WHERE email = ? AND purpose = 'REGISTRATION_VERIFICATION'
        ORDER BY created_at DESC, rowid DESC LIMIT 1)
  `).bind(user.id, normalizeEmail(user.email), new Date().toISOString(), normalizeEmail(user.email)).first<{ id: string }>();
  let challengeId = latest?.id;
  if (!challengeId) {
    const challenge = await createChallenge(environment, {
      userId: user.id, email: user.email, purpose: "REGISTRATION_VERIFICATION",
    });
    challengeId = challenge.challengeId;
  }
  if (!challengeId) {
    throw new RequestError(429, "OTP_RATE_LIMITED", "Please wait before requesting another code.", undefined, { "Retry-After": "60" });
  }
  return {
    firstName: user.first_name, lastName: user.last_name, email: user.email, passwordHash: user.password_hash,
    role: user.role, legacyUserId: user.id, challengeId, expiresAt: Date.now() + 3_600_000,
  };
}

export async function resendRegistrationVerification(
  environment: DispatchEnvironment, pending: PendingRegistration,
): Promise<PendingRegistration> {
  const recipientKey = pending.legacyUserId ? undefined : await storeRecipient(environment, pending.email);
  let result: Awaited<ReturnType<typeof createChallenge>>;
  try {
    result = await createChallenge(environment, {
      userId: pending.legacyUserId ?? null,
      email: pending.legacyUserId ? pending.email : await registrationEmailKey(environment, pending.email),
      purpose: "REGISTRATION_VERIFICATION",
      ...(recipientKey ? { encryptedRecipient: recipientKey } : {}),
    });
  } catch (error) {
    if (recipientKey) await deleteRecipient(environment, recipientKey);
    throw error;
  }
  if (!result.challengeId) {
    if (recipientKey) await deleteRecipient(environment, recipientKey);
    throw new RequestError(429, "OTP_RATE_LIMITED", "Please wait before requesting another code.", undefined, { "Retry-After": "60" });
  }
  const updated = { ...pending, challengeId: result.challengeId };
  if (!pending.legacyUserId) await storePendingRegistration(environment, updated);
  return updated;
}

export async function confirmRegistrationVerification(
  environment: DispatchEnvironment & SessionEnvironment, pending: PendingRegistration, code: string,
  generateCode: InternIdGenerator = generateInternCode,
  userAgent?: string | null,
): Promise<{ role: PendingRegistration["role"]; token: string; expiresAt: string }> {
  if (pending.legacyUserId) {
    const challenge = await verifyChallenge(environment, {
      email: pending.email, purpose: "REGISTRATION_VERIFICATION", code,
    });
    if (challenge.userId !== pending.legacyUserId || challenge.challengeId !== pending.challengeId) throw invalidCode();
    const now = new Date().toISOString();
    const operation = crypto.randomUUID();
    const session = await prepareSession(pending.legacyUserId, environment, userAgent, pending.passwordHash,
      { challengeId: pending.challengeId, operationId: operation });
    const result = await environment.DB.batch([
      consumeChallenge(environment, challenge, operation, "REGISTRATION_VERIFICATION", pending.email, now, pending.passwordHash),
      environment.DB.prepare(`
        UPDATE users SET status = 'ACTIVE', email_verified_at = ?, updated_at = ?
        WHERE id = ? AND status = 'PENDING_VERIFICATION'
          AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
      `).bind(now, now, pending.legacyUserId, pending.challengeId, operation),
      environment.DB.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, created_at)
        SELECT ?, id, 'EMAIL_VERIFIED', 'USER', id, ? FROM users
        WHERE id = ? AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
      `).bind(crypto.randomUUID(), now, pending.legacyUserId, pending.challengeId, operation),
      session.statement,
    ]);
    if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1 || result[3].meta.changes !== 1) throw invalidCode();
    return { role: pending.role, token: session.token, expiresAt: session.expiresAt };
  }
  const emailKey = await registrationEmailKey(environment, pending.email);
  const now = new Date().toISOString();
  const hash = await codeHash(environment, pending.challengeId, "REGISTRATION_VERIFICATION", emailKey, code);
  const row = await environment.DB.prepare(`
    SELECT code_hmac, expires_at, attempts, max_attempts, consumed_at
    FROM email_challenges WHERE id = ? AND email = ? AND purpose = 'REGISTRATION_VERIFICATION' AND user_id IS NULL
  `).bind(pending.challengeId, emailKey).first<{
    code_hmac: string; expires_at: string; attempts: number; max_attempts: number; consumed_at: string | null;
  }>();
  const expected = row?.code_hmac ?? "0".repeat(64);
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= hash.charCodeAt(i) ^ expected.charCodeAt(i);
  if (!row || row.consumed_at || row.expires_at <= now || row.attempts >= row.max_attempts || difference !== 0) {
    if (row && !row.consumed_at && row.expires_at > now) {
      await environment.DB.prepare(`
        UPDATE email_challenges SET attempts = attempts + 1
        WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < max_attempts
      `).bind(pending.challengeId, now).run();
    }
    throw invalidCode();
  }

  const normalizedEmail = pending.email.trim().toLowerCase();
  const userId = crypto.randomUUID();
  const operation = crypto.randomUUID();
  const session = await prepareSession(userId, environment, userAgent, pending.passwordHash,
    { challengeId: pending.challengeId, operationId: operation });
  for (let attempt = 0; attempt < (pending.role === "INTERN" ? 5 : 1); attempt++) {
    const internCode = pending.role === "INTERN" ? generateCode() : null;
    try {
      const result = await environment.DB.batch([
        environment.DB.prepare(`
          UPDATE email_challenges SET consumed_at = ?, consumed_by = ?
          WHERE id = ? AND email = ? AND purpose = 'REGISTRATION_VERIFICATION' AND user_id IS NULL
            AND code_hmac = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < max_attempts
            AND id = (SELECT id FROM email_challenges WHERE email = ? AND purpose = 'REGISTRATION_VERIFICATION'
              ORDER BY created_at DESC, rowid DESC LIMIT 1)
        `).bind(now, operation, pending.challengeId, emailKey, hash, now, emailKey),
        environment.DB.prepare(`
          INSERT INTO users (id, first_name, last_name, email, normalized_email, password_hash,
            role, email_verified_at, status, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?
          WHERE EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
        `).bind(userId, pending.firstName, pending.lastName, pending.email, normalizedEmail, pending.passwordHash,
          pending.role, now, now, now, pending.challengeId, operation),
        pending.role === "INTERN"
          ? environment.DB.prepare("INSERT INTO intern_profiles (user_id, intern_code) SELECT id, ? FROM users WHERE id = ?")
            .bind(internCode, userId)
          : environment.DB.prepare("INSERT INTO instructor_profiles (user_id) SELECT id FROM users WHERE id = ?").bind(userId),
        environment.DB.prepare(`
          INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
          SELECT ?, id, 'ACCOUNT_REGISTERED', 'USER', id, ?, ? FROM users WHERE id = ?
        `).bind(crypto.randomUUID(), JSON.stringify({ role: pending.role }), now, userId),
        environment.DB.prepare(`
          INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, created_at)
          SELECT ?, id, 'EMAIL_VERIFIED', 'USER', id, ? FROM users WHERE id = ?
        `).bind(crypto.randomUUID(), now, userId),
        session.statement,
      ]);
      if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1 || result[5].meta.changes !== 1) throw invalidCode();
      try {
        await deletePendingRegistration(environment, pending);
      } catch {
        console.error(JSON.stringify({ event: "pending_registration_cleanup_failed" }));
      }
      return { role: pending.role, token: session.token, expiresAt: session.expiresAt };
    } catch (error) {
      if (error instanceof RequestError) throw error;
      if (await emailExists(environment, normalizedEmail)) throw duplicateEmailError();
      if (internCode && await environment.DB.prepare("SELECT user_id FROM intern_profiles WHERE intern_code = ?")
        .bind(internCode).first()) continue;
      throw error;
    }
  }
  throw new RequestError(503, "INTERN_ID_ALLOCATION_FAILED", "We couldn't assign an Intern ID right now. Please try again.",
    undefined, { "Retry-After": "5" });
}
