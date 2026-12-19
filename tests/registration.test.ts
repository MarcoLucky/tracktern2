import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createInstructorAccount, createInternAccount, registrationInputSchema } from "../src/server/auth/registration";
import { beginLegacyVerification, confirmRegistrationVerification, resendRegistrationVerification } from "../src/server/auth/emailVerification";
import { createChallenge, deriveCode, registrationEmailKey } from "../src/server/auth/challenges";
import { hashPassword } from "../src/server/auth/password";
import { resumePendingRegistration } from "../src/server/auth/login";
import { appendSetCookie, resolveSession, SESSION_COOKIE_NAME, sessionCookie } from "../src/server/auth/session";
import { clearRegistrationCookie, readPendingRegistration, readRegistrationCookie, registrationCookie, storePendingRegistration } from "../src/server/auth/registrationState";
import { createLocalBindings } from "./helpers/local-d1";

let platform: Awaited<ReturnType<typeof createLocalBindings>>;
function environment() {
  return { DB: platform.env.DB, FILES: platform.env.FILES, OTP_HMAC_SECRET: "test-otp-secret-not-used-outside-tests-123456",
    SESSION_JWT_SECRET: "test-session-secret-not-used-outside-tests-123456", APP_ENV: "local" };
}
function input(email: string) {
  return registrationInputSchema.parse({
    firstName: " Morgan ", lastName: " Lee ", email,
    password: "A careful password 48!", confirmPassword: "A careful password 48!",
  });
}
async function seedInternCode(userId: string, internCode: string) {
  const email = `${userId}@example.invalid`;
  const now = new Date().toISOString();
  await platform.env.DB.prepare(`
    INSERT INTO users (id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at)
    VALUES (?, 'Existing', 'Intern', ?, ?, 'INTERN', 'ACTIVE', ?, ?)
  `).bind(userId, email, email, now, now).run();
  await platform.env.DB.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)").bind(userId, internCode).run();
}

describe("public account registration", () => {
  beforeAll(async () => { platform = await createLocalBindings(); }, 30_000);
  afterAll(async () => { await platform.dispose(); });

  it.each(["INTERN", "INSTRUCTOR"] as const)("creates a %s account only after verification", async (role) => {
    const email = `new-${role.toLowerCase()}@example.invalid`;
    const pending = role === "INTERN"
      ? await createInternAccount(environment(), input(email))
      : await createInstructorAccount(environment(), input(email));
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(email).first()).toBeNull();
    const challenge = await platform.env.DB.prepare("SELECT * FROM email_challenges WHERE id = ?")
      .bind(pending.challengeId).first();
    const outbox = await platform.env.DB.prepare("SELECT * FROM email_outbox WHERE id = ?")
      .bind(pending.challengeId).first();
    expect(JSON.stringify({ challenge, outbox })).not.toContain(email);
    expect(JSON.stringify({ challenge, outbox })).not.toContain("A careful password 48!");
    const cookie = await registrationCookie(environment(), pending);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).not.toContain(email);
    expect(cookie).not.toContain(pending.passwordHash);
    const restored = await readRegistrationCookie(environment(), cookie);
    expect(restored).toEqual(pending);
    const code = await deriveCode(environment(), pending.challengeId);
    await expect(confirmRegistrationVerification(environment(), restored, "00000000" === code ? "00000001" : "00000000"))
      .rejects.toMatchObject({ code: "OTP_INVALID" });
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(email).first()).toBeNull();
    const issued = await confirmRegistrationVerification(environment(), restored, code);
    expect(issued.role).toBe(role);
    expect(await resolveSession(`${SESSION_COOKIE_NAME}=${issued.token}`, environment())).toMatchObject({ role });
    const response = appendSetCookie(
      appendSetCookie(new Response(), sessionCookie(issued.token, issued.expiresAt, environment())),
      clearRegistrationCookie(environment()),
    );
    const cookies = response.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies.find((value) => value.startsWith(`${SESSION_COOKIE_NAME}=`))).toContain("HttpOnly; SameSite=Lax");
    expect(cookies.find((value) => value.startsWith("ternskool_registration="))).toContain("Max-Age=0");
    const user = await platform.env.DB.prepare("SELECT id, role, status, email_verified_at, password_hash FROM users WHERE normalized_email = ?")
      .bind(email).first<{ id: string; role: string; status: string; email_verified_at: string; password_hash: string }>();
    expect(user).toMatchObject({ role, status: "ACTIVE" });
    expect(user?.email_verified_at).toBeTruthy();
    expect(user?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    const profileTable = role === "INTERN" ? "intern_profiles" : "instructor_profiles";
    expect(await platform.env.DB.prepare(`SELECT user_id FROM ${profileTable} WHERE user_id = ?`).bind(user?.id).first())
      .toEqual({ user_id: user?.id });
    await expect(confirmRegistrationVerification(environment(), restored, code)).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("rejects a missing, expired or tampered registration cookie", async () => {
    const pending = await createInstructorAccount(environment(), input("cookie@example.invalid"));
    const cookie = await registrationCookie(environment(), pending);
    await expect(readRegistrationCookie(environment(), null)).rejects.toMatchObject({ code: "REGISTRATION_EXPIRED" });
    await expect(readRegistrationCookie(environment(), cookie.replace("ternskool_registration=", "ternskool_registration=x")))
      .rejects.toMatchObject({ code: "REGISTRATION_EXPIRED" });
    const expired = await registrationCookie(environment(), { ...pending, expiresAt: Date.now() - 1000 });
    await expect(readRegistrationCookie(environment(), expired)).rejects.toMatchObject({ code: "REGISTRATION_EXPIRED" });
  });

  it("invalidates old codes after resend and enforces the cooldown", async () => {
    const pending = await createInternAccount(environment(), input("resend-registration@example.invalid"));
    const oldCode = await deriveCode(environment(), pending.challengeId);
    await expect(resendRegistrationVerification(environment(), pending)).rejects.toMatchObject({ code: "OTP_RATE_LIMITED" });
    await platform.env.DB.prepare("UPDATE email_challenges SET created_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 61_000).toISOString(), pending.challengeId).run();
    const updated = await resendRegistrationVerification(environment(), pending);
    expect(await resumePendingRegistration(environment(), null, pending.email, "A careful password 48!"))
      .toEqual(updated);
    await expect(confirmRegistrationVerification(environment(), pending, oldCode)).rejects.toMatchObject({ code: "OTP_INVALID" });
    await confirmRegistrationVerification(environment(), updated, await deriveCode(environment(), updated.challengeId));
  });

  it.each(["INTERN", "INSTRUCTOR"] as const)("resumes a %s registration only with matching credentials", async (role) => {
    const email = `resume-${role.toLowerCase()}@example.invalid`;
    const pending = role === "INTERN"
      ? await createInternAccount(environment(), input(email))
      : await createInstructorAccount(environment(), input(email));
    const key = `pending-registrations/${await registrationEmailKey(environment(), email)}`;
    const object = await platform.env.FILES.get(key);
    expect(object).not.toBeNull();
    const encrypted = await object?.text();
    expect(encrypted).not.toContain(email);
    expect(encrypted).not.toContain(pending.passwordHash);
    const stored = await readPendingRegistration(environment(), email);
    expect(stored).toEqual(pending);
    expect(await resumePendingRegistration(environment(), null, email.toUpperCase(), "A careful password 48!")).toEqual(pending);
    expect(await resumePendingRegistration(environment(), null, email, "wrong password")).toBeNull();
    expect(await resumePendingRegistration(environment(), null, "other@example.invalid", "A careful password 48!")).toBeNull();
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(email).first()).toBeNull();
    await confirmRegistrationVerification(environment(), pending, await deriveCode(environment(), pending.challengeId));
    expect(await readPendingRegistration(environment(), email)).toBeNull();
    expect(await resumePendingRegistration(environment(), null, email, "A careful password 48!")).toBeNull();
  });

  it("uses an existing cookie for registrations created before resumable storage", async () => {
    const pending = await createInternAccount(environment(), input("existing-cookie@example.invalid"));
    await platform.env.FILES.delete(`pending-registrations/${await registrationEmailKey(environment(), pending.email)}`);
    const cookie = await registrationCookie(environment(), pending);
    expect(await resumePendingRegistration(environment(), cookie, pending.email, "A careful password 48!")).toEqual(pending);
    expect(await resumePendingRegistration(environment(), cookie, pending.email, "wrong password")).toBeNull();
    await storePendingRegistration(environment(), { ...pending, expiresAt: Date.now() - 1000 });
    expect(await resumePendingRegistration(environment(), null, pending.email, "A careful password 48!")).toBeNull();
  });
  it("rejects expired and over-attempted codes without creating accounts", async () => {
    const expired = await createInternAccount(environment(), input("expired-registration@example.invalid"));
    await platform.env.DB.prepare("UPDATE email_challenges SET expires_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), expired.challengeId).run();
    await expect(confirmRegistrationVerification(environment(), expired, await deriveCode(environment(), expired.challengeId)))
      .rejects.toMatchObject({ code: "OTP_INVALID" });
    const attempted = await createInstructorAccount(environment(), input("attempted-registration@example.invalid"));
    const code = await deriveCode(environment(), attempted.challengeId);
    const incorrect = code === "00000000" ? "00000001" : "00000000";
    for (let i = 0; i < 5; i++) {
      await expect(confirmRegistrationVerification(environment(), attempted, incorrect)).rejects.toMatchObject({ code: "OTP_INVALID" });
    }
    await expect(confirmRegistrationVerification(environment(), attempted, code)).rejects.toMatchObject({ code: "OTP_INVALID" });
    const count = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE normalized_email IN (?, ?)")
      .bind(expired.email, attempted.email).first();
    expect(count).toEqual({ count: 0 });
  });

  it("allows pre-existing pending accounts to verify after proving their password", async () => {
    const email = "legacy-pending@example.invalid";
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const hash = await hashPassword("A careful password 48!");
    await platform.env.DB.prepare(`
      INSERT INTO users (id, first_name, last_name, email, normalized_email, password_hash, role, status, created_at, updated_at)
      VALUES (?, 'Legacy', 'User', ?, ?, ?, 'INSTRUCTOR', 'PENDING_VERIFICATION', ?, ?)
    `).bind(userId, email, email, hash, now, now).run();
    await platform.env.DB.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
    const challenge = await createChallenge(environment(), { userId, email, purpose: "REGISTRATION_VERIFICATION" });
    await expect(beginLegacyVerification(environment(), email, "wrong password")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    const pending = await beginLegacyVerification(environment(), email, "A careful password 48!");
    expect(pending.challengeId).toBe(challenge.challengeId);
    const issued = await confirmRegistrationVerification(environment(), pending, await deriveCode(environment(), pending.challengeId));
    expect(await resolveSession(`${SESSION_COOKIE_NAME}=${issued.token}`, environment())).toMatchObject({ userId, role: "INSTRUCTOR" });
    expect(await platform.env.DB.prepare("SELECT status FROM users WHERE id = ?").bind(userId).first()).toEqual({ status: "ACTIVE" });
  });

  it("rejects concurrent verification replays and duplicate registered emails", async () => {
    const email = "concurrent-registration@example.invalid";
    const pending = await createInternAccount(environment(), input(email));
    const code = await deriveCode(environment(), pending.challengeId);
    const results = await Promise.allSettled([
      confirmRegistrationVerification(environment(), pending, code),
      confirmRegistrationVerification(environment(), pending, code),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await platform.env.DB.prepare(`
      SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id = (SELECT id FROM users WHERE normalized_email = ?)
    `).bind(email).first()).toEqual({ count: 1 });
    await expect(createInstructorAccount(environment(), input(email.toUpperCase())))
      .rejects.toMatchObject({ code: "EMAIL_ALREADY_REGISTERED" });
  });

  it("does not consume a valid code if session signing is unavailable", async () => {
    const pending = await createInternAccount(environment(), input("session-unavailable@example.invalid"));
    const code = await deriveCode(environment(), pending.challengeId);
    await expect(confirmRegistrationVerification({ ...environment(), SESSION_JWT_SECRET: undefined }, pending, code))
      .rejects.toThrow("Session signing is not configured.");
    expect(await platform.env.DB.prepare("SELECT consumed_at FROM email_challenges WHERE id = ?")
      .bind(pending.challengeId).first()).toEqual({ consumed_at: null });
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(pending.email).first()).toBeNull();
    const issued = await confirmRegistrationVerification(environment(), pending, code);
    expect(await resolveSession(`${SESSION_COOKIE_NAME}=${issued.token}`, environment())).toMatchObject({ role: "INTERN" });
  });

  it("retries Intern ID collisions after verification without partial accounts", async () => {
    await seedInternCode("occupied-intern", "00123");
    const pending = await createInternAccount(environment(), input("collision@example.invalid"));
    const candidates = ["00123", "00124"];
    await confirmRegistrationVerification(environment(), pending, await deriveCode(environment(), pending.challengeId),
      () => candidates.shift() ?? "00125");
    const profile = await platform.env.DB.prepare(`
      SELECT p.intern_code FROM intern_profiles p JOIN users u ON u.id = p.user_id WHERE u.normalized_email = ?
    `).bind("collision@example.invalid").first();
    expect(profile).toEqual({ intern_code: "00124" });
  });

  it("keeps the challenge usable when Intern ID allocation is exhausted", async () => {
    await seedInternCode("occupied-exhaustion", "00201");
    const pending = await createInternAccount(environment(), input("exhausted@example.invalid"));
    const code = await deriveCode(environment(), pending.challengeId);
    await expect(confirmRegistrationVerification(environment(), pending, code, () => "00201"))
      .rejects.toMatchObject({ code: "INTERN_ID_ALLOCATION_FAILED" });
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(pending.email).first()).toBeNull();
    await confirmRegistrationVerification(environment(), pending, code, () => "00202");
    expect(await platform.env.DB.prepare("SELECT status FROM users WHERE normalized_email = ?").bind(pending.email).first())
      .toEqual({ status: "ACTIVE" });
  });

  it("rejects weak passwords, mismatched confirmations, and mass-assigned fields", () => {
    const valid = input("validation@example.invalid");
    expect(registrationInputSchema.safeParse({ ...valid, password: "Password12345", confirmPassword: "Password12345" }).success).toBe(false);
    expect(registrationInputSchema.safeParse({ ...valid, confirmPassword: "different password" }).success).toBe(false);
    expect(registrationInputSchema.safeParse({ ...valid, role: "INSTRUCTOR" }).success).toBe(false);
  });
});
