import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import { authenticatePassword } from "../src/server/auth/login";
import { hashPassword } from "../src/server/auth/password";
import {
  createSession,
  resolveSession,
  revokeSession,
  rotateSession,
  SESSION_COOKIE_NAME,
  sessionCookie,
} from "../src/server/auth/session";

const password = "A sufficiently long test password";
const sessionSecret = "local-worker-session-secret-with-at-least-thirty-two-characters";
let platform: Awaited<ReturnType<typeof createLocalBindings>>;
let dispose: (() => Promise<void>) | undefined;

describe("password login and session lifecycle", () => {
  beforeAll(async () => {
    platform = await createLocalBindings();
    dispose = platform.dispose;
    const passwordHash = await hashPassword(password);
    await platform.env.DB.batch([
      platform.env.DB.prepare(`
        INSERT INTO users (
          id, first_name, last_name, email, normalized_email, password_hash,
          role, email_verified_at, status, created_at, updated_at
        ) VALUES ('login-intern', 'Jamie', 'Intern', 'jamie@example.invalid', 'jamie@example.invalid', ?, 'INTERN', NULL, 'ACTIVE', ?, ?)
      `).bind(passwordHash, new Date().toISOString(), new Date().toISOString()),
      platform.env.DB.prepare(`
        INSERT INTO intern_profiles (user_id, intern_code) VALUES ('login-intern', '01234')
      `),
      platform.env.DB.prepare(`
        INSERT INTO users (
          id, first_name, last_name, email, normalized_email, password_hash,
          role, email_verified_at, status, created_at, updated_at
        ) VALUES ('login-instructor', 'Taylor', 'Instructor', 'taylor@example.invalid', 'taylor@example.invalid', ?, 'INSTRUCTOR', NULL, 'ACTIVE', ?, ?)
      `).bind(passwordHash, new Date().toISOString(), new Date().toISOString()),
      platform.env.DB.prepare(`
        INSERT INTO instructor_profiles (user_id) VALUES ('login-instructor')
      `),
    ]);
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("authenticates normalized email for both roles and returns only the account identity", async () => {
    await expect(authenticatePassword(platform.env.DB, "  JAMIE@Example.Invalid ", password)).resolves.toEqual({
      id: "login-intern",
      firstName: "Jamie",
      lastName: "Intern",
      role: "INTERN",
      internCode: "01234",
    });
    await expect(authenticatePassword(platform.env.DB, "taylor@example.invalid", password)).resolves.toEqual({
      id: "login-instructor",
      firstName: "Taylor",
      lastName: "Instructor",
      role: "INSTRUCTOR",
    });
  });

  it("uses the same credential failure for an unknown email and a wrong password", async () => {
    const expectedError = { status: 401, code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." };
    await expect(authenticatePassword(platform.env.DB, "missing@example.invalid", password))
      .rejects.toMatchObject(expectedError);
    await expect(authenticatePassword(platform.env.DB, "jamie@example.invalid", "incorrect password"))
      .rejects.toMatchObject(expectedError);
  });

  it("rotates the D1 token identifier, rejects the old token, and revokes logout", async () => {
    const environment = {
      DB: platform.env.DB,
      SESSION_JWT_SECRET: sessionSecret,
      APP_ENV: "production",
    };
    const issued = await createSession("login-intern", environment, "test browser");
    const initialCookie = `${SESSION_COOKIE_NAME}=${issued.token}`;
    const actor = await resolveSession(initialCookie, environment);
    expect(actor?.role).toBe("INTERN");
    expect(sessionCookie(issued.token, issued.expiresAt, environment)).toContain("HttpOnly; SameSite=Lax");
    expect(sessionCookie(issued.token, issued.expiresAt, environment)).toContain("; Secure");
    if (!actor) throw new Error("Expected a valid session.");

    const rotated = await rotateSession(actor, environment);
    expect(rotated).not.toBeNull();
    await expect(resolveSession(initialCookie, environment)).resolves.toBeNull();
    if (!rotated) throw new Error("Expected session rotation to succeed.");

    const rotatedActor = await resolveSession(`${SESSION_COOKIE_NAME}=${rotated.token}`, environment);
    expect(rotatedActor?.role).toBe("INTERN");
    if (!rotatedActor) throw new Error("Expected the rotated session to be valid.");
    await revokeSession(rotatedActor, environment);
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${rotated.token}`, environment)).resolves.toBeNull();
  });
});
