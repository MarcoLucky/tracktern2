import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createInstructorAccount, createInternAccount, registrationInputSchema } from "../src/server/auth/registration";
import { createLocalBindings } from "./helpers/local-d1";

const createdAt = "2026-01-05T00:00:00.000Z";
let platform: Awaited<ReturnType<typeof createLocalBindings>>;
let dispose: (() => Promise<void>) | undefined;

function rawInput(overrides: Record<string, unknown> = {}) {
  return {
    firstName: "  Morgan ",
    lastName: " Lee  ",
    email: "morgan.lee@example.invalid",
    password: "A careful password 48!",
    confirmPassword: "A careful password 48!",
    ...overrides,
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return registrationInputSchema.parse(rawInput(overrides));
}

async function passwordHashMatches(password: string, encodedHash: string): Promise<boolean> {
  const [algorithm, iterationCount, saltHex, hashHex] = encodedHash.split("$");
  if (algorithm !== "pbkdf2-sha256" || !iterationCount || !saltHex || !hashHex) return false;
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const hash = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt,
    iterations: Number(iterationCount),
  }, key, hashHex.length * 4);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("") === hashHex;
}

async function seedInternCode(userId: string, internCode: string) {
  const email = `${userId}@example.invalid`;
  await platform.env.DB.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role,
      email_verified_at, status, created_at, updated_at
    ) VALUES (?, 'Existing', 'Intern', ?, ?, 'INTERN', NULL, 'ACTIVE', ?, ?)
  `).bind(userId, email, email, createdAt, createdAt).run();
  await platform.env.DB.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)")
    .bind(userId, internCode).run();
}

describe("public account registration", () => {
  beforeAll(async () => {
    platform = await createLocalBindings();
    dispose = platform.dispose;
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("creates an active Intern with one hashed-password profile, unique-format ID, and audit event", async () => {
    const result = await createInternAccount(platform.env, input({
      email: "  Morgan.Lee@Example.Invalid ",
    }));
    expect(result).toEqual({ role: "INTERN" });

    const user = await platform.env.DB.prepare(`
      SELECT id, first_name, last_name, email, normalized_email, password_hash,
        role, email_verified_at, status
      FROM users WHERE normalized_email = ?
    `).bind("morgan.lee@example.invalid").first<Record<string, unknown>>();
    expect(user).toMatchObject({
      first_name: "Morgan",
      last_name: "Lee",
      email: "Morgan.Lee@Example.Invalid",
      normalized_email: "morgan.lee@example.invalid",
      role: "INTERN",
      email_verified_at: null,
      status: "ACTIVE",
    });
    expect(typeof user?.password_hash).toBe("string");
    expect(String(user?.password_hash)).toMatch(/^pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
    expect(String(user?.password_hash)).not.toContain("A careful password 48!");
    await expect(passwordHashMatches("A careful password 48!", String(user?.password_hash))).resolves.toBe(true);
    await expect(passwordHashMatches("A different password 48!", String(user?.password_hash))).resolves.toBe(false);

    const profile = await platform.env.DB.prepare("SELECT user_id, intern_code FROM intern_profiles WHERE user_id = ?")
      .bind(user?.id).first<Record<string, unknown>>();
    expect(profile?.user_id).toBe(user?.id);
    expect(profile?.intern_code).toMatch(/^(?!00000)\d{5}$/);

    const audit = await platform.env.DB.prepare("SELECT action, entity_type, entity_id, metadata FROM audit_logs WHERE entity_id = ?")
      .bind(user?.id).first<Record<string, unknown>>();
    expect(audit).toMatchObject({ action: "ACCOUNT_REGISTERED", entity_type: "USER", entity_id: user?.id });
    expect(JSON.parse(String(audit?.metadata))).toEqual({ role: "INTERN" });
  });

  it("creates an active Instructor profile without an Intern ID", async () => {
    const email = "instructor-registration@example.invalid";
    const result = await createInstructorAccount(platform.env, input({
      email,
    }));
    expect(result).toEqual({ role: "INSTRUCTOR" });
    expect("internCode" in result).toBe(false);

    const user = await platform.env.DB.prepare(`
      SELECT id, role, email_verified_at, status
      FROM users WHERE normalized_email = ?
    `).bind(email).first<Record<string, unknown>>();
    expect(user).toMatchObject({ role: "INSTRUCTOR", email_verified_at: null, status: "ACTIVE" });
    expect(await platform.env.DB.prepare("SELECT user_id FROM instructor_profiles WHERE user_id = ?")
      .bind(user?.id).first<Record<string, unknown>>()).toEqual({ user_id: user?.id });
    expect(await platform.env.DB.prepare("SELECT user_id FROM intern_profiles WHERE user_id = ?")
      .bind(user?.id).first()).toBeNull();
  });

  it("rejects weak passwords, mismatched confirmations, and mass-assigned fields", () => {
    expect(registrationInputSchema.safeParse(rawInput({
      password: "Password12345",
      confirmPassword: "Password12345",
    })).success).toBe(false);
    expect(registrationInputSchema.safeParse(rawInput({
      password: "A careful password 48!",
      confirmPassword: "A different password 48!",
    })).success).toBe(false);
    expect(registrationInputSchema.safeParse({
      ...rawInput(),
      role: "INSTRUCTOR",
      id: "forged-user-id",
      status: "ACTIVE",
    }).success).toBe(false);
  });

  it("rejects duplicate normalized emails across account types", async () => {
    await createInternAccount(platform.env, input({ email: "dupe@example.invalid" }));
    await expect(createInstructorAccount(platform.env, input({ email: "  DUPE@Example.Invalid " })))
      .rejects.toMatchObject({ status: 409, code: "EMAIL_ALREADY_REGISTERED" });

    const count = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE normalized_email = ?")
      .bind("dupe@example.invalid").first<{ count: number }>();
    expect(count?.count).toBe(1);
  });

  it("keeps concurrent duplicate registration atomic", async () => {
    const email = "concurrent@example.invalid";
    const results = await Promise.allSettled([
      createInternAccount(platform.env, input({ email })),
      createInstructorAccount(platform.env, input({ email })),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const user = await platform.env.DB.prepare(`
      SELECT id, role FROM users WHERE normalized_email = ?
    `).bind(email).first<{ id: string; role: string }>();
    expect(user).not.toBeNull();
    expect(await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ?")
      .bind(user?.id).first<{ count: number }>()).toMatchObject({ count: 1 });
    const internCount = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM intern_profiles WHERE user_id = ?")
      .bind(user?.id).first<{ count: number }>();
    const instructorCount = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM instructor_profiles WHERE user_id = ?")
      .bind(user?.id).first<{ count: number }>();
    expect((internCount?.count ?? 0) + (instructorCount?.count ?? 0)).toBe(1);
  });

  it("retries an Intern ID collision without leaving a partial account", async () => {
    await seedInternCode("occupied-intern", "00123");
    const candidates = ["00123", "00124"];
    const result = await createInternAccount(
      platform.env,
      input({ email: "collision@example.invalid" }),
      () => candidates.shift() ?? "00125",
    );
    expect(result).toEqual({ role: "INTERN" });
    const userCount = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE normalized_email = ?")
      .bind("collision@example.invalid").first<{ count: number }>();
    expect(userCount?.count).toBe(1);
    const profile = await platform.env.DB.prepare(`
      SELECT intern_code FROM intern_profiles
      WHERE user_id = (SELECT id FROM users WHERE normalized_email = ?)
    `).bind("collision@example.invalid").first<{ intern_code: string }>();
    expect(profile?.intern_code).toBe("00124");
  });

  it("returns a safe retryable error after bounded Intern ID allocation attempts", async () => {
    const occupiedCodes = ["00201", "00202", "00203", "00204", "00205"];
    for (let index = 0; index < occupiedCodes.length; index++) {
      await seedInternCode(`occupied-${index}`, occupiedCodes[index]);
    }

    await expect(createInternAccount(
      platform.env,
      input({ email: "exhausted@example.invalid" }),
      () => occupiedCodes.shift() ?? "00201",
    )).rejects.toMatchObject({
      status: 503,
      code: "INTERN_ID_ALLOCATION_FAILED",
      headers: { "Retry-After": "5" },
    });

    const count = await platform.env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE normalized_email = ?")
      .bind("exhausted@example.invalid").first<{ count: number }>();
    expect(count?.count).toBe(0);
  });
});
