import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import { createInstructorAccount, createInternAccount, registrationInputSchema } from "../src/server/auth/registration";
import { authenticatePassword, authenticatePasswordWithProof } from "../src/server/auth/login";
import { createSession, resolveSession, SESSION_COOKIE_NAME } from "../src/server/auth/session";
import { createChallenge, deriveCode, registrationEmailKey, verifyChallenge } from "../src/server/auth/challenges";
import { confirmRegistrationVerification } from "../src/server/auth/emailVerification";
import { completePasswordReset, requestPasswordReset, verifyPasswordReset } from "../src/server/auth/passwordReset";
import { processOutbox } from "../src/server/integrations/resend";
import { handleApi, success } from "../src/server/http";

let platform: Awaited<ReturnType<typeof createLocalBindings>>;
const otpSecret = "test-otp-secret-not-used-outside-tests-123456";
const sessionSecret = "test-session-secret-not-used-outside-tests-123456";
const password = "An original secure password 48!";
const nextPassword = "A different secure password 79!";

function env() {
  return {
    DB: platform.env.DB,
    FILES: platform.env.FILES,
    OTP_HMAC_SECRET: otpSecret,
    SESSION_JWT_SECRET: sessionSecret,
    RESEND_API_KEY: "test-resend-key",
    RESEND_FROM_EMAIL: "sender@example.invalid",
  };
}

async function challenge(email: string, purpose: string) {
  const key = purpose === "REGISTRATION_VERIFICATION" ? await registrationEmailKey(env(), email) : email;
  const row = await platform.env.DB.prepare(`
    SELECT id, code_hmac FROM email_challenges WHERE email = ? AND purpose = ?
    ORDER BY created_at DESC, rowid DESC LIMIT 1
  `).bind(key, purpose).first<{ id: string; code_hmac: string }>();
  if (!row) throw new Error("Missing test challenge");
  return { ...row, code: await deriveCode(env(), row.id) };
}

async function register(email: string, role: "INTERN" | "INSTRUCTOR") {
  const input = registrationInputSchema.parse({
    email, firstName: "Test", lastName: "User", password, confirmPassword: password,
  });
  return role === "INTERN" ? createInternAccount(env(), input) : createInstructorAccount(env(), input);
}

describe("email verification and password recovery", () => {
  beforeAll(async () => { platform = await createLocalBindings(); }, 30_000);
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(async () => { await platform.dispose(); });

  it.each(["INTERN", "INSTRUCTOR"] as const)("verifies %s registration only once before login", async (role) => {
    const email = `verify-${role.toLowerCase()}@example.invalid`;
    const pending = await register(email, role);
    await expect(authenticatePassword(platform.env.DB, email, password)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    expect(current.code_hmac).not.toContain(current.code);
    await expect(verifyPasswordReset(env(), email, current.code)).rejects.toMatchObject({ code: "OTP_INVALID" });
    await confirmRegistrationVerification(env(), pending, current.code);
    await expect(authenticatePassword(platform.env.DB, email, password)).resolves.toMatchObject({ role });
    await expect(confirmRegistrationVerification(env(), pending, current.code)).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("does not partially register an account when the OTP secret is unavailable", async () => {
    const email = "missing-secret@example.invalid";
    const input = registrationInputSchema.parse({
      email, firstName: "Test", lastName: "User", password, confirmPassword: password,
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createInstructorAccount({ DB: platform.env.DB, FILES: platform.env.FILES }, input)).rejects.toThrow("OTP signing is not configured");
    expect(await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?").bind(email).first()).toBeNull();
    expect(JSON.stringify(log.mock.calls)).not.toContain(password);
  });

  it("uses indistinguishable generic request responses for registered and unknown emails", async () => {
    const handler = (email: string) => {
      const request = new Request("https://example.invalid", { headers: { "x-request-id": "fixed-test-id" } });
      return handleApi(request, async () => {
        await requestPasswordReset(env(), email);
        return success(request, { requested: true });
      });
    };
    const known = await handler("verify-intern@example.invalid");
    const unknown = await handler("unknown@example.invalid");
    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
    expect(await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM email_outbox WHERE recipient_email = ?")
      .bind("unknown@example.invalid").first()).toEqual({ count: 0 });
  });

  it("enforces cooldown, attempt limits, purpose and expiry without falling back to an older code", async () => {
    const email = "verify-intern@example.invalid";
    const first = await challenge(email, "PASSWORD_RESET");
    await Promise.all([requestPasswordReset(env(), email), requestPasswordReset(env(), email)]);
    expect(await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM email_challenges WHERE email = ? AND purpose = 'PASSWORD_RESET'")
      .bind(email).first()).toEqual({ count: 1 });
    const wrong = first.code === "00000000" ? "00000001" : "00000000";
    for (let i = 0; i < 5; i++) {
      await expect(verifyPasswordReset(env(), email, wrong)).rejects.toMatchObject({ code: "OTP_INVALID" });
    }
    await expect(verifyPasswordReset(env(), email, first.code)).rejects.toMatchObject({ code: "OTP_INVALID" });
    await platform.env.DB.prepare("UPDATE email_challenges SET created_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 61_000).toISOString(), first.id).run();
    await requestPasswordReset(env(), email);
    const second = await challenge(email, "PASSWORD_RESET");
    expect(second.id).not.toBe(first.id);
    await expect(verifyPasswordReset(env(), email, first.code)).rejects.toMatchObject({ code: "OTP_INVALID" });
    await platform.env.DB.prepare("UPDATE email_challenges SET expires_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), second.id).run();
    await expect(verifyPasswordReset(env(), email, second.code)).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("atomically resets passwords once and revokes sessions for both roles", async () => {
    for (const role of ["INTERN", "INSTRUCTOR"] as const) {
      const email = `reset-${role.toLowerCase()}@example.invalid`;
      const pending = await register(email, role);
      await confirmRegistrationVerification(env(), pending, (await challenge(email, "REGISTRATION_VERIFICATION")).code);
      const proof = await authenticatePasswordWithProof(platform.env.DB, email, password);
      const session = await createSession(proof.identity.id, env(), null, proof.passwordHash);
      await requestPasswordReset(env(), email);
      const code = (await challenge(email, "PASSWORD_RESET")).code;
      await verifyPasswordReset(env(), email, code);
      const attempts = await Promise.allSettled([
        completePasswordReset(env(), { email, code, newPassword: nextPassword }),
        completePasswordReset(env(), { email, code, newPassword: nextPassword }),
      ]);
      expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(attempts.filter((result) => result.status === "rejected")).toHaveLength(1);
      await expect(resolveSession(`${SESSION_COOKIE_NAME}=${session.token}`, env())).resolves.toBeNull();
      await expect(createSession(proof.identity.id, env(), null, proof.passwordHash)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
      await expect(authenticatePassword(platform.env.DB, email, password)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
      await expect(authenticatePassword(platform.env.DB, email, nextPassword)).resolves.toMatchObject({ role });
      await expect(completePasswordReset(env(), { email, code, newPassword: nextPassword })).rejects.toMatchObject({ code: "OTP_INVALID" });
    }
  }, 30_000);

  it("records a Resend outage and retries with the same idempotency key and code", async () => {
    const email = "delivery@example.invalid";
    await register(email, "INSTRUCTOR");
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    const queued = await platform.env.DB.prepare("SELECT recipient_email FROM email_outbox WHERE id = ?")
      .bind(current.id).first<{ recipient_email: string }>();
    if (!queued) throw new Error("Missing test outbox entry");
    const recipientKey = queued.recipient_email;
    const encryptedRecipient = await platform.env.FILES.get(recipientKey);
    expect(encryptedRecipient).not.toBeNull();
    expect(await encryptedRecipient?.text()).not.toContain(email);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const sent: { key: string | null; body: string; redirect: RequestRedirect | undefined }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      sent.push({ key: new Headers(init.headers).get("Idempotency-Key"), body: String(init.body), redirect: init.redirect });
      return sent.length === 1 ? new Response(null, { status: 503 }) : Response.json({ id: "provider-test-id" });
    }));
    await processOutbox(env(), current.id);
    expect(await platform.env.DB.prepare("SELECT status, attempts, sent_at FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "FAILED", attempts: 1, sent_at: null });
    expect(await platform.env.FILES.get(recipientKey)).not.toBeNull();
    await platform.env.DB.prepare("UPDATE email_outbox SET next_attempt_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), current.id).run();
    await processOutbox(env(), current.id);
    expect(await platform.env.DB.prepare("SELECT status, attempts FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "SENT", attempts: 2 });
    expect(sent[0].key).toBe(sent[1].key);
    expect(sent[0].body).toBe(sent[1].body);
    expect(sent[0].redirect).toBe("manual");
    expect(sent[0].body).toContain(current.code);
    expect(JSON.parse(sent[0].body).to).toEqual([email]);
    expect(await platform.env.DB.prepare("SELECT recipient_email FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ recipient_email: await registrationEmailKey(env(), email) });
    expect(await platform.env.FILES.get(recipientKey)).toBeNull();
    const databaseRows = await platform.env.DB.prepare("SELECT * FROM email_challenges WHERE id = ?").bind(current.id).first();
    expect(JSON.stringify(databaseRows)).not.toContain(current.code);
    expect(JSON.stringify(log.mock.calls)).not.toContain(current.code);
    expect(JSON.stringify(log.mock.calls)).not.toContain(otpSecret);
  });

  it("removes the encrypted recipient when a registration challenge expires", async () => {
    const email = "expired-delivery@example.invalid";
    await register(email, "INSTRUCTOR");
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    const queued = await platform.env.DB.prepare("SELECT recipient_email FROM email_outbox WHERE id = ?")
      .bind(current.id).first<{ recipient_email: string }>();
    if (!queued) throw new Error("Missing test outbox entry");
    await platform.env.DB.prepare("UPDATE email_challenges SET expires_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), current.id).run();
    await processOutbox(env(), current.id);
    expect(await platform.env.FILES.get(queued.recipient_email)).toBeNull();
    expect(await platform.env.DB.prepare("SELECT status FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "CANCELLED" });
  });

  it("does not follow a provider redirect or report it as delivered", async () => {
    const email = "redirect-response@example.invalid";
    await register(email, "INSTRUCTOR");
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { Location: "https://example.invalid/" } }));
    vi.stubGlobal("fetch", fetch);
    await processOutbox(env(), current.id);
    expect(fetch).toHaveBeenCalledOnce();
    expect(await platform.env.DB.prepare("SELECT status, last_failure_code, sent_at FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "FAILED", last_failure_code: "HTTP_302", sent_at: null });
  });

  it("records the Resend test-sender restriction without logging the recipient", async () => {
    const email = "restricted@example.invalid";
    await register(email, "INSTRUCTOR");
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      message: `You can only send testing emails to your own email address (${email}).`,
    }, { status: 403 })));
    await processOutbox({ ...env(), RESEND_FROM_EMAIL: "TernSkool <onboarding@resend.dev>" }, current.id);
    expect(await platform.env.DB.prepare("SELECT status, last_failure_code, sent_at FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "FAILED", last_failure_code: "RESEND_TEST_RECIPIENT_RESTRICTED", sent_at: null });
    expect(JSON.stringify(log.mock.calls)).not.toContain(email);
  });

  it("does not report malformed provider success as an accepted message", async () => {
    const email = "malformed-response@example.invalid";
    await register(email, "INSTRUCTOR");
    const current = await challenge(email, "REGISTRATION_VERIFICATION");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    await processOutbox(env(), current.id);
    expect(await platform.env.DB.prepare("SELECT status, last_failure_code, sent_at FROM email_outbox WHERE id = ?")
      .bind(current.id).first()).toEqual({ status: "FAILED", last_failure_code: "INVALID_PROVIDER_RESPONSE", sent_at: null });
  });

  it("requires the authenticated owner for a future email-change challenge", async () => {
    const owner = await platform.env.DB.prepare("SELECT id FROM users WHERE normalized_email = ?")
      .bind("verify-instructor@example.invalid").first<{ id: string }>();
    if (!owner) throw new Error("Missing test owner");
    const email = "new-address@example.invalid";
    const result = await createChallenge(env(), { userId: owner.id, email, purpose: "EMAIL_CHANGE" });
    if (!result.challengeId) throw new Error("Missing test challenge");
    const code = await deriveCode(env(), result.challengeId);
    await expect(verifyChallenge(env(), { email, code, purpose: "EMAIL_CHANGE", ownerUserId: "another-user" }))
      .rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(verifyChallenge(env(), { email, code, purpose: "EMAIL_CHANGE", ownerUserId: owner.id }))
      .resolves.toMatchObject({ userId: owner.id });
  });
});
