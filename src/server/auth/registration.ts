import { z } from "zod";
import { RequestError } from "@/server/http";
import { hashPassword } from "@/server/auth/password";

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const MAX_INTERN_ID_ATTEMPTS = 5;

const commonPasswords = new Set([
  "password1234",
  "password12345",
  "qwerty123456",
  "123456789012",
  "1234567890",
  "letmein123456",
  "welcome12345",
  "admin1234567",
  "iloveyou1234",
  "tracktern123",
]);

function isWeakPassword(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return commonPasswords.has(normalized)
    || /^(password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|tracktern)[\d!@#$%_-]*$/.test(normalized)
    || /^(.)\1{11,}$/.test(normalized)
    || /^(?:0123456789|1234567890|0987654321|qwertyuiop)+$/.test(normalized);
}

export const registrationInputSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100, "First name is too long."),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100, "Last name is too long."),
  email: z.string().trim().max(254, "Email is too long.").email("Enter a valid email address."),
  password: z.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
    .max(MAX_PASSWORD_LENGTH, `Use no more than ${MAX_PASSWORD_LENGTH} characters.`),
  confirmPassword: z.string().min(1, "Confirm your password."),
}).strict().superRefine((input, context) => {
  if (input.password.length >= MIN_PASSWORD_LENGTH && input.password.length <= MAX_PASSWORD_LENGTH && isWeakPassword(input.password)) {
    context.addIssue({ code: "custom", path: ["password"], message: "Choose a less common password." });
  }
  if (input.password !== input.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
  }
});

export type RegistrationInput = z.infer<typeof registrationInputSchema>;
export type RegistrationEnvironment = { DB: D1Database };
export type InternIdGenerator = () => string;

export interface InternRegistrationResult {
  role: "INTERN";
  internCode: string;
}

export interface InstructorRegistrationResult {
  role: "INSTRUCTOR";
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function duplicateEmailError(): RequestError {
  return new RequestError(
    409,
    "EMAIL_ALREADY_REGISTERED",
    "An account with this email already exists.",
    { email: "An account with this email already exists." },
  );
}

async function emailExists(environment: RegistrationEnvironment, normalizedEmail: string): Promise<boolean> {
  const existing = await environment.DB.prepare(
    "SELECT id FROM users WHERE normalized_email = ? LIMIT 1",
  ).bind(normalizedEmail).first<{ id: string }>();
  return existing !== null;
}

export function generateInternCode(): string {
  const value = new Uint32Array(1);
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / 99_999) * 99_999;
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return String((value[0] % 99_999) + 1).padStart(5, "0");
}

export async function createInternAccount(
  environment: RegistrationEnvironment,
  input: RegistrationInput,
  generateCode: InternIdGenerator = generateInternCode,
): Promise<InternRegistrationResult> {
  let stage = "database_setup";
  try {
    const normalizedEmail = normalizeEmail(input.email);
    stage = "email_check";
    if (await emailExists(environment, normalizedEmail)) throw duplicateEmailError();

    stage = "password_hash";
    const passwordHash = await hashPassword(input.password);
    const userId = crypto.randomUUID();
    const auditId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    for (let attempt = 0; attempt < MAX_INTERN_ID_ATTEMPTS; attempt++) {
      const internCode = generateCode();
      const user = {
        id: userId,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        normalizedEmail,
        passwordHash,
        role: "INTERN" as const,
        emailVerifiedAt: null,
        status: "ACTIVE" as const,
        createdAt,
        updatedAt: createdAt,
      };

      stage = "d1_batch";
      try {
        await environment.DB.batch([
          environment.DB.prepare(`
            INSERT INTO users (
              id, first_name, last_name, email, normalized_email, password_hash,
              role, email_verified_at, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(
            user.id,
            user.firstName,
            user.lastName,
            user.email,
            user.normalizedEmail,
            user.passwordHash,
            user.role,
            user.emailVerifiedAt,
            user.status,
            user.createdAt,
            user.updatedAt,
          ),
          environment.DB.prepare(`
            INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)
          `).bind(userId, internCode),
          environment.DB.prepare(`
            INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).bind(auditId, userId, "ACCOUNT_REGISTERED", "USER", userId, JSON.stringify({ role: "INTERN" }), createdAt),
        ]);
        return { role: "INTERN", internCode };
      } catch (error) {
        if (await emailExists(environment, normalizedEmail)) throw duplicateEmailError();
        const existingCode = await environment.DB.prepare(
          "SELECT user_id FROM intern_profiles WHERE intern_code = ? LIMIT 1",
        ).bind(internCode).first<{ user_id: string }>();
        if (existingCode !== null) continue;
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
  } catch (error) {
    if (!(error instanceof RequestError)) {
      console.error(JSON.stringify({
        event: "registration_failed",
        role: "INTERN",
        stage,
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
    throw error;
  }
}

export async function createInstructorAccount(
  environment: RegistrationEnvironment,
  input: RegistrationInput,
): Promise<InstructorRegistrationResult> {
  let stage = "database_setup";
  try {
    const normalizedEmail = normalizeEmail(input.email);
    stage = "email_check";
    if (await emailExists(environment, normalizedEmail)) throw duplicateEmailError();

    const userId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    stage = "password_hash";
    const passwordHash = await hashPassword(input.password);

    stage = "d1_batch";
    try {
      await environment.DB.batch([
        environment.DB.prepare(`
          INSERT INTO users (
            id, first_name, last_name, email, normalized_email, password_hash,
            role, email_verified_at, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          userId,
          input.firstName,
          input.lastName,
          input.email,
          normalizedEmail,
          passwordHash,
          "INSTRUCTOR",
          null,
          "ACTIVE",
          createdAt,
          createdAt,
        ),
        environment.DB.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId),
        environment.DB.prepare(`
          INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          userId,
          "ACCOUNT_REGISTERED",
          "USER",
          userId,
          JSON.stringify({ role: "INSTRUCTOR" }),
          createdAt,
        ),
      ]);
    } catch (error) {
      if (await emailExists(environment, normalizedEmail)) throw duplicateEmailError();
      throw error;
    }
  } catch (error) {
    if (!(error instanceof RequestError)) {
      console.error(JSON.stringify({
        event: "registration_failed",
        role: "INSTRUCTOR",
        stage,
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
    throw error;
  }

  return { role: "INSTRUCTOR" };
}
