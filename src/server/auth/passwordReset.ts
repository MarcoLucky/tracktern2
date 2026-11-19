import { consumeChallenge, createChallenge, normalizeEmail, verifyChallenge } from "@/server/auth/challenges";
import type { DispatchEnvironment } from "@/server/integrations/resend";
import { hashPassword } from "@/server/auth/password";
import { RequestError } from "@/server/http";

export async function requestPasswordReset(environment: DispatchEnvironment, email: string): Promise<void> {
  const user = await environment.DB.prepare(
    "SELECT id FROM users WHERE normalized_email = ? AND status = 'ACTIVE' LIMIT 1",
  ).bind(normalizeEmail(email)).first<{ id: string }>();
  await createChallenge(environment, { userId: user?.id ?? null, email, purpose: "PASSWORD_RESET" });
}

export async function verifyPasswordReset(environment: DispatchEnvironment, email: string, code: string): Promise<void> {
  await verifyChallenge(environment, { email, code, purpose: "PASSWORD_RESET" });
}

export async function completePasswordReset(
  environment: DispatchEnvironment,
  options: { email: string; code: string; newPassword: string },
): Promise<void> {
  const challenge = await verifyChallenge(environment, { email: options.email, code: options.code, purpose: "PASSWORD_RESET" });
  const passwordHash = await hashPassword(options.newPassword);
  const now = new Date().toISOString();
  const operation = crypto.randomUUID();
  const notice = crypto.randomUUID();
  const result = await environment.DB.batch([
    consumeChallenge(environment, challenge, operation, "PASSWORD_RESET", options.email, now),
    environment.DB.prepare(`
      UPDATE users SET password_hash = ?, updated_at = ?
      WHERE id = ? AND status = 'ACTIVE'
        AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
    `).bind(passwordHash, now, challenge.userId, challenge.challengeId, operation),
    environment.DB.prepare(`
      UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
    `).bind(now, challenge.userId, challenge.challengeId, operation),
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, created_at)
      SELECT ?, ?, 'PASSWORD_RESET', 'USER', ?, ?
      WHERE EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
    `).bind(crypto.randomUUID(), challenge.userId, challenge.userId, now, challenge.challengeId, operation),
    environment.DB.prepare(`
      INSERT INTO email_outbox (id, user_id, recipient_email, template_key, idempotency_key, status, attempts, next_attempt_at, created_at, updated_at)
      SELECT ?, id, email, 'PASSWORD_CHANGED_NOTICE', ?, 'PENDING', 0, ?, ?, ? FROM users
      WHERE id = ? AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ? AND consumed_by = ?)
    `).bind(notice, notice, now, now, now, challenge.userId, challenge.challengeId, operation),
  ]);
  if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1) {
    throw new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");
  }
}
