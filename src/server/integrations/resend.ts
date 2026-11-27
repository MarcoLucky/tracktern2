import { deriveCode, type ChallengeEnvironment, type ChallengePurpose } from "@/server/auth/challenges";
import { deleteRecipient, readInlineRecipient, readRecipient, REGISTRATION_RECIPIENT_PREFIX } from "@/server/auth/registrationState";
import { errors as joseErrors } from "jose";

export interface DispatchEnvironment extends ChallengeEnvironment {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  FILES: R2Bucket;
}

interface OutboxRow {
  id: string;
  user_id: string | null;
  recipient_email: string;
  template_key: string;
  idempotency_key: string;
  attempts: number;
  expires_at: string | null;
  consumed_at: string | null;
  is_latest: number | null;
}

const subjects: Record<ChallengePurpose, string> = {
  REGISTRATION_VERIFICATION: "Verify your TernSkool email",
  PASSWORD_RESET: "Your TernSkool password reset code",
  EMAIL_CHANGE: "Confirm your new TernSkool email",
};

function isPurpose(value: string): value is ChallengePurpose {
  return value === "REGISTRATION_VERIFICATION"
    || value === "PASSWORD_RESET"
    || value === "EMAIL_CHANGE";
}

async function deliver(environment: DispatchEnvironment, row: OutboxRow): Promise<{ id: string | null; error: string | null }> {
  if (!environment.RESEND_API_KEY || !environment.RESEND_FROM_EMAIL) {
    return { id: null, error: "NOT_CONFIGURED" };
  }
  let subject: string;
  let text: string;
  if (isPurpose(row.template_key)) {
    subject = subjects[row.template_key];
    const code = await deriveCode(environment, row.id);
    text = `Your verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`;
  } else if (row.template_key === "PASSWORD_CHANGED_NOTICE") {
    subject = "Your TernSkool password was changed";
    text = "Your TernSkool password was changed. If this was not you, contact your coordinator immediately.";
  } else {
    return { id: null, error: "INVALID_TEMPLATE" };
  }
  let response: Response;
  let recipient = row.recipient_email;
  if (row.template_key === "REGISTRATION_VERIFICATION"
    && (recipient.startsWith(REGISTRATION_RECIPIENT_PREFIX) || recipient.startsWith("encrypted:"))) {
    try {
      const decrypted = recipient.startsWith("encrypted:")
        ? await readInlineRecipient(environment, recipient)
        : await readRecipient(environment, recipient);
      if (!decrypted) return { id: null, error: "RECIPIENT_NOT_FOUND" };
      recipient = decrypted;
    } catch (error) {
      return { id: null, error: error instanceof joseErrors.JOSEError ? "INVALID_RECIPIENT" : "RECIPIENT_STORAGE_ERROR" };
    }
  }
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: `Bearer ${environment.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": row.idempotency_key,
      },
      body: JSON.stringify({ from: environment.RESEND_FROM_EMAIL, to: [recipient], subject, text }),
    });
  } catch {
    return { id: null, error: "NETWORK_ERROR" };
  }
  if (!response.ok) {
    if (response.status === 403 && environment.RESEND_FROM_EMAIL.toLowerCase().includes("onboarding@resend.dev")) {
      try {
        const body: unknown = await response.json();
        if (body && typeof body === "object" && "message" in body && typeof body.message === "string"
          && body.message.toLowerCase().includes("you can only send testing emails to your own email address")) {
          return { id: null, error: "RESEND_TEST_RECIPIENT_RESTRICTED" };
        }
      } catch {
        return { id: null, error: "HTTP_403" };
      }
    }
    return { id: null, error: `HTTP_${response.status}` };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { id: null, error: "INVALID_PROVIDER_RESPONSE" };
  }
  if (!data || typeof data !== "object" || !("id" in data) || typeof data.id !== "string" || !data.id) {
    return { id: null, error: "INVALID_PROVIDER_RESPONSE" };
  }
  return { id: data.id, error: null };
}

export async function processOutbox(environment: DispatchEnvironment, onlyId?: string): Promise<void> {
  const now = new Date().toISOString();
  const rows = await environment.DB.prepare(`
    SELECT o.id, o.user_id, o.recipient_email, o.template_key, o.idempotency_key, o.attempts,
      c.expires_at, c.consumed_at,
      (c.id = (SELECT id FROM email_challenges WHERE email = c.email AND purpose = c.purpose ORDER BY created_at DESC, rowid DESC LIMIT 1)) AS is_latest
    FROM email_outbox o LEFT JOIN email_challenges c ON c.id = o.id
    WHERE o.status IN ('PENDING', 'FAILED', 'PROCESSING') AND o.attempts < 5
      AND o.next_attempt_at <= ? AND (? IS NULL OR o.id = ?)
    ORDER BY o.created_at LIMIT 20
  `).bind(now, onlyId ?? null, onlyId ?? null).all<OutboxRow>();
  for (const row of rows.results) {
    const lease = new Date(Date.now() + 120_000).toISOString();
    const claimed = await environment.DB.prepare(`
      UPDATE email_outbox SET status = 'PROCESSING', next_attempt_at = ?, updated_at = ?
      WHERE id = ? AND status IN ('PENDING', 'FAILED', 'PROCESSING') AND next_attempt_at <= ? AND attempts < 5
    `).bind(lease, now, row.id, now).run();
    if (claimed.meta.changes !== 1) continue;
    if (isPurpose(row.template_key) && (!row.expires_at || row.expires_at <= now || row.consumed_at || !row.is_latest)) {
      const cancelled = await environment.DB.prepare(`
        UPDATE email_outbox SET status = 'CANCELLED', updated_at = ?,
          recipient_email = CASE WHEN recipient_email LIKE 'registration-recipients/%' OR recipient_email LIKE 'encrypted:%'
            THEN (SELECT email FROM email_challenges WHERE id = email_outbox.id) ELSE recipient_email END
        WHERE id = ? AND next_attempt_at = ?
      `)
        .bind(now, row.id, lease).run();
      if (cancelled.meta.changes === 1 && row.recipient_email.startsWith(REGISTRATION_RECIPIENT_PREFIX)) {
        await deleteRecipient(environment, row.recipient_email);
      }
      continue;
    }
    const result = await deliver(environment, row);
    const finished = new Date();
    const at = finished.toISOString();
    const retryAt = new Date(finished.getTime() + 60_000).toISOString();
    const updated = await environment.DB.batch([
      environment.DB.prepare(`
        UPDATE email_outbox SET status = ?, attempts = attempts + 1, next_attempt_at = ?, last_failure_code = ?,
          sent_at = ?, updated_at = ?,
          recipient_email = CASE WHEN (recipient_email LIKE 'registration-recipients/%' OR recipient_email LIKE 'encrypted:%')
            AND (? IS NOT NULL OR attempts + 1 >= 5)
            THEN (SELECT email FROM email_challenges WHERE id = email_outbox.id) ELSE recipient_email END
        WHERE id = ? AND status = 'PROCESSING' AND next_attempt_at = ?
      `).bind(result.id ? "SENT" : "FAILED", result.id ? null : retryAt, result.error, result.id ? at : null, at,
        result.id, row.id, lease),
      environment.DB.prepare(`
        INSERT INTO email_delivery_logs (id, user_id, outbox_id, provider_message_id, template_key, status, sent_at, failure_code, created_at)
        SELECT ?, user_id, id, ?, template_key, ?, ?, ?, ? FROM email_outbox
        WHERE id = ? AND updated_at = ? AND status = ? AND changes() = 1
      `).bind(crypto.randomUUID(), result.id, result.id ? "SENT" : "FAILED", result.id ? at : null,
        result.error, at, row.id, at, result.id ? "SENT" : "FAILED"),
    ]);
    if (updated[0].meta.changes === 1 && (result.id || row.attempts + 1 >= 5)
      && row.recipient_email.startsWith(REGISTRATION_RECIPIENT_PREFIX)) {
      await deleteRecipient(environment, row.recipient_email);
    }
    if (result.error) {
      console.error(JSON.stringify({ event: "email_delivery_failed", outboxId: row.id, failureCode: result.error }));
    }
  }
}

