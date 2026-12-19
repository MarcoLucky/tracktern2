import { CompactEncrypt, compactDecrypt, errors } from "jose";
import { z } from "zod";
import { RequestError } from "@/server/http";
import { registrationEmailKey, type ChallengeEnvironment } from "@/server/auth/challenges";

const pendingSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  email: z.string().email().max(254),
  passwordHash: z.string().min(1),
  role: z.enum(["INTERN", "INSTRUCTOR"]),
  challengeId: z.string().uuid(),
  expiresAt: z.number().int(),
  legacyUserId: z.string().uuid().optional(),
}).strict();

export type PendingRegistration = z.infer<typeof pendingSchema>;
export const REGISTRATION_COOKIE = "ternskool_registration";
export const REGISTRATION_RECIPIENT_PREFIX = "registration-recipients/";
const PENDING_REGISTRATION_PREFIX = "pending-registrations/";
const encoder = new TextEncoder();

async function encryptionKey(environment: ChallengeEnvironment): Promise<Uint8Array> {
  if (!environment.OTP_HMAC_SECRET || environment.OTP_HMAC_SECRET.length < 32) {
    throw new Error("OTP signing is not configured.");
  }
  return new Uint8Array(await crypto.subtle.digest(
    "SHA-256", encoder.encode(`ternskool:registration:encryption:${environment.OTP_HMAC_SECRET}`),
  ));
}

async function encrypt(environment: ChallengeEnvironment, value: string, type: string): Promise<string> {
  return new CompactEncrypt(encoder.encode(value))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", typ: type })
    .encrypt(await encryptionKey(environment));
}

async function decrypt(environment: ChallengeEnvironment, value: string, type: string): Promise<string> {
  const { plaintext, protectedHeader } = await compactDecrypt(value, await encryptionKey(environment));
  if (protectedHeader.typ !== type) throw new errors.JOSEError("Unexpected registration token type");
  return new TextDecoder().decode(plaintext);
}

export async function storeRecipient(
  environment: ChallengeEnvironment & { FILES: R2Bucket }, email: string,
): Promise<string> {
  const key = `${REGISTRATION_RECIPIENT_PREFIX}${crypto.randomUUID()}`;
  await environment.FILES.put(key, await encrypt(environment, email, "registration-recipient"));
  return key;
}

export async function readRecipient(
  environment: ChallengeEnvironment & { FILES: R2Bucket }, key: string,
): Promise<string | null> {
  const object = await environment.FILES.get(key);
  return object ? decrypt(environment, await object.text(), "registration-recipient") : null;
}

export async function readInlineRecipient(environment: ChallengeEnvironment, value: string): Promise<string> {
  return decrypt(environment, value.slice("encrypted:".length), "registration-recipient");
}

async function pendingKey(environment: ChallengeEnvironment, email: string): Promise<string> {
  return `${PENDING_REGISTRATION_PREFIX}${await registrationEmailKey(environment, email)}`;
}

export async function storePendingRegistration(
  environment: ChallengeEnvironment & { FILES: R2Bucket }, pending: PendingRegistration,
): Promise<void> {
  await environment.FILES.put(
    await pendingKey(environment, pending.email),
    await encrypt(environment, JSON.stringify(pending), "pending-registration"),
  );
}

export async function readPendingRegistration(
  environment: ChallengeEnvironment & { FILES: R2Bucket }, email: string,
): Promise<PendingRegistration | null> {
  const object = await environment.FILES.get(await pendingKey(environment, email));
  if (!object) return null;
  const parsed = pendingSchema.safeParse(JSON.parse(await decrypt(environment, await object.text(), "pending-registration")));
  if (!parsed.success) throw new Error("Stored registration is invalid.");
  return parsed.data.expiresAt > Date.now() ? parsed.data : null;
}

export async function deletePendingRegistration(
  environment: ChallengeEnvironment & { FILES: R2Bucket }, pending: PendingRegistration,
): Promise<void> {
  const key = await pendingKey(environment, pending.email);
  const current = await readPendingRegistration(environment, pending.email);
  if (current?.challengeId === pending.challengeId) await deleteRecipient(environment, key);
}

export async function deleteRecipient(environment: { FILES: R2Bucket }, key: string): Promise<void> {
  try {
    await environment.FILES.delete(key);
  } catch {
    console.error(JSON.stringify({ event: "registration_recipient_cleanup_failed" }));
  }
}

async function cleanupExpiredObjects(environment: { FILES: R2Bucket }, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await environment.FILES.list({ prefix, cursor, limit: 1000 });
    const expired = page.objects.filter((object) => object.uploaded.getTime() < Date.now() - 3_600_000);
    for (const object of expired) await deleteRecipient(environment, object.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

export async function cleanupExpiredRecipients(environment: { FILES: R2Bucket }): Promise<void> {
  await cleanupExpiredObjects(environment, REGISTRATION_RECIPIENT_PREFIX);
  await cleanupExpiredObjects(environment, PENDING_REGISTRATION_PREFIX);
}

export async function registrationCookie(
  environment: ChallengeEnvironment & { APP_ENV?: string }, pending: PendingRegistration,
): Promise<string> {
  const token = await encrypt(environment, JSON.stringify(pending), "pending-registration");
  const maxAge = Math.max(0, Math.floor((pending.expiresAt - Date.now()) / 1000));
  return `${REGISTRATION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${environment.APP_ENV === "local" ? "" : "; Secure"}`;
}

export function clearRegistrationCookie(environment: { APP_ENV?: string }): string {
  return `${REGISTRATION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${environment.APP_ENV === "local" ? "" : "; Secure"}`;
}

export async function readRegistrationCookie(
  environment: ChallengeEnvironment, cookieHeader: string | null,
): Promise<PendingRegistration> {
  const token = cookieHeader?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${REGISTRATION_COOKIE}=`))?.slice(REGISTRATION_COOKIE.length + 1);
  if (token) {
    try {
      const parsed = pendingSchema.safeParse(JSON.parse(await decrypt(environment, token, "pending-registration")));
      if (parsed.success && parsed.data.expiresAt > Date.now()) return parsed.data;
    } catch (error) {
      if (!(error instanceof errors.JOSEError) && !(error instanceof SyntaxError)) throw error;
    }
  }
  throw new RequestError(400, "REGISTRATION_EXPIRED", "Your registration has expired. Please register again.");
}
