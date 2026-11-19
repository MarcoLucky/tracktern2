import { z } from "zod";
import { RequestError } from "@/server/http";
import { hashPassword } from "@/server/auth/password";
import { createChallenge, registrationEmailKey, type ChallengeEnvironment } from "@/server/auth/challenges";
import { deleteRecipient, storePendingRegistration, storeRecipient, type PendingRegistration } from "@/server/auth/registrationState";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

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

export function isWeakPassword(value: string): boolean {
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
export type RegistrationEnvironment = ChallengeEnvironment & { FILES: R2Bucket };
export type InternIdGenerator = () => string;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function duplicateEmailError(): RequestError {
  return new RequestError(
    409,
    "EMAIL_ALREADY_REGISTERED",
    "An account with this email already exists.",
    { email: "An account with this email already exists." },
  );
}

export async function emailExists(environment: RegistrationEnvironment, normalizedEmail: string): Promise<boolean> {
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
): Promise<PendingRegistration> {
  return beginRegistration(environment, input, "INTERN");
}

export async function createInstructorAccount(
  environment: RegistrationEnvironment,
  input: RegistrationInput,
): Promise<PendingRegistration> {
  return beginRegistration(environment, input, "INSTRUCTOR");
}

async function beginRegistration(
  environment: RegistrationEnvironment, input: RegistrationInput, role: PendingRegistration["role"],
): Promise<PendingRegistration> {
  if (await emailExists(environment, normalizeEmail(input.email))) throw duplicateEmailError();
  const passwordHash = await hashPassword(input.password);
  const recipientKey = await storeRecipient(environment, input.email);
  let result: Awaited<ReturnType<typeof createChallenge>>;
  try {
    result = await createChallenge(environment, {
      userId: null,
      email: await registrationEmailKey(environment, input.email),
      purpose: "REGISTRATION_VERIFICATION",
      encryptedRecipient: recipientKey,
    });
  } catch (error) {
    await deleteRecipient(environment, recipientKey);
    throw error;
  }
  if (!result.challengeId) {
    await deleteRecipient(environment, recipientKey);
    throw new RequestError(429, "OTP_RATE_LIMITED", "Please wait before requesting another code.", undefined, { "Retry-After": "60" });
  }
  const pending: PendingRegistration = {
    firstName: input.firstName, lastName: input.lastName, email: input.email, passwordHash,
    role, challengeId: result.challengeId, expiresAt: Date.now() + 3_600_000,
  };
  try {
    await storePendingRegistration(environment, pending);
  } catch (error) {
    await environment.DB.prepare(`
      UPDATE email_outbox SET status = 'CANCELLED', updated_at = ?
      WHERE id = ? AND status = 'PENDING'
    `).bind(new Date().toISOString(), pending.challengeId).run();
    await deleteRecipient(environment, recipientKey);
    throw error;
  }
  return pending;
}
