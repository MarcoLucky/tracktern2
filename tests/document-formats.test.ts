import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  getClassroomDocumentFormat,
  listClassroomDocumentFormats,
  previewClassroomDocumentFormat,
  publishClassroomDocumentFormat,
  saveClassroomDocumentFormat,
} from "../src/server/documents/service";
import type { DocumentLayout } from "../src/server/documents/layout";
import { createLocalBindings } from "./helpers/local-d1";

const createdAt = "2026-12-01T00:00:00.000Z";
const classroomA = "document-format-class-a";
const classroomB = "document-format-class-b";
const instructorA = actor("document-format-instructor-a");
const instructorB = actor("document-format-instructor-b");

let environment: Awaited<ReturnType<typeof createLocalBindings>>["env"];
let dispose: (() => Promise<void>) | undefined;

function actor(userId: string): AuthenticatedActor {
  return {
    userId,
    sessionId: `session-${userId}`,
    jti: `jti-${userId}`,
    sessionExpiresAt: "2099-01-01T00:00:00.000Z",
    role: "INSTRUCTOR",
    identity: { id: userId, firstName: "Test", lastName: "Instructor", role: "INSTRUCTOR" },
  };
}

function weeklyLayout(title: string): DocumentLayout {
  return {
    pageSize: "LETTER",
    margin: 48,
    blocks: [
      { type: "heading", level: 1, text: title },
      { type: "field", field: "week.label", label: "Week:" },
      {
        type: "table",
        repeat: "weekly.days",
        columns: [
          { header: "Date", field: "day.date" },
          { header: "Title", field: "day.title" },
          { header: "Activities", field: "day.activities" },
        ],
      },
    ],
  };
}

async function insertInstructor(userId: string) {
  await environment.DB.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at
    ) VALUES (?, 'Test', 'Instructor', ?, ?, 'INSTRUCTOR', 'ACTIVE', ?, ?)
  `).bind(userId, `${userId}@example.invalid`, `${userId}@example.invalid`, createdAt, createdAt).run();
  await environment.DB.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
}

async function insertClassroom(id: string, instructorUserId: string) {
  await environment.DB.prepare(`
    INSERT INTO classrooms (
      id, instructor_user_id, name, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at, archived_at
    ) VALUES (?, ?, 'Document format class', 6000, 'First Semester', '2026-2027', ?, 'ACTIVE', ?, ?, NULL)
  `).bind(id, instructorUserId, `${id}-code`, createdAt, createdAt).run();
}

describe("classroom document formats", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    environment = platform.env;
    dispose = platform.dispose;
    await insertInstructor(instructorA.userId);
    await insertInstructor(instructorB.userId);
    await insertClassroom(classroomA, instructorA.userId);
    await insertClassroom(classroomB, instructorB.userId);
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("keeps types independent, validates scoped layouts, and publishes immutable versions", async () => {
    const initial = await listClassroomDocumentFormats(environment.DB, instructorA, classroomA);
    expect(initial.formats).toEqual([
      { type: "MONTHLY_DTR", formatId: null, draft: null, published: null },
      { type: "WEEKLY_ACCOMPLISHMENT", formatId: null, draft: null, published: null },
    ]);

    await expect(saveClassroomDocumentFormat(
      environment.DB, instructorB, classroomA, "WEEKLY_ACCOMPLISHMENT", weeklyLayout("Foreign"),
    )).rejects.toMatchObject({ status: 404 });
    await expect(saveClassroomDocumentFormat(environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", {
      ...weeklyLayout("Unsafe"),
      blocks: [{ type: "text", text: "<script>alert(1)</script>" }],
    })).rejects.toMatchObject({ status: 422, code: "INVALID_DOCUMENT_LAYOUT" });
    await expect(saveClassroomDocumentFormat(environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", {
      ...weeklyLayout("Unknown field"),
      blocks: [{ type: "field", field: "attendance.secret" }],
    })).rejects.toMatchObject({ status: 422, code: "INVALID_DOCUMENT_FIELD" });

    const firstDraft = await saveClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", weeklyLayout("Weekly format v1"),
    );
    expect(firstDraft.draft).toMatchObject({ versionNo: 1, state: "DRAFT" });
    expect(firstDraft.published).toBeNull();

    const preview = await previewClassroomDocumentFormat(
      environment, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", firstDraft.draft?.layout,
    );
    const previewDocument = await PDFDocument.load(preview);
    expect(previewDocument.getPageCount()).toBeGreaterThan(0);

    const publishResults = await Promise.allSettled([0, 1].map(() => publishClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", firstDraft.draft?.id ?? "",
    )));
    expect(publishResults.some((result) => result.status === "fulfilled")).toBe(true);
    const firstPublished = await getClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT",
    );
    expect(firstPublished.published).toMatchObject({ id: firstDraft.draft?.id, versionNo: 1, state: "PUBLISHED" });
    const firstPublishAudit = await environment.DB.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs
      WHERE entity_id = ? AND action = 'DOCUMENT_FORMAT_PUBLISHED'
    `).bind(firstDraft.formatId).first<{ count: number }>();
    expect(firstPublishAudit?.count).toBe(1);

    const monthlyDraft = await saveClassroomDocumentFormat(environment.DB, instructorA, classroomA, "MONTHLY_DTR", {
      pageSize: "A4",
      margin: 48,
      blocks: [{ type: "field", field: "month.label", label: "Month:" }],
    });
    expect(monthlyDraft.draft).toMatchObject({ versionNo: 1, state: "DRAFT" });
    expect(monthlyDraft.published).toBeNull();
    expect((await getClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT",
    )).published?.id).toBe(firstDraft.draft?.id);

    const secondDraft = await saveClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", weeklyLayout("Weekly format v2"),
    );
    expect(secondDraft.draft).toMatchObject({ versionNo: 2, state: "DRAFT" });
    const secondPublished = await publishClassroomDocumentFormat(
      environment.DB, instructorA, classroomA, "WEEKLY_ACCOMPLISHMENT", secondDraft.draft?.id ?? "",
    );
    expect(secondPublished.published).toMatchObject({ id: secondDraft.draft?.id, versionNo: 2, state: "PUBLISHED" });
    expect(secondPublished.history).toEqual([expect.objectContaining({ id: firstDraft.draft?.id, versionNo: 1 })]);

    const versionStates = await environment.DB.prepare(`
      SELECT state FROM document_format_versions
      WHERE id IN (?, ?) ORDER BY version_no
    `).bind(firstDraft.draft?.id, secondDraft.draft?.id).all<{ state: string }>();
    expect(versionStates.results.map(({ state }) => state)).toEqual(["SUPERSEDED", "PUBLISHED"]);
  });
});
