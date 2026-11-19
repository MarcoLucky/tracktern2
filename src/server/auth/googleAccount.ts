import { generateInternCode } from "@/server/auth/registration";
import { RequestError } from "@/server/http";
import type { AccountRole, IdentityDto } from "@/shared/api";

export interface VerifiedGoogleIdentity {
  subject: string;
  email: string;
  firstName: string;
  lastName: string;
}

export class GoogleAccountError extends Error {
  constructor(public readonly code: "account_link_conflict" | "account_unavailable" | "account_not_registered") {
    super(code);
    this.name = "GoogleAccountError";
  }
}

async function findGoogleAccount(environment: { DB: D1Database }, subject: string): Promise<IdentityDto | null> {
  const row = await environment.DB.prepare(`
    SELECT users.id, users.first_name, users.last_name, users.role, users.status, intern_profiles.intern_code
    FROM oauth_accounts
    INNER JOIN users ON users.id = oauth_accounts.user_id
    LEFT JOIN intern_profiles ON intern_profiles.user_id = users.id
    WHERE oauth_accounts.provider = 'GOOGLE' AND oauth_accounts.provider_account_id = ?
    LIMIT 1
  `).bind(subject).first<{
    id: string;
    first_name: string;
    last_name: string;
    role: string;
    status: string;
    intern_code: string | null;
  }>();
  if (!row) return null;
  if (row.status !== "ACTIVE" || (row.role !== "INTERN" && row.role !== "INSTRUCTOR")) {
    throw new GoogleAccountError("account_unavailable");
  }
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    ...(row.role === "INTERN" && row.intern_code ? { internCode: row.intern_code } : {}),
  };
}

export async function resolveGoogleSignInAccount(
  environment: { DB: D1Database },
  identity: VerifiedGoogleIdentity,
): Promise<IdentityDto> {
  const account = await findGoogleAccount(environment, identity.subject);
  if (account) return account;
  if (await emailExists(environment, identity.email.trim().toLowerCase())) throw accountConflict();
  throw new GoogleAccountError("account_not_registered");
}

async function emailExists(environment: { DB: D1Database }, email: string): Promise<boolean> {
  return (await environment.DB.prepare(
    "SELECT id FROM users WHERE normalized_email = ? LIMIT 1",
  ).bind(email).first<{ id: string }>()) !== null;
}

function accountConflict(): GoogleAccountError {
  return new GoogleAccountError("account_link_conflict");
}

export async function resolveGoogleAccount(
  environment: { DB: D1Database },
  identity: VerifiedGoogleIdentity,
  selectedRole: AccountRole,
): Promise<IdentityDto> {
  const existing = await findGoogleAccount(environment, identity.subject);
  if (existing) return existing;

  const normalizedEmail = identity.email.trim().toLowerCase();
  if (await emailExists(environment, normalizedEmail)) throw accountConflict();

  const createdAt = new Date().toISOString();
  const userId = crypto.randomUUID();

  for (let attempt = 0; attempt < (selectedRole === "INTERN" ? 5 : 1); attempt++) {
    const internCode = selectedRole === "INTERN" ? generateInternCode() : null;
    try {
      const statements = [
        environment.DB.prepare(`
          INSERT INTO users (
            id, first_name, last_name, email, normalized_email, password_hash,
            role, email_verified_at, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'ACTIVE', ?, ?)
        `).bind(
          userId,
          identity.firstName,
          identity.lastName,
          identity.email,
          normalizedEmail,
          selectedRole,
          createdAt,
          createdAt,
          createdAt,
        ),
      ];

      if (selectedRole === "INTERN" && internCode) {
        statements.push(environment.DB.prepare(
          "INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)",
        ).bind(userId, internCode));
      } else {
        statements.push(environment.DB.prepare(
          "INSERT INTO instructor_profiles (user_id) VALUES (?)",
        ).bind(userId));
      }

      statements.push(
        environment.DB.prepare(`
          INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, provider_email, linked_at)
          VALUES (?, ?, 'GOOGLE', ?, ?, ?)
        `).bind(crypto.randomUUID(), userId, identity.subject, identity.email, createdAt),
        environment.DB.prepare(`
          INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
          VALUES (?, ?, 'ACCOUNT_REGISTERED', 'USER', ?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          userId,
          userId,
          JSON.stringify({ role: selectedRole, provider: "GOOGLE" }),
          createdAt,
        ),
      );

      await environment.DB.batch(statements);
      return {
        id: userId,
        firstName: identity.firstName,
        lastName: identity.lastName,
        role: selectedRole,
        ...(internCode ? { internCode } : {}),
      };
    } catch (error) {
      const linkedAccount = await findGoogleAccount(environment, identity.subject);
      if (linkedAccount) return linkedAccount;
      if (await emailExists(environment, normalizedEmail)) throw accountConflict();
      if (internCode) {
        const code = await environment.DB.prepare(
          "SELECT user_id FROM intern_profiles WHERE intern_code = ? LIMIT 1",
        ).bind(internCode).first<{ user_id: string }>();
        if (code) continue;
      }
      throw error;
    }
  }

  throw new RequestError(
    503,
    "INTERN_ID_ALLOCATION_FAILED",
    "We couldn't assign an Intern ID right now. Please try again.",
    undefined,
    { "Retry-After": "5" },
  );
}
