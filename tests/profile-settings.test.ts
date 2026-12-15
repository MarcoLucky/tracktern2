import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deriveCode } from "../src/server/auth/challenges";
import { hashPassword, verifyPassword } from "../src/server/auth/password";
import {
  changePassword,
  confirmEmailChange,
  emailChangeRequestSchema,
  getAccountProfile,
  instructorProfilePatchSchema,
  internProfilePatchSchema,
  passwordChangeSchema,
  requestEmailChange,
  updateAccountProfile,
} from "../src/server/profiles/service";
import {
  createSession,
  resolveSession,
  SESSION_ABSOLUTE_LIFETIME_SECONDS,
  SESSION_COOKIE_NAME,
  type AuthenticatedActor,
} from "../src/server/auth/session";
import { createLocalBindings } from "./helpers/local-d1";
import { COURSE_OPTIONS } from "../src/shared/courses";

const createdAt = "2026-11-21T00:00:00.000Z";
const otpSecret = "profile-test-otp-secret-not-used-outside-tests-123";
const sessionSecret = "profile-test-session-secret-not-used-outside-tests-123";
let platform: Awaited<ReturnType<typeof createLocalBindings>>;

function environment() {
  return {
    DB: platform.env.DB,
    OTP_HMAC_SECRET: otpSecret,
  };
}

function sessionEnvironment() {
  return {
    DB: platform.env.DB,
    SESSION_JWT_SECRET: sessionSecret,
  };
}

function actor(userId: string, role: "INTERN" | "INSTRUCTOR"): AuthenticatedActor {
  return {
    userId,
    sessionId: `session-${userId}`,
    jti: `jti-${userId}`,
    sessionExpiresAt: "2099-01-01T00:00:00.000Z",
    role,
    identity: {
      id: userId,
      firstName: "Test",
      lastName: role === "INTERN" ? "Intern" : "Instructor",
      role,
      ...(role === "INTERN" ? { internCode: "12345" } : {}),
    },
  };
}

async function insertUser(
  userId: string,
  role: "INTERN" | "INSTRUCTOR",
  email: string,
  passwordHash: string | null = null,
): Promise<void> {
  await platform.env.DB.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, password_hash, role,
      email_verified_at, status, created_at, updated_at
    ) VALUES (?, 'Test', ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(
    userId,
    role === "INTERN" ? "Intern" : "Instructor",
    email,
    email.trim().toLowerCase(),
    passwordHash,
    role,
    null,
    createdAt,
    createdAt,
  ).run();
  if (role === "INTERN") {
    const internCode = userId === "profile-intern"
      ? "12345"
      : userId === "email-intern"
        ? "67890"
        : "12346";
    await platform.env.DB.prepare(`
      INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)
    `).bind(userId, internCode).run();
  } else {
    await platform.env.DB.prepare(`
      INSERT INTO instructor_profiles (user_id) VALUES (?)
    `).bind(userId).run();
  }
}

describe("shared profile and account settings", () => {
  beforeAll(async () => {
    platform = await createLocalBindings();
    await insertUser("profile-intern", "INTERN", "profile-intern@example.invalid");
    await insertUser("profile-instructor", "INSTRUCTOR", "profile-instructor@example.invalid");
    await insertUser("email-intern", "INTERN", "email-intern@example.invalid");
    await insertUser("email-owner", "INSTRUCTOR", "email-owner@example.invalid");
    await insertUser(
      "password-intern",
      "INTERN",
      "password-intern@example.invalid",
      await hashPassword("Original secure password 48!"),
    );
  }, 30_000);

  afterAll(async () => {
    await platform.dispose();
  });

  it("returns role-specific DTOs and rejects fields outside each update allow-list", async () => {
    const intern = await getAccountProfile(environment(), actor("profile-intern", "INTERN"));
    const instructor = await getAccountProfile(environment(), actor("profile-instructor", "INSTRUCTOR"));

    expect(intern).toMatchObject({ role: "INTERN", internCode: "12345" });
    expect(instructor).toMatchObject({ role: "INSTRUCTOR" });
    expect("internCode" in instructor).toBe(false);
    expect("passwordHash" in intern).toBe(false);
    expect(() => internProfilePatchSchema.parse({ role: "INSTRUCTOR" })).toThrow();
    expect(() => internProfilePatchSchema.parse({ internCode: "99999" })).toThrow();
    expect(() => internProfilePatchSchema.parse({ course: "An unlisted course" })).toThrow();
    expect(internProfilePatchSchema.parse({ course: "BS in Computer Science (BSCS)" }).course)
      .toBe("BS in Computer Science (BSCS)");
    expect(() => instructorProfilePatchSchema.parse({ companyName: "Not allowed" })).toThrow();
  });

  it("locks course changes during an active classroom and unlocks them after leaving", async () => {
    const db = platform.env.DB;
    await db.prepare(`INSERT INTO classrooms (id, instructor_user_id, name, course, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at)
      VALUES ('profile-classroom', 'profile-instructor', 'Profile classroom', ?, 6000, 'Second Semester', '2026-2027',
      'PROFILE1', 'ACTIVE', ?, ?)`).bind(COURSE_OPTIONS[0], createdAt, createdAt).run();
    await db.prepare(`INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at)
      VALUES ('profile-membership', 'profile-classroom', 'profile-intern', 'ACTIVE', ?)`)
      .bind(createdAt).run();
    const intern = actor("profile-intern", "INTERN");
    await expect(getAccountProfile(environment(), intern)).resolves.toMatchObject({ courseLocked: true });
    await expect(updateAccountProfile(environment(), intern,
      { role: "INTERN", patch: internProfilePatchSchema.parse({ course: COURSE_OPTIONS[0] }) }, "locked-course"))
      .rejects.toMatchObject({ status: 409, code: "COURSE_LOCKED_ACTIVE_CLASSROOM" });
    await db.prepare("UPDATE classroom_memberships SET status='LEFT', ended_at=? WHERE id='profile-membership'")
      .bind(new Date().toISOString()).run();
    const updated = await updateAccountProfile(environment(), intern,
      { role: "INTERN", patch: internProfilePatchSchema.parse({ course: COURSE_OPTIONS[0] }) }, "unlocked-course");
    expect(updated).toMatchObject({ course: COURSE_OPTIONS[0], courseLocked: false });
  });

  it("expires sessions five hours after login, including older issued sessions", async () => {
    const session = await createSession("profile-intern", sessionEnvironment());
    const lifetime = Date.parse(session.expiresAt) - Date.now();
    expect(lifetime).toBeGreaterThan(0);
    expect(lifetime).toBeLessThanOrEqual(SESSION_ABSOLUTE_LIFETIME_SECONDS * 1000);
    const active = await resolveSession(`${SESSION_COOKIE_NAME}=${session.token}`, sessionEnvironment());
    expect(active?.sessionId).toBeTruthy();
    await platform.env.DB.prepare("UPDATE auth_sessions SET issued_at=? WHERE id=?")
      .bind(new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(), active!.sessionId).run();
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${session.token}`, sessionEnvironment())).resolves.toBeNull();
  });

  it("updates only the authenticated profile fields and records names, not values, in the audit log", async () => {
    const patch = internProfilePatchSchema.parse({
      firstName: "Updated",
      contactNumber: "09170000000",
      companyName: "Example Company",
    });
    const updated = await updateAccountProfile(
      environment(),
      actor("profile-intern", "INTERN"),
      { role: "INTERN", patch },
      "profile-test-request",
    );

    expect(updated).toMatchObject({
      firstName: "Updated",
      contactNumber: "09170000000",
      companyName: "Example Company",
      internCode: "12345",
    });
    const audit = await platform.env.DB.prepare(`
      SELECT action, metadata FROM audit_logs WHERE entity_id = 'profile-intern'
      ORDER BY created_at DESC LIMIT 1
    `).first<{ action: string; metadata: string }>();
    expect(audit?.action).toBe("PROFILE_UPDATED");
    expect(audit?.metadata).toContain("firstName");
    expect(audit?.metadata).not.toContain("Updated");
  });

  it("keeps a valid email OTP when a resend is rate-limited, then changes email only after confirmation", async () => {
    const intern = actor("email-intern", "INTERN");
    await requestEmailChange(environment(), intern, emailChangeRequestSchema.parse({
      newEmail: "New-Email@example.invalid",
    }));

    await expect(getAccountProfile(environment(), intern)).resolves.toMatchObject({
      email: "email-intern@example.invalid",
      pendingEmail: "new-email@example.invalid",
    });
    await expect(requestEmailChange(
      environment(),
      intern,
      emailChangeRequestSchema.parse({ newEmail: "new-email@example.invalid" }),
    )).rejects.toMatchObject({ status: 429, code: "OTP_RATE_LIMITED" });

    const challenge = await platform.env.DB.prepare(`
      SELECT id FROM email_challenges
      WHERE user_id = ? AND purpose = 'EMAIL_CHANGE'
      ORDER BY created_at DESC, rowid DESC LIMIT 1
    `).bind(intern.userId).first<{ id: string }>();
    if (!challenge) throw new Error("Expected an email-change challenge.");
    const code = await deriveCode(environment(), challenge.id);
    const oldSession = await createSession(intern.userId, sessionEnvironment());

    await confirmEmailChange(environment(), intern, { code }, "email-test-request");

    const user = await platform.env.DB.prepare(`
      SELECT email, normalized_email, email_verified_at
      FROM users WHERE id = ?
    `).bind(intern.userId).first<{
      email: string;
      normalized_email: string;
      email_verified_at: string | null;
    }>();
    expect(user).toMatchObject({
      email: "new-email@example.invalid",
      normalized_email: "new-email@example.invalid",
    });
    expect(user?.email_verified_at).toBeTruthy();
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${oldSession.token}`, sessionEnvironment())).resolves.toBeNull();
  });

  it("rejects an email already assigned to another account", async () => {
    await expect(requestEmailChange(
      environment(),
      actor("email-intern", "INTERN"),
      emailChangeRequestSchema.parse({ newEmail: "email-owner@example.invalid" }),
    )).rejects.toMatchObject({ status: 409, code: "EMAIL_ALREADY_REGISTERED" });
  });

  it("requires the current password, keeps its session active, revokes other sessions, and stores only a hash", async () => {
    const user = actor("password-intern", "INTERN");
    const firstSession = await createSession(user.userId, sessionEnvironment());
    const secondSession = await createSession(user.userId, sessionEnvironment());
    const currentActor = await resolveSession(`${SESSION_COOKIE_NAME}=${firstSession.token}`, sessionEnvironment());
    if (!currentActor) throw new Error("Expected the current password-change session to resolve.");
    const input = passwordChangeSchema.parse({
      currentPassword: "Original secure password 48!",
      newPassword: "A different secure password 79!",
      confirmPassword: "A different secure password 79!",
    });

    await changePassword(environment(), currentActor, input, "password-test-request");

    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${firstSession.token}`, sessionEnvironment()))
      .resolves.toMatchObject({ userId: user.userId, sessionId: currentActor.sessionId });
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${secondSession.token}`, sessionEnvironment())).resolves.toBeNull();
    const stored = await platform.env.DB.prepare(`
      SELECT password_hash FROM users WHERE id = ?
    `).bind(user.userId).first<{ password_hash: string }>();
    expect(stored?.password_hash).not.toContain(input.newPassword);
    expect(await verifyPassword(input.newPassword, stored?.password_hash ?? null)).toBe(true);
    expect(await platform.env.DB.prepare(`
      SELECT action FROM audit_logs WHERE entity_id = ? AND action = 'PASSWORD_CHANGED'
    `).bind(user.userId).first()).not.toBeNull();
  });

  it("does not revoke sessions when the current password is wrong", async () => {
    const user = actor("password-intern", "INTERN");
    const session = await createSession(user.userId, sessionEnvironment());
    const input = passwordChangeSchema.parse({
      currentPassword: "An incorrect current password",
      newPassword: "A different secure password 79!",
      confirmPassword: "A different secure password 79!",
    });

    await expect(changePassword(environment(), user, input, "wrong-password-test"))
      .rejects.toMatchObject({ status: 422, code: "VALIDATION_FAILED" });
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${session.token}`, sessionEnvironment()))
      .resolves.toMatchObject({ userId: user.userId });
  });
});
