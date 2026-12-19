import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { createLocalBindings } from "./helpers/local-d1";
import { requireInstructorClassroom, requireInstructorClassroomAccess, requireInstructorMembership, requireInternMembership } from "../src/server/dal/access";
import {
  addClassroomInstructor,
  listClassroomInstructors,
  removeClassroomInstructor,
  respondToClassroomInstructorInvitation,
  transferClassroomOwnership,
  updateClassroomInstructorPermission,
} from "../src/server/classrooms/co-instructors";
import { listInstructorClassrooms } from "../src/server/classrooms/service";
import { requireActor, requireRole, resolveSession, SESSION_AUDIENCE, SESSION_COOKIE_NAME, SESSION_ISSUER } from "../src/server/auth/session";
import { handleApi, success } from "../src/server/http";
import { enforceRateLimit } from "../src/server/rateLimit";

const secret = "local-worker-session-secret-with-at-least-thirty-two-characters";
const createdAt = "2026-01-05T00:00:00.000Z";
let platform: Awaited<ReturnType<typeof createLocalBindings>>;
let dispose: (() => Promise<void>) | undefined;

async function insertUser(id: string, role: "INTERN" | "INSTRUCTOR", email: string) {
  await platform.env.DB.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role,
      email_verified_at, status, created_at, updated_at
    ) VALUES (?, 'Test', 'User', ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(id, email, email.toLowerCase(), role, createdAt, createdAt, createdAt).run();
  if (role === "INTERN") {
    await platform.env.DB.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)")
      .bind(id, id === "intern-one" ? "01001" : "01002").run();
  } else {
    await platform.env.DB.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(id).run();
  }
}

async function createSession(userId: string, sessionId: string, jti: string, dbExpiry?: string, jwtExpiry?: number) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiry = jwtExpiry ?? nowSeconds + 300;
  const token = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(jti)
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expiry)
    .sign(new TextEncoder().encode(secret));
  const jtiHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jti));
  const hashedIdentifier = Array.from(new Uint8Array(jtiHash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const issuedAt = new Date(nowSeconds * 1000).toISOString();
  const expiresAt = dbExpiry ?? new Date(expiry * 1000).toISOString();
  await platform.env.DB.prepare(`
    INSERT INTO auth_sessions (id, user_id, jti_hash, issued_at, last_seen_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(sessionId, userId, hashedIdentifier, issuedAt, issuedAt, expiresAt).run();
  return token;
}

describe("session, access control, and rate-limit foundations", () => {
  beforeAll(async () => {
    platform = await createLocalBindings();
    dispose = platform.dispose;
    await insertUser("intern-one", "INTERN", "intern-one@example.invalid");
    await insertUser("intern-two", "INTERN", "intern-two@example.invalid");
    await insertUser("instructor-one", "INSTRUCTOR", "instructor-one@example.invalid");
    await insertUser("instructor-two", "INSTRUCTOR", "instructor-two@example.invalid");

    await platform.env.DB.prepare(`
      INSERT INTO classrooms (id, instructor_user_id, name, target_minutes, semester, academic_year, invite_code, status, created_at, updated_at)
      VALUES ('class-one', 'instructor-one', 'Class One', 6000, 'First', '2026', 'CLASS01', 'ACTIVE', ?, ?),
             ('class-two', 'instructor-two', 'Class Two', 6000, 'First', '2026', 'CLASS02', 'ACTIVE', ?, ?)
    `).bind(createdAt, createdAt, createdAt, createdAt).run();
    await platform.env.DB.prepare(`
      INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at)
      VALUES ('membership-one', 'class-one', 'intern-one', 'ACTIVE', ?),
             ('membership-two', 'class-two', 'intern-two', 'ACTIVE', ?)
    `).bind(createdAt, createdAt).run();
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("resolves only signed, active, unexpired D1 sessions", async () => {
    const sessionEnvironment = { DB: platform.env.DB, SESSION_JWT_SECRET: secret };
    const token = await createSession("intern-one", "session-one", "jti-one");
    await platform.env.DB.prepare("UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?")
      .bind(createdAt, "session-one").run();
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${token}`, sessionEnvironment)).resolves.toMatchObject({
      userId: "intern-one",
      role: "INTERN",
      identity: { internCode: "01001" },
    });
    const lastSeen = await platform.env.DB.prepare("SELECT last_seen_at FROM auth_sessions WHERE id = ?")
      .bind("session-one").first<{ last_seen_at: string }>();
    expect(lastSeen?.last_seen_at).toBe(createdAt);
    await expect(resolveSession(null, sessionEnvironment)).resolves.toBeNull();
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=not-a-jwt`, sessionEnvironment)).resolves.toBeNull();

    const expiredDatabaseSession = await createSession(
      "intern-one",
      "session-db-expired",
      "jti-db-expired",
      new Date(Date.now() - 60_000).toISOString(),
    );
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${expiredDatabaseSession}`, sessionEnvironment)).resolves.toBeNull();

    const expiredToken = await createSession(
      "intern-one",
      "session-expired",
      "jti-expired",
      new Date(Date.now() - 60_000).toISOString(),
      Math.floor(Date.now() / 1000) - 60,
    );
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${expiredToken}`, sessionEnvironment)).resolves.toBeNull();

    const revokedToken = await createSession("intern-one", "session-revoked", "jti-revoked");
    await platform.env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE id = 'session-revoked'")
      .bind(new Date().toISOString()).run();
    await expect(resolveSession(`${SESSION_COOKIE_NAME}=${revokedToken}`, sessionEnvironment)).resolves.toBeNull();
  });

  it("requires authentication and the requested role", () => {
    expect(() => requireActor(null)).toThrowError(expect.objectContaining({ status: 401 }));
    expect(() => requireRole({
      userId: "intern-one",
      sessionId: "session-one",
      jti: "jti-one",
      sessionExpiresAt: "2026-01-05T00:00:00.000Z",
      role: "INTERN",
      identity: { id: "intern-one", firstName: "Test", lastName: "User", role: "INTERN" },
    }, "INSTRUCTOR"))
      .toThrowError(expect.objectContaining({ status: 403 }));
  });

  it("scopes classroom and membership queries to the actor in D1", async () => {
    const instructor = {
      userId: "instructor-one",
      sessionId: "session-instructor-one",
      jti: "jti-instructor-one",
      sessionExpiresAt: "2026-01-05T00:00:00.000Z",
      role: "INSTRUCTOR" as const,
      identity: { id: "instructor-one", firstName: "Test", lastName: "User", role: "INSTRUCTOR" as const },
    };
    const otherInstructor = { ...instructor, userId: "instructor-two", identity: { ...instructor.identity, id: "instructor-two" } };
    const intern = {
      userId: "intern-one",
      sessionId: "session-intern-one",
      jti: "jti-intern-one",
      sessionExpiresAt: "2026-01-05T00:00:00.000Z",
      role: "INTERN" as const,
      identity: { id: "intern-one", firstName: "Test", lastName: "User", role: "INTERN" as const },
    };
    const otherIntern = { ...intern, userId: "intern-two", identity: { ...intern.identity, id: "intern-two" } };

    await expect(requireInstructorClassroom(platform.env.DB, instructor, "class-one")).resolves.toMatchObject({ id: "class-one" });
    await expect(requireInstructorClassroom(platform.env.DB, otherInstructor, "class-one"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(requireInternMembership(platform.env.DB, intern, "membership-one")).resolves.toMatchObject({ id: "membership-one" });
    await expect(requireInternMembership(platform.env.DB, otherIntern, "membership-one"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(requireInstructorMembership(platform.env.DB, instructor, "membership-two"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("grants access only after invitation acceptance and enforces View Only versus Edit review rights", async () => {
    const owner = {
      userId: "instructor-one", sessionId: "owner-session", jti: "owner-jti",
      sessionExpiresAt: "2099-01-05T00:00:00.000Z", role: "INSTRUCTOR" as const,
      identity: { id: "instructor-one", firstName: "Test", lastName: "Owner", role: "INSTRUCTOR" as const },
    };
    const invitee = {
      ...owner, userId: "instructor-two", sessionId: "invitee-session", jti: "invitee-jti",
      identity: { id: "instructor-two", firstName: "Test", lastName: "Invitee", role: "INSTRUCTOR" as const },
    };
    await expect(addClassroomInstructor(platform.env.DB, "class-one", owner.userId, "intern-one@example.invalid", "EDIT"))
      .rejects.toMatchObject({ status: 404, code: "INSTRUCTOR_NOT_FOUND" });
    const invitation = await addClassroomInstructor(platform.env.DB, "class-one", owner.userId, "instructor-two@example.invalid", "VIEW_ONLY", createdAt);
    const assignmentId = invitation.id;
    const addedAudit = await platform.env.DB.prepare(`SELECT COUNT(*) AS total FROM audit_logs
      WHERE action = 'CLASSROOM_INSTRUCTOR_ADDED' AND entity_id = 'class-one'`).first<{ total: number }>();
    expect(addedAudit?.total).toBe(1);

    const invitationList = await listInstructorClassrooms(platform.env.DB, invitee);
    expect(invitationList.find((classroom) => classroom.id === "class-one")).toMatchObject({
      accessType: "ASSIGNED", invitationStatus: "PENDING", assignmentId,
    });

    await expect(requireInstructorClassroomAccess(platform.env.DB, invitee, "class-one"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await respondToClassroomInstructorInvitation(platform.env.DB, "class-one", assignmentId, invitee, "ACCEPT");
    await expect(requireInstructorClassroomAccess(platform.env.DB, invitee, "class-one"))
      .resolves.toBe("VIEW_ONLY");
    await expect(requireInstructorClassroomAccess(platform.env.DB, invitee, "class-one", "REVIEW"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    await updateClassroomInstructorPermission(platform.env.DB, "class-one", assignmentId, owner.userId, "EDIT");
    await expect(requireInstructorClassroomAccess(platform.env.DB, invitee, "class-one", "REVIEW"))
      .resolves.toBe("EDIT");
    const changedAudit = await platform.env.DB.prepare(`SELECT COUNT(*) AS total FROM audit_logs
      WHERE action = 'CLASSROOM_INSTRUCTOR_PERMISSION_CHANGED' AND entity_id = 'class-one'`).first<{ total: number }>();
    expect(changedAudit?.total).toBe(1);
    await removeClassroomInstructor(platform.env.DB, "class-one", assignmentId, owner.userId, createdAt);
    await expect(requireInstructorClassroomAccess(platform.env.DB, invitee, "class-one"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const removedAudit = await platform.env.DB.prepare(`SELECT COUNT(*) AS total FROM audit_logs
      WHERE action = 'CLASSROOM_INSTRUCTOR_REMOVED' AND entity_id = 'class-one'`).first<{ total: number }>();
    expect(removedAudit?.total).toBe(1);

    await insertUser("instructor-three", "INSTRUCTOR", "instructor-three@example.invalid");
    const rejectedAssignmentId = crypto.randomUUID();
    await platform.env.DB.prepare(`INSERT INTO classroom_instructors
      (id, classroom_id, instructor_user_id, permission, status, added_by_user_id, created_at, updated_at)
      VALUES (?, 'class-one', 'instructor-three', 'VIEW_ONLY', 'PENDING', 'instructor-one', ?, ?)`)
      .bind(rejectedAssignmentId, createdAt, createdAt).run();
    await respondToClassroomInstructorInvitation(platform.env.DB, "class-one", rejectedAssignmentId, {
      ...invitee, userId: "instructor-three", identity: { ...invitee.identity, id: "instructor-three" },
    }, "REJECT");
    const rejectionAudit = await platform.env.DB.prepare(`SELECT COUNT(*) AS total FROM audit_logs
      WHERE action = 'CLASSROOM_INSTRUCTOR_INVITATION_REJECTED' AND entity_id = 'class-one'`).first<{ total: number }>();
    expect(rejectionAudit?.total).toBe(1);
  });

  it("transfers ownership to an accepted Co-Instructor and retains the former owner as Edit", async () => {
    const owner = {
      userId: "instructor-one",
      sessionId: "owner-session",
      jti: "owner-jti",
      sessionExpiresAt: "2099-01-05T00:00:00.000Z",
      role: "INSTRUCTOR" as const,
      identity: { id: "instructor-one", firstName: "Test", lastName: "Owner", role: "INSTRUCTOR" as const },
    };
    const newOwner = {
      ...owner,
      userId: "instructor-two",
      sessionId: "new-owner-session",
      jti: "new-owner-jti",
      identity: { id: "instructor-two", firstName: "Test", lastName: "New Owner", role: "INSTRUCTOR" as const },
    };
    await platform.env.DB.prepare(`
      INSERT INTO classrooms (
        id, instructor_user_id, name, target_minutes, semester, academic_year,
        invite_code, status, created_at, updated_at
      ) VALUES ('class-transfer', 'instructor-one', 'Transfer Class', 6000, 'First', '2026', 'TRANSFER01', 'ACTIVE', ?, ?)
    `).bind(createdAt, createdAt).run();
    const invitation = await addClassroomInstructor(
      platform.env.DB,
      "class-transfer",
      owner.userId,
      "instructor-two@example.invalid",
      "VIEW_ONLY",
      createdAt,
    );
    await expect(transferClassroomOwnership(
      platform.env.DB,
      "class-transfer",
      invitation.id,
      owner,
      createdAt,
    )).rejects.toMatchObject({ status: 409, code: "OWNERSHIP_TRANSFER_TARGET_INVALID" });

    await respondToClassroomInstructorInvitation(
      platform.env.DB,
      "class-transfer",
      invitation.id,
      newOwner,
      "ACCEPT",
      createdAt,
    );
    await expect(transferClassroomOwnership(
      platform.env.DB,
      "class-transfer",
      invitation.id,
      newOwner,
      createdAt,
    )).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    await expect(transferClassroomOwnership(
      platform.env.DB,
      "class-transfer",
      invitation.id,
      owner,
      createdAt,
    )).resolves.toMatchObject({
      previousOwnerUserId: owner.userId,
      newOwnerUserId: newOwner.userId,
      formerOwnerPermission: "EDIT",
    });
    await expect(requireInstructorClassroomAccess(platform.env.DB, newOwner, "class-transfer"))
      .resolves.toBe("OWNER");
    await expect(requireInstructorClassroomAccess(platform.env.DB, owner, "class-transfer"))
      .resolves.toBe("EDIT");
    await expect(listClassroomInstructors(platform.env.DB, "class-transfer", owner.userId))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(listClassroomInstructors(platform.env.DB, "class-transfer", newOwner.userId))
      .resolves.toEqual([expect.objectContaining({
        instructorUserId: owner.userId,
        permission: "EDIT",
        status: "ACCEPTED",
      })]);

    const audit = await platform.env.DB.prepare(`
      SELECT actor_user_id AS actorUserId, metadata
      FROM audit_logs
      WHERE entity_id = 'class-transfer' AND action = 'CLASSROOM_OWNERSHIP_TRANSFERRED'
      LIMIT 1
    `).first<{ actorUserId: string; metadata: string }>();
    expect(audit?.actorUserId).toBe(owner.userId);
    expect(JSON.parse(audit?.metadata ?? "{}")).toMatchObject({
      previousOwnerUserId: owner.userId,
      newOwnerUserId: newOwner.userId,
      formerOwnerPermission: "EDIT",
    });

    await platform.env.DB.prepare("UPDATE classrooms SET status = 'ARCHIVED', archived_at = ? WHERE id = 'class-transfer'")
      .bind(createdAt).run();
    const formerOwnerAssignment = await platform.env.DB.prepare(`
      SELECT id FROM classroom_instructors
      WHERE classroom_id = 'class-transfer' AND instructor_user_id = ?
    `).bind(owner.userId).first<{ id: string }>();
    if (!formerOwnerAssignment) throw new Error("The former owner's Co-Instructor access was not retained.");
    await expect(transferClassroomOwnership(
      platform.env.DB,
      "class-transfer",
      formerOwnerAssignment.id,
      newOwner,
      createdAt,
    )).rejects.toMatchObject({ status: 409, code: "CLASSROOM_ARCHIVED" });
  });

  it("maps Cloudflare rate-limit rejections to a safe 429 envelope", async () => {
    const request = new Request("https://ternskool.example/api/v1/auth/login", {
      headers: { "cf-connecting-ip": "192.0.2.45", "x-request-id": "rate-limit-test" },
    });
    const scope = `login-test-${crypto.randomUUID()}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      await enforceRateLimit(request, platform.env.AUTH_RATE_LIMITER, scope);
    }

    const response = await handleApi(request, async () => {
      await enforceRateLimit(request, platform.env.AUTH_RATE_LIMITER, scope);
      return success(request, { status: "accepted" });
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." },
      requestId: "rate-limit-test",
    });
  });

  it("isolates authenticated rate limits for users behind the same IP", async () => {
    const request = new Request("https://ternskool.example/api/v1/intern/attendance/time-in", {
      headers: { "cf-connecting-ip": "192.0.2.46" },
    });
    const scope = `attendance-test-${crypto.randomUUID()}`;

    for (let attempt = 0; attempt < 5; attempt++) {
      await enforceRateLimit(request, platform.env.AUTH_RATE_LIMITER, scope, "intern-one");
    }
    await enforceRateLimit(request, platform.env.AUTH_RATE_LIMITER, scope, "intern-two");

    await expect(
      enforceRateLimit(request, platform.env.AUTH_RATE_LIMITER, scope, "intern-one"),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });
  });
});
