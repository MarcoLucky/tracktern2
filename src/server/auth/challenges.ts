import { RequestError } from "@/server/http";

export type ChallengePurpose =
  | "REGISTRATION_VERIFICATION"
  | "PASSWORD_RESET"
  | "EMAIL_CHANGE";
export interface ChallengeEnvironment {
  DB: D1Database;
  OTP_HMAC_SECRET?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function sign(environment: ChallengeEnvironment, value: string): Promise<Uint8Array> {
  if (!environment.OTP_HMAC_SECRET || environment.OTP_HMAC_SECRET.length < 32) {
    throw new Error("OTP signing is not configured.");
  }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(environment.OTP_HMAC_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Derivation lets the outbox retry without persisting an OTP or reversible ciphertext.
export async function deriveCode(environment: ChallengeEnvironment, id: string): Promise<string> {
  for (let counter = 0; ; counter++) {
    const bytes = await sign(environment, `ternskool:otp:derive:${id}:${counter}`);
    const value = new DataView(bytes.buffer).getUint32(0);
    if (value < 4_200_000_000) return String(value % 100_000_000).padStart(8, "0");
  }
}

export async function codeHash(environment: ChallengeEnvironment, id: string, purpose: ChallengePurpose, email: string, code: string) {
  return hex(await sign(environment, JSON.stringify(["ternskool:otp:verify", id, purpose, email, code])));
}

export async function registrationEmailKey(environment: ChallengeEnvironment, email: string): Promise<string> {
  return `registration:${hex(await sign(environment, `ternskool:registration:email:${normalizeEmail(email)}`))}`;
}

export async function createChallenge(
  environment: ChallengeEnvironment,
  options: {
    userId: string | null;
    email: string;
    purpose: ChallengePurpose;
    encryptedRecipient?: string;
    supersedePendingEmailChanges?: boolean;
  },
): Promise<{ created: boolean; challengeId?: string }> {
  const email = normalizeEmail(options.email);
  const now = new Date();
  const id = crypto.randomUUID();
  const createdAt = now.toISOString();
  const operationId = crypto.randomUUID();
  const code = await deriveCode(environment, id);
  const hash = await codeHash(environment, id, options.purpose, email, code);
  const result = await environment.DB.batch([
    environment.DB.prepare(`
      INSERT INTO email_challenges (id, user_id, email, purpose, code_hmac, expires_at, attempts, max_attempts, created_at)
      SELECT ?, ?, ?, ?, ?, ?, 0, 5, ?
      WHERE NOT EXISTS (
        SELECT 1 FROM email_challenges WHERE email = ? AND purpose = ? AND created_at > ?
      ) AND (
        SELECT COUNT(*) FROM email_challenges WHERE email = ? AND purpose = ? AND created_at > ?
      ) < 5
    `).bind(id, options.userId, email, options.purpose, hash,
      new Date(now.getTime() + 600_000).toISOString(), createdAt, email, options.purpose,
      new Date(now.getTime() - 60_000).toISOString(), email, options.purpose,
      new Date(now.getTime() - 3_600_000).toISOString()),
    environment.DB.prepare(`
      INSERT INTO email_outbox (id, user_id, recipient_email, template_key, idempotency_key, status, attempts, next_attempt_at, created_at, updated_at)
      SELECT id, user_id, COALESCE(?, email), purpose, id, 'PENDING', 0, ?, ?, ?
      FROM email_challenges WHERE id = ? AND (user_id IS NOT NULL OR ? IS NOT NULL)
    `).bind(options.encryptedRecipient ?? null, createdAt, createdAt, createdAt, id, options.encryptedRecipient ?? null),
    ...(options.supersedePendingEmailChanges && options.userId
      ? [
          environment.DB.prepare(`
            UPDATE email_outbox SET status = 'CANCELLED', updated_at = ?
            WHERE id IN (
              SELECT id FROM email_challenges
              WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL AND id <> ?
            ) AND status IN ('PENDING', 'FAILED', 'PROCESSING')
              AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ?)
          `).bind(createdAt, options.userId, id, id),
          environment.DB.prepare(`
            UPDATE email_challenges SET consumed_at = ?, consumed_by = ?
            WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL AND id <> ?
              AND EXISTS (SELECT 1 FROM email_challenges WHERE id = ?)
          `).bind(createdAt, operationId, options.userId, id, id),
        ]
      : []),
  ]);
  return result[0].meta.changes === 1 ? { created: true, challengeId: id } : { created: false };
}

interface ChallengeRow {
  id: string;
  user_id: string | null;
  code_hmac: string;
  expires_at: string;
  attempts: number;
  max_attempts: number;
  consumed_at: string | null;
  valid_owner: number;
}

export async function verifyChallenge(
  environment: ChallengeEnvironment,
  options: { email: string; purpose: ChallengePurpose; code: string; ownerUserId?: string },
): Promise<{ challengeId: string; userId: string; codeHmac: string }> {
  if (options.purpose === "EMAIL_CHANGE" && !options.ownerUserId) {
    throw new Error("Email-change verification requires the authenticated owner.");
  }
  const email = normalizeEmail(options.email);
  const row = await environment.DB.prepare(`
    SELECT c.id, c.user_id, c.code_hmac, c.expires_at, c.attempts, c.max_attempts, c.consumed_at,
      EXISTS (SELECT 1 FROM users u WHERE u.id = c.user_id AND u.status = ?
        AND ((c.purpose = 'EMAIL_CHANGE' AND u.id = ?) OR (c.purpose != 'EMAIL_CHANGE' AND u.normalized_email = c.email))) AS valid_owner
    FROM email_challenges c
    WHERE c.email = ? AND c.purpose = ? AND (c.purpose != 'EMAIL_CHANGE' OR c.user_id = ?)
    ORDER BY created_at DESC, rowid DESC LIMIT 1
  `).bind(options.purpose === "REGISTRATION_VERIFICATION" ? "PENDING_VERIFICATION" : "ACTIVE",
    options.ownerUserId ?? null, email, options.purpose, options.ownerUserId ?? null).first<ChallengeRow>();
  const supplied = await codeHash(environment, row?.id ?? "missing", options.purpose, email, options.code);
  let difference = 0;
  const expected = row?.code_hmac ?? "0".repeat(64);
  for (let i = 0; i < 64; i++) difference |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  const now = new Date().toISOString();
  if (!row || row.consumed_at || row.expires_at <= now || row.attempts >= row.max_attempts || difference !== 0 || !row.user_id || !row.valid_owner) {
    if (row && !row.consumed_at && row.expires_at > now) {
      await environment.DB.prepare(`
        UPDATE email_challenges SET attempts = attempts + 1
        WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < max_attempts
      `).bind(row.id, now).run();
    }
    throw new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");
  }
  return { challengeId: row.id, userId: row.user_id, codeHmac: supplied };
}

export function consumeChallenge(
  environment: ChallengeEnvironment,
  challenge: { challengeId: string; userId: string; codeHmac: string },
  operationId: string,
  purpose: ChallengePurpose,
  email: string,
  now: string,
  expectedPasswordHash?: string,
): D1PreparedStatement {
  return environment.DB.prepare(`
    UPDATE email_challenges SET consumed_at = ?, consumed_by = ?
    WHERE id = ? AND user_id = ? AND code_hmac = ? AND email = ? AND purpose = ?
      AND consumed_at IS NULL AND expires_at > ? AND attempts < max_attempts
      AND id = (SELECT id FROM email_challenges WHERE email = ? AND purpose = ? ORDER BY created_at DESC, rowid DESC LIMIT 1)
      AND EXISTS (SELECT 1 FROM users WHERE id = email_challenges.user_id
        AND (email_challenges.purpose = 'EMAIL_CHANGE' OR normalized_email = email_challenges.email) AND status = ?
        AND (? IS NULL OR password_hash = ?))
  `).bind(now, operationId, challenge.challengeId, challenge.userId, challenge.codeHmac, normalizeEmail(email), purpose,
    now, normalizeEmail(email), purpose, purpose === "REGISTRATION_VERIFICATION" ? "PENDING_VERIFICATION" : "ACTIVE",
    expectedPasswordHash ?? null, expectedPasswordHash ?? null);
}
