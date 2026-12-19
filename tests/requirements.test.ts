import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  archiveInstructorRequirement,
  approveAllInstructorSubmissions,
  createInstructorRequirement,
  downloadInstructorSubmissionArchive,
  getInternRequirement,
  listInstructorRequirements,
  listInstructorSubmissions,
  listInternRequirements,
  reviewRequirementSubmission,
  submitInternRequirement,
  unsubmitInternRequirement,
  updateInstructorRequirement,
} from "../src/server/requirements/service";
import { createUploadIntent, deleteFile, downloadFile } from "../src/server/files/service";
import { secureResponse } from "../src/server/security";

const createdAt = "2026-11-19T00:00:00.000Z";
const instructorA = actor("requirements-instructor-a", "INSTRUCTOR");
const instructorB = actor("requirements-instructor-b", "INSTRUCTOR");
const internA = actor("requirements-intern-a", "INTERN");
const internB = actor("requirements-intern-b", "INTERN");
const internC = actor("requirements-intern-c", "INTERN");
let database: D1Database;
let fileBucket: R2Bucket;
let dispose: (() => Promise<void>) | undefined;

function actor(userId: string, role: "INTERN" | "INSTRUCTOR"): AuthenticatedActor {
  const [firstName, lastName] = role === "INTERN" ? ["Test", "Intern"] : ["Test", "Instructor"];
  return {
    userId,
    sessionId: `session-${userId}`,
    jti: `jti-${userId}`,
    sessionExpiresAt: "2099-01-01T00:00:00.000Z",
    role,
    identity: { id: userId, firstName, lastName, role, ...(role === "INTERN" ? { internCode: "12345" } : {}) },
  };
}

async function insertUser(userId: string, role: "INTERN" | "INSTRUCTOR", internCode?: string) {
  await database.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at
    ) VALUES (?, 'Test', ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(userId, role === "INTERN" ? "Intern" : "Instructor", `${userId}@example.invalid`, `${userId}@example.invalid`, role, createdAt, createdAt).run();
  if (role === "INTERN") {
    await database.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)")
      .bind(userId, internCode).run();
  } else {
    await database.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
  }
}

async function insertClassroom(id: string, instructorUserId: string) {
  await database.prepare(`
    INSERT INTO classrooms (
      id, instructor_user_id, name, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at, archived_at
    ) VALUES (?, ?, 'Requirement test class', 6000, 'First Semester', '2026-2027', ?, 'ACTIVE', ?, ?, NULL)
  `).bind(id, instructorUserId, `${id}-code`, createdAt, createdAt).run();
}

async function insertMembership(id: string, classroomId: string, internUserId: string) {
  await database.prepare(`
    INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at, ended_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, NULL)
  `).bind(id, classroomId, internUserId, createdAt).run();
}

async function insertFile(id: string, ownerUserId: string, parentId: string, category: string) {
  await database.prepare(`
    INSERT INTO file_assets (
      id, owner_user_id, storage_key, parent_id, original_name, mime_type,
      size_bytes, checksum, category, scan_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 64, ?, ?, 'NOT_SCANNED', ?)
  `).bind(
    id,
    ownerUserId,
    `${category.toLowerCase()}/${id}`,
    parentId,
    category === "REQUIREMENT_TEMPLATE" ? "template.pdf" : "evidence.pdf",
    "application/pdf",
    "a".repeat(64),
    category,
    createdAt,
  ).run();
}

function futureDeadline(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString();
}

describe("classroom requirements and submissions", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    fileBucket = platform.env.FILES;
    dispose = platform.dispose;
    await insertUser(instructorA.userId, "INSTRUCTOR");
    await insertUser(instructorB.userId, "INSTRUCTOR");
    await insertUser(internA.userId, "INTERN", "11111");
    await insertUser(internB.userId, "INTERN", "22222");
    await insertClassroom("requirements-class-a", instructorA.userId);
    await insertClassroom("requirements-class-b", instructorB.userId);
    await insertMembership("requirements-membership-a", "requirements-class-a", internA.userId);
    await insertMembership("requirements-membership-b", "requirements-class-b", internB.userId);
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("creates, updates, closes, reopens, and archives only for the classroom owner", async () => {
    const templateId = crypto.randomUUID();
    await insertFile(templateId, instructorA.userId, "requirements-class-a", "REQUIREMENT_TEMPLATE");
    const created = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Submit the weekly log",
      instructions: "Upload the completed log.",
      deadlineAt: futureDeadline(),
      templateFileId: templateId,
    }, "request-create");
    expect(created.status).toBe("OPEN");
    expect(created.template?.id).toBe(templateId);
    await expect(listInstructorRequirements(database, instructorB, "requirements-class-a"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const closed = await updateInstructorRequirement(database, instructorA, "requirements-class-a", created.id, {
      status: "CLOSED",
    });
    expect(closed.status).toBe("CLOSED");
    const reopened = await updateInstructorRequirement(database, instructorA, "requirements-class-a", created.id, {
      status: "OPEN",
      deadlineAt: futureDeadline(),
    });
    expect(reopened.status).toBe("OPEN");
    const archived = await archiveInstructorRequirement(database, instructorA, "requirements-class-a", created.id, "request-archive");
    expect(archived.status).toBe("ARCHIVED");
    await expect(updateInstructorRequirement(database, instructorA, "requirements-class-a", created.id, { title: "Changed" }))
      .rejects.toMatchObject({ status: 409, code: "REQUIREMENT_ARCHIVED" });
    const actions = await database.prepare(`
      SELECT action FROM audit_logs WHERE entity_type = 'REQUIREMENT' AND entity_id = ?
      ORDER BY created_at, action
    `).bind(created.id).all<{ action: string }>();
    expect(actions.results.map((row) => row.action).sort()).toEqual([
      "REQUIREMENT_ARCHIVED", "REQUIREMENT_CREATED", "REQUIREMENT_UPDATED", "REQUIREMENT_UPDATED",
    ]);
  });

  it("scopes requirement lists and details to the Intern's active classroom", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Class A requirement",
      instructions: "Private to class A.",
      deadlineAt: futureDeadline(),
    });
    expect((await listInternRequirements(database, internA)).requirements.map((item) => item.id)).toContain(requirement.id);
    expect((await listInternRequirements(database, internB)).requirements).toEqual([]);
    await expect(getInternRequirement(database, internB, requirement.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(listInternRequirements(database, instructorA))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("accepts revision requests as new versions and prevents resubmission after acceptance", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Requirement with revisions",
      instructions: "Submit evidence.",
      deadlineAt: futureDeadline(),
    });
    const firstFile = crypto.randomUUID();
    const secondFile = crypto.randomUUID();
    const thirdFile = crypto.randomUUID();
    await insertFile(firstFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await insertFile(secondFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await insertFile(thirdFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    const first = await submitInternRequirement(database, internA, requirement.id, [firstFile], "First version", "request-submit");
    expect(first.versionNo).toBe(1);
    expect(first.status).toBe("SUBMITTED");
    const instructorSubmissions = await listInstructorSubmissions(database, instructorA, requirement.id);
    expect(instructorSubmissions.requirement).toMatchObject({
      id: requirement.id,
      classroomId: "requirements-class-a",
      title: "Requirement with revisions",
      classroomStatus: "ACTIVE",
    });
    await expect(listInstructorSubmissions(database, instructorB, requirement.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await reviewRequirementSubmission(database, instructorA, first.id, "NEEDS_REVISION", "Please clarify the dates.");

    const second = await submitInternRequirement(database, internA, requirement.id, [secondFile], "Updated version");
    expect(second.versionNo).toBe(2);
    expect(second.status).toBe("SUBMITTED");
    const latestInstructorSubmissions = await listInstructorSubmissions(database, instructorA, requirement.id);
    expect(latestInstructorSubmissions.pagination.total).toBe(1);
    expect(latestInstructorSubmissions.submissions).toHaveLength(1);
    expect(latestInstructorSubmissions.submissions[0]).toMatchObject({
      id: second.id,
      versionNo: 2,
      status: "SUBMITTED",
      comment: "Updated version",
    });
    const detail = await getInternRequirement(database, internA, requirement.id);
    expect(detail.submissions.map((submission) => submission.versionNo)).toEqual([2, 1]);
    expect(detail.submissions[1].feedback).toBe("Please clarify the dates.");
    expect(detail.submissions[0].files[0].id).toBe(secondFile);

    await expect(reviewRequirementSubmission(database, internA, second.id, "ACCEPTED", undefined))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    await reviewRequirementSubmission(database, instructorA, second.id, "ACCEPTED", "Looks good.");
    await expect(submitInternRequirement(database, internA, requirement.id, [firstFile]))
      .rejects.toMatchObject({ status: 409, code: "SUBMISSION_STATE_CONFLICT" });
    await reviewRequirementSubmission(database, instructorA, second.id, "NEEDS_REVISION", "Please add the missing signature.");
    const third = await submitInternRequirement(database, internA, requirement.id, [thirdFile], "Updated with signature.");
    expect(third.versionNo).toBe(3);
    const latestAfterThird = await listInstructorSubmissions(database, instructorA, requirement.id);
    expect(latestAfterThird.pagination.total).toBe(1);
    expect(latestAfterThird.submissions).toHaveLength(1);
    expect(latestAfterThird.submissions[0]).toMatchObject({
      id: third.id,
      versionNo: 3,
      status: "SUBMITTED",
    });
    const afterReopen = await getInternRequirement(database, internA, requirement.id);
    expect(afterReopen.submissions.map((submission) => submission.versionNo)).toEqual([3, 2, 1]);
    expect(afterReopen.submissions[1]).toMatchObject({
      status: "NEEDS_REVISION",
      feedback: "Please add the missing signature.",
    });
  });

  it("allows an Intern to unsubmit only their latest pending version and preserves earlier versions", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Unsubmit requirement",
      instructions: "Submit work, then withdraw the pending version.",
      deadlineAt: futureDeadline(),
    });
    const firstFile = crypto.randomUUID();
    const secondFile = crypto.randomUUID();
    await insertFile(firstFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await insertFile(secondFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    const first = await submitInternRequirement(database, internA, requirement.id, [firstFile]);
    await reviewRequirementSubmission(database, instructorA, first.id, "NEEDS_REVISION", "Please update the file.");
    const second = await submitInternRequirement(database, internA, requirement.id, [secondFile]);

    await expect(unsubmitInternRequirement(database, internB, second.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(unsubmitInternRequirement(database, instructorA, second.id))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    await expect(unsubmitInternRequirement(database, internA, first.id))
      .rejects.toMatchObject({ status: 409, code: "SUBMISSION_CANNOT_BE_UNSUBMITTED" });

    const result = await unsubmitInternRequirement(database, internA, second.id);
    expect(result).toEqual({ deleted: true, fileIds: [secondFile] });
    await deleteFile(internA, { DB: database, FILES: fileBucket }, secondFile, { skipIfReferenced: true });
    const detail = await getInternRequirement(database, internA, requirement.id);
    expect(detail.submissions.map((submission) => submission.id)).toEqual([first.id]);
    expect(detail.submissions[0].status).toBe("NEEDS_REVISION");
    const remaining = await database.prepare(`
      SELECT id FROM requirement_submissions WHERE requirement_id = ? AND membership_id = 'requirements-membership-a'
    `).bind(requirement.id).all<{ id: string }>();
    expect(remaining.results.map((row) => row.id)).toEqual([first.id]);
    const removedFile = await database.prepare("SELECT id FROM file_assets WHERE id = ?").bind(secondFile).first();
    expect(removedFile).toBeNull();
  });

  it("rejects late submissions and unrelated file references", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Deadline requirement",
      instructions: "Submit before the deadline.",
      deadlineAt: futureDeadline(),
    });
    const fileId = crypto.randomUUID();
    await insertFile(fileId, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await database.prepare("UPDATE requirements SET deadline_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 60_000).toISOString(), requirement.id).run();
    await expect(submitInternRequirement(database, internA, requirement.id, [fileId]))
      .rejects.toMatchObject({ status: 409, code: "DEADLINE_PASSED" });

    const openRequirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "File ownership requirement",
      instructions: "Use your own file.",
      deadlineAt: futureDeadline(),
    });
    const foreignFile = crypto.randomUUID();
    await insertFile(foreignFile, internB.userId, openRequirement.id, "REQUIREMENT_SUBMISSION");
    await expect(submitInternRequirement(database, internA, openRequirement.id, [foreignFile]))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("authorizes template uploads against the owning classroom", async () => {
    const intent = await createUploadIntent(instructorA, { DB: database, FILES: fileBucket }, {
      purpose: "REQUIREMENT_TEMPLATE",
      parentId: "requirements-class-a",
      originalName: "template.pdf",
      mimeType: "application/pdf",
      sizeBytes: 64,
    });
    expect(intent.id).toBeTruthy();
    await expect(createUploadIntent(instructorB, { DB: database, FILES: fileBucket }, {
      purpose: "REQUIREMENT_TEMPLATE",
      parentId: "requirements-class-a",
      originalName: "template.pdf",
      mimeType: "application/pdf",
      sizeBytes: 64,
    })).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("approves all pending submissions for an owned requirement and audits each approval", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Bulk review requirement",
      instructions: "Submit the evidence.",
      deadlineAt: futureDeadline(),
    });
    await insertUser(internC.userId, "INTERN", "33333");
    await insertMembership("requirements-membership-c-in-a", "requirements-class-a", internC.userId);
    const internAFile = crypto.randomUUID();
    const internCFile = crypto.randomUUID();
    const profileImageId = crypto.randomUUID();
    await insertFile(internAFile, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await insertFile(internCFile, internC.userId, requirement.id, "REQUIREMENT_SUBMISSION");
    await insertFile(profileImageId, internA.userId, internA.userId, "PROFILE_IMAGE");
    await database.prepare("UPDATE intern_profiles SET profile_file_id = ? WHERE user_id = ?")
      .bind(profileImageId, internA.userId).run();
    await submitInternRequirement(database, internA, requirement.id, [internAFile], "First intern comment");
    await submitInternRequirement(database, internC, requirement.id, [internCFile], "Second intern comment");

    const listed = await listInstructorSubmissions(database, instructorA, requirement.id);
    expect(listed.submissions.find((submission) => submission.files.some((file) => file.id === internAFile))?.intern.profileImageId)
      .toBe(profileImageId);

    await expect(approveAllInstructorSubmissions(database, instructorB, requirement.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const result = await approveAllInstructorSubmissions(database, instructorA, requirement.id, "bulk-review-request");
    expect(result.approvedCount).toBe(2);
    const reviewed = await listInstructorSubmissions(database, instructorA, requirement.id);
    expect(reviewed.submissions.map((submission) => submission.status)).toEqual(["ACCEPTED", "ACCEPTED"]);
    const auditRows = await database.prepare(`
      SELECT id FROM audit_logs
      WHERE action = 'REQUIREMENT_SUBMISSION_REVIEWED' AND entity_id IN (?, ?)
    `).bind(...reviewed.submissions.map((submission) => submission.id)).all();
    expect(auditRows.results).toHaveLength(2);
    expect((await approveAllInstructorSubmissions(database, instructorA, requirement.id)).approvedCount).toBe(0);
  });

  it("streams a private ZIP of each Intern's latest submission and keeps PDF previews same-origin", async () => {
    const requirement = await createInstructorRequirement(database, instructorA, "requirements-class-a", {
      title: "Archive requirement",
      instructions: "Submit the evidence.",
      deadlineAt: futureDeadline(),
    });
    const firstFileId = crypto.randomUUID();
    const latestFileId = crypto.randomUUID();
    const expectedContent = "%PDF-test-content";
    const fileContent = new TextEncoder().encode(expectedContent.padEnd(64, " "));
    for (const fileId of [firstFileId, latestFileId]) {
      await insertFile(fileId, internA.userId, requirement.id, "REQUIREMENT_SUBMISSION");
      await fileBucket.put(`requirement_submission/${fileId}`, fileContent, {
        httpMetadata: { contentType: "application/pdf" },
        customMetadata: { ownerUserId: internA.userId, checksum: "a".repeat(64) },
      });
    }

    const firstSubmission = await submitInternRequirement(database, internA, requirement.id, [firstFileId]);
    await reviewRequirementSubmission(database, instructorA, firstSubmission.id, "NEEDS_REVISION", "Please update the file.");
    await submitInternRequirement(database, internA, requirement.id, [latestFileId]);

    const response = await downloadInstructorSubmissionArchive(database, fileBucket, instructorA, requirement.id);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain("Archive requirement - Requirement test class - First Semester.zip");
    const archive = unzipSync(new Uint8Array(await response.arrayBuffer()));
    const archivePaths = Object.keys(archive);
    expect(archivePaths).toEqual([
      "Archive requirement - Requirement test class - First Semester/Test Intern/evidence.pdf",
    ]);
    expect(new TextDecoder().decode(archive[archivePaths[0]])).toBe(expectedContent.padEnd(64, " "));
    await expect(downloadInstructorSubmissionArchive(database, fileBucket, instructorB, requirement.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const previewResponse = await downloadFile(instructorA, { DB: database, FILES: fileBucket }, latestFileId, true);
    const securedPreview = secureResponse(
      previewResponse,
      new Request(`https://ternskool.test/api/v1/files/${latestFileId}/download?inline=1`),
      "preview-request",
      "nonce",
    );
    expect(securedPreview.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(securedPreview.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'self'");
  });
});
