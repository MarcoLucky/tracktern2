import { and, eq, inArray } from "drizzle-orm";
import { Zip, ZipPassThrough } from "fflate";
import { createDatabase, type D1QueryBinding } from "@/lib/db";
import {
  fileAssets,
  requirementSubmissionFiles,
} from "@/db/schema";
import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess, requireInstructorClassroomManager } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { FILE_POLICIES, type FileMetadataDto } from "@/shared/files";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const MAX_TITLE_LENGTH = 120;
const MAX_INSTRUCTIONS_LENGTH = 10_000;
const MAX_COMMENT_LENGTH = 2_000;
const MAX_FEEDBACK_LENGTH = 4_000;

type RequirementStatus = "OPEN" | "CLOSED" | "ARCHIVED";
type SubmissionStatus = "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION";
type PaginationOptions = { page?: number; pageSize?: number };

export type RequirementInput = {
  title: string;
  instructions: string;
  deadlineAt: string;
  templateFileId?: string | null;
};

export type RequirementUpdate = Partial<RequirementInput> & {
  status?: "OPEN" | "CLOSED";
};

export type RequirementPagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type RequirementRow = {
  id: string;
  classroomId: string;
  title: string;
  instructions: string;
  deadlineAt: string;
  templateFileId: string | null;
  templateName: string | null;
  templateMimeType: string | null;
  templateSizeBytes: number | null;
  templateCategory: string | null;
  templateCreatedAt: string | null;
  status: RequirementStatus;
  createdAt: string;
  updatedAt: string;
};

type SubmissionRow = {
  id: string;
  requirementId: string;
  membershipId: string;
  comment: string | null;
  status: SubmissionStatus;
  submittedAt: string;
  reviewedBy: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  versionNo: number;
};

type SubmissionArchiveFile = {
  storageKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  ownerUserId: string;
  parentId: string;
  category: string;
  scanStatus: string;
  internUserId: string;
  internFirstName: string;
  internLastName: string;
  internCode: string | null;
  membershipId: string;
};

const MAX_ARCHIVE_ENTRIES = 65_534;
const MAX_ARCHIVE_BYTES = 0xffff_ffff;

function makeId(): string {
  return crypto.randomUUID();
}

function archiveSegment(value: string): string {
  const segment = value.normalize("NFC")
    .replace(/[<>:"|?*\\/\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120);
  return segment && segment !== "." && segment !== ".." ? segment : "Unnamed";
}

function uniqueArchiveFileName(name: string, usedNames: Set<string>): string {
  const safeName = archiveSegment(name);
  const dot = safeName.lastIndexOf(".");
  const stem = dot > 0 ? safeName.slice(0, dot) : safeName;
  const extension = dot > 0 ? safeName.slice(dot) : "";
  let candidate = safeName;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${stem} (${suffix})${extension}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function createSubmissionArchiveStream(bucket: R2Bucket, files: Array<{ storageKey: string; path: string; sizeBytes: number; checksum: string; ownerUserId: string; mimeType: string }>): ReadableStream<Uint8Array> {
  let cancelled = false;
  let finished = false;
  let zip: Zip | null = null;
  let currentReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let resumeProducer: (() => void) | null = null;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, final) => {
        if (cancelled || finished) return;
        if (error) {
          finished = true;
          controller.error(error);
          return;
        }
        if (chunk?.byteLength) controller.enqueue(chunk);
        if (final) {
          finished = true;
          controller.close();
        }
      });

      const waitForDemand = () => {
        if (cancelled || controller.desiredSize === null || controller.desiredSize > 0) return Promise.resolve();
        return new Promise<void>((resolve) => {
          resumeProducer = resolve;
        });
      };

      const produce = async () => {
        for (const file of files) {
          if (cancelled) return;
          const object = await bucket.get(file.storageKey);
          if (
            !object
            || object.size !== file.sizeBytes
            || object.customMetadata?.ownerUserId !== file.ownerUserId
            || object.customMetadata?.checksum !== file.checksum
            || object.httpMetadata?.contentType !== file.mimeType
          ) {
            throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
          }

          const entry = new ZipPassThrough(file.path);
          zip?.add(entry);
          await waitForDemand();
          currentReader = object.body.getReader();
          let bytesRead = 0;
          try {
            while (!cancelled) {
              const { done, value } = await currentReader.read();
              if (done) {
                if (bytesRead !== file.sizeBytes) {
                  throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
                }
                entry.push(new Uint8Array(0), true);
                break;
              }
              bytesRead += value.byteLength;
              if (bytesRead > file.sizeBytes) {
                throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
              }
              entry.push(value, false);
              await waitForDemand();
            }
          } finally {
            currentReader.releaseLock();
            currentReader = null;
          }
        }
        if (!cancelled) zip?.end();
      };

      void produce().catch((error: unknown) => {
        if (cancelled || finished) return;
        finished = true;
        zip?.terminate();
        controller.error(error);
      });
    },
    pull() {
      const resume = resumeProducer;
      resumeProducer = null;
      resume?.();
    },
    async cancel(reason) {
      cancelled = true;
      finished = true;
      zip?.terminate();
      await currentReader?.cancel(reason);
    },
  });
}

function pageValues(options: PaginationOptions, total: number) {
  const pageSize = Math.min(Math.max(1, options.pageSize ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(Math.max(1, options.page ?? 1), totalPages) : 1;
  return { page, pageSize, total, totalPages, offset: (page - 1) * pageSize };
}

function requireText(value: string, field: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      [field]: normalized ? `Use no more than ${maxLength} characters.` : "This field is required.",
    });
  }
  return normalized;
}

function normalizeDeadline(value: string): string {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please provide a deadline with a timezone.", {
      deadlineAt: "Choose a deadline in Asia/Manila.",
    });
  }
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please provide a valid deadline.", {
      deadlineAt: "Choose a valid date and time.",
    });
  }
  return new Date(milliseconds).toISOString();
}

function fileMetadata(row: {
  id: string | null;
  originalName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  category: string | null;
  createdAt: string | null;
}): FileMetadataDto | null {
  if (!row.id || !row.originalName || !row.mimeType || row.sizeBytes === null || !row.category || !row.createdAt) return null;
  return {
    id: row.id,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    category: row.category as FileMetadataDto["category"],
    createdAt: row.createdAt,
  };
}

function requirementDto(row: RequirementRow) {
  return {
    id: row.id,
    classroomId: row.classroomId,
    title: row.title,
    instructions: row.instructions,
    deadlineAt: row.deadlineAt,
    template: fileMetadata({
      id: row.templateFileId,
      originalName: row.templateName,
      mimeType: row.templateMimeType,
      sizeBytes: row.templateSizeBytes,
      category: row.templateCategory,
      createdAt: row.templateCreatedAt,
    }),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function ownedClassroom(database: D1Database, actor: AuthenticatedActor, classroomId: string) {
  requireRole(actor, "INSTRUCTOR");
  await requireInstructorClassroomManager(database, actor, classroomId);
  const classroom = await database.prepare(`
    SELECT id, status, archived_at AS archivedAt
    FROM classrooms
    WHERE id = ?
    LIMIT 1
  `).bind(classroomId).first<{ id: string; status: string; archivedAt: string | null }>();
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return classroom;
}

async function activeOwnedClassroom(database: D1Database, actor: AuthenticatedActor, classroomId: string) {
  const classroom = await ownedClassroom(database, actor, classroomId);
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  return classroom;
}

async function ownedRequirement(database: D1Database, actor: AuthenticatedActor, requirementId: string) {
  requireRole(actor, "INSTRUCTOR");
  const requirement = await database.prepare(`
    SELECT r.id, r.classroom_id AS classroomId, r.title, r.status, c.status AS classroomStatus,
      c.archived_at AS classroomArchivedAt
    FROM requirements r
    INNER JOIN classrooms c ON c.id = r.classroom_id
    WHERE r.id = ? AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
        AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
    ))
    LIMIT 1
  `).bind(requirementId, actor.userId, actor.userId).first<{
    id: string;
    classroomId: string;
    title: string;
    status: RequirementStatus;
    classroomStatus: string;
    classroomArchivedAt: string | null;
  }>();
  if (!requirement) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return requirement;
}

async function accessibleRequirement(database: D1Database, actor: AuthenticatedActor, requirementId: string, level: "VIEW" | "REVIEW" = "VIEW") {
  requireRole(actor, "INSTRUCTOR");
  const requirement = await database.prepare(`
    SELECT r.id, r.classroom_id AS classroomId, r.title, r.status, c.status AS classroomStatus,
      c.archived_at AS classroomArchivedAt,
      CASE WHEN c.instructor_user_id = ? THEN 'OWNER' ELSE ci.permission END AS permission
    FROM requirements r INNER JOIN classrooms c ON c.id = r.classroom_id
    LEFT JOIN classroom_instructors ci ON ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'
    WHERE r.id = ? AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
        AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND (${level === "REVIEW" ? "ci.permission = 'EDIT'" : "1 = 1"})
    )) LIMIT 1
  `).bind(actor.userId, actor.userId, requirementId, actor.userId, actor.userId).first<{
    id: string; classroomId: string; title: string; status: RequirementStatus;
    classroomStatus: string; classroomArchivedAt: string | null; permission: "OWNER" | "VIEW_ONLY" | "EDIT";
  }>();
  if (!requirement) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return requirement;
}

async function requirementWithTemplate(database: D1Database, requirementId: string): Promise<RequirementRow | null> {
  return database.prepare(`
    SELECT r.id, r.classroom_id AS classroomId, r.title, r.instructions, r.deadline_at AS deadlineAt,
      r.template_file_id AS templateFileId, f.original_name AS templateName, f.mime_type AS templateMimeType,
      f.size_bytes AS templateSizeBytes, f.category AS templateCategory, f.created_at AS templateCreatedAt,
      r.status, r.created_at AS createdAt, r.updated_at AS updatedAt
    FROM requirements r
    LEFT JOIN file_assets f ON f.id = r.template_file_id
    WHERE r.id = ?
    LIMIT 1
  `).bind(requirementId).first<RequirementRow>();
}

async function validateTemplate(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  fileId: string | null | undefined,
  requirementId?: string,
): Promise<void> {
  if (!fileId) return;
  const valid = await database.prepare(`
    SELECT id
    FROM file_assets
    WHERE id = ? AND owner_user_id = ? AND category = 'REQUIREMENT_TEMPLATE'
      AND parent_id IN (?, ?)
      AND scan_status <> 'DELETE_PENDING'
    LIMIT 1
  `).bind(fileId, actor.userId, classroomId, requirementId ?? classroomId).first<{ id: string }>();
  if (!valid) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
}

async function validateSubmissionFiles(
  database: D1Database,
  actor: AuthenticatedActor,
  requirementId: string,
  fileIds: string[],
): Promise<void> {
  const policy = FILE_POLICIES.REQUIREMENT_SUBMISSION;
  if (
    fileIds.length < 1
    || fileIds.length > policy.maxFiles
    || new Set(fileIds).size !== fileIds.length
  ) {
    throw new RequestError(422, "VALIDATION_FAILED", "Attach one to five different files.", {
      fileIds: "Attach one to five different files.",
    });
  }
  const rows = await createDatabase(database)
    .select({ id: fileAssets.id, scanStatus: fileAssets.scanStatus })
    .from(fileAssets)
    .where(and(
      inArray(fileAssets.id, fileIds),
      eq(fileAssets.ownerUserId, actor.userId),
      eq(fileAssets.category, "REQUIREMENT_SUBMISSION"),
      eq(fileAssets.parentId, requirementId),
    ));
  if (rows.length !== fileIds.length || rows.some((row) => row.scanStatus === "DELETE_PENDING")) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
}

async function activeInternMembership(database: D1QueryBinding, actor: AuthenticatedActor) {
  requireRole(actor, "INTERN");
  return database.prepare(`
    SELECT cm.id AS membershipId, cm.classroom_id AS classroomId
    FROM classroom_memberships cm
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE cm.intern_user_id = ? AND cm.status = 'ACTIVE'
      AND c.status = 'ACTIVE' AND c.archived_at IS NULL
    LIMIT 1
  `).bind(actor.userId).first<{ membershipId: string; classroomId: string }>();
}

async function filesBySubmission(database: D1QueryBinding, submissionIds: string[]) {
  const grouped = new Map<string, FileMetadataDto[]>();
  if (!submissionIds.length) return grouped;
  const rows = await createDatabase(database)
    .select({
      submissionId: requirementSubmissionFiles.submissionId,
      id: fileAssets.id,
      originalName: fileAssets.originalName,
      mimeType: fileAssets.mimeType,
      sizeBytes: fileAssets.sizeBytes,
      category: fileAssets.category,
      createdAt: fileAssets.createdAt,
    })
    .from(requirementSubmissionFiles)
    .innerJoin(fileAssets, eq(fileAssets.id, requirementSubmissionFiles.fileId))
    .where(inArray(requirementSubmissionFiles.submissionId, submissionIds));
  for (const row of rows) {
    const files = grouped.get(row.submissionId) ?? [];
    files.push({ ...row, category: row.category as FileMetadataDto["category"] });
    grouped.set(row.submissionId, files);
  }
  return grouped;
}

function submissionDto(row: SubmissionRow, files: Map<string, FileMetadataDto[]>) {
  return { ...row, files: files.get(row.id) ?? [] };
}

async function submissionsForRequirement(
  database: D1Database,
  requirementId: string,
  membershipId: string,
): Promise<Array<SubmissionRow & { files: FileMetadataDto[] }>> {
  const rows = await database.prepare(`
    SELECT id, requirement_id AS requirementId, membership_id AS membershipId, comment,
      status, submitted_at AS submittedAt, reviewed_by AS reviewedBy, feedback,
      reviewed_at AS reviewedAt, version_no AS versionNo
    FROM requirement_submissions
    WHERE requirement_id = ? AND membership_id = ?
    ORDER BY version_no DESC
  `).bind(requirementId, membershipId).all<SubmissionRow>();
  const files = await filesBySubmission(database, rows.results.map((row) => row.id));
  return rows.results.map((row) => submissionDto(row, files));
}

async function instructorSubmission(
  database: D1Database,
  actor: AuthenticatedActor,
  submissionId: string,
) {
  const row = await database.prepare(`
    SELECT s.id, s.requirement_id AS requirementId, s.membership_id AS membershipId,
      s.comment, s.status, s.submitted_at AS submittedAt, s.reviewed_by AS reviewedBy,
      s.feedback, s.reviewed_at AS reviewedAt, s.version_no AS versionNo,
      r.title AS requirementTitle, r.classroom_id AS classroomId,
      cm.intern_user_id AS internUserId, u.first_name AS internFirstName,
      u.last_name AS internLastName, p.intern_code AS internCode
    FROM requirement_submissions s
    INNER JOIN requirements r ON r.id = s.requirement_id
    INNER JOIN classrooms c ON c.id = r.classroom_id
    INNER JOIN classroom_memberships cm ON cm.id = s.membership_id AND cm.classroom_id = r.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    WHERE s.id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
    LIMIT 1
  `).bind(submissionId, actor.userId, actor.userId).first<SubmissionRow & {
    requirementTitle: string;
    classroomId: string;
    internUserId: string;
    internFirstName: string;
    internLastName: string;
    internCode: string;
  }>();
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const files = await filesBySubmission(database, [row.id]);
  return {
    ...submissionDto(row, files),
    intern: {
      userId: row.internUserId,
      firstName: row.internFirstName,
      lastName: row.internLastName,
      internCode: row.internCode,
    },
    requirement: { id: row.requirementId, title: row.requirementTitle },
    classroomId: row.classroomId,
  };
}

export async function listInstructorRequirements(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: PaginationOptions = {},
) {
  const session = database.withSession("first-primary");
  await requireInstructorClassroomAccess(session, actor, classroomId);
  const count = await session.prepare(`
    SELECT COUNT(*) AS total FROM requirements r
    INNER JOIN classrooms c ON c.id = r.classroom_id
    WHERE r.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
  `).bind(classroomId, actor.userId, actor.userId).first<{ total: number }>();
  const page = pageValues(options, count?.total ?? 0);
  const rows = await session.prepare(`
    SELECT r.id, r.classroom_id AS classroomId, r.title, r.instructions,
      r.deadline_at AS deadlineAt, r.template_file_id AS templateFileId,
      f.original_name AS templateName, f.mime_type AS templateMimeType,
      f.size_bytes AS templateSizeBytes, f.category AS templateCategory,
      f.created_at AS templateCreatedAt, r.status,
      r.created_at AS createdAt, r.updated_at AS updatedAt
    FROM requirements r
    INNER JOIN classrooms c ON c.id = r.classroom_id
    LEFT JOIN file_assets f ON f.id = r.template_file_id
    WHERE r.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT ? OFFSET ?
  `).bind(classroomId, actor.userId, actor.userId, page.pageSize, page.offset).all<RequirementRow>();
  return {
    classroomId,
    requirements: rows.results.map(requirementDto),
    pagination: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages } satisfies RequirementPagination,
  };
}

export async function createInstructorRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  rawInput: RequirementInput,
  requestId?: string,
) {
  await activeOwnedClassroom(database, actor, classroomId);
  const title = requireText(rawInput.title, "title", MAX_TITLE_LENGTH);
  const instructions = requireText(rawInput.instructions, "instructions", MAX_INSTRUCTIONS_LENGTH);
  const deadlineAt = normalizeDeadline(rawInput.deadlineAt);
  const now = new Date();
  if (Date.parse(deadlineAt) <= now.getTime()) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a future deadline.", {
      deadlineAt: "The deadline must be in the future.",
    });
  }
  await validateTemplate(database, actor, classroomId, rawInput.templateFileId);

  const requirementId = makeId();
  const timestamp = now.toISOString();
  const results = await database.batch([
    database.prepare(`
      INSERT INTO requirements (
        id, classroom_id, title, instructions, deadline_at, template_file_id,
        status, allow_late, created_by, created_at, updated_at
      )
      SELECT ?, c.id, ?, ?, ?, ?, 'OPEN', 0, ?, ?, ?
      FROM classrooms c
      WHERE c.id = ? AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND (c.instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
          AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      ))
    `).bind(requirementId, title, instructions, deadlineAt, rawInput.templateFileId ?? null, actor.userId, timestamp, timestamp, classroomId, actor.userId, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'REQUIREMENT_CREATED', 'REQUIREMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, requirementId, JSON.stringify({
      classroomId,
      templateAttached: Boolean(rawInput.templateFileId),
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "REQUIREMENT_CREATE_CONFLICT", "The requirement could not be published. Refresh and try again.");
  }
  const row = await requirementWithTemplate(database, requirementId);
  if (!row) throw new RequestError(500, "REQUIREMENT_CREATE_FAILED", "The requirement could not be loaded.");
  return requirementDto(row);
}

export async function updateInstructorRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  requirementId: string,
  input: RequirementUpdate,
  requestId?: string,
) {
  const owned = await ownedRequirement(database, actor, requirementId);
  if (owned.classroomId !== classroomId) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  await activeOwnedClassroom(database, actor, classroomId);
  if (owned.status === "ARCHIVED") {
    throw new RequestError(409, "REQUIREMENT_ARCHIVED", "Archived requirements are read-only.");
  }
  if (owned.classroomStatus !== "ACTIVE" || owned.classroomArchivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  if (input.status && input.status !== owned.status) {
    const validTransition = (owned.status === "OPEN" && input.status === "CLOSED")
      || (owned.status === "CLOSED" && input.status === "OPEN");
    if (!validTransition) {
      throw new RequestError(409, "REQUIREMENT_STATUS_CONFLICT", "This requirement cannot move to that status.");
    }
  }

  const current = await requirementWithTemplate(database, requirementId);
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const title = input.title === undefined ? current.title : requireText(input.title, "title", MAX_TITLE_LENGTH);
  const instructions = input.instructions === undefined
    ? current.instructions
    : requireText(input.instructions, "instructions", MAX_INSTRUCTIONS_LENGTH);
  const deadlineAt = input.deadlineAt === undefined ? current.deadlineAt : normalizeDeadline(input.deadlineAt);
  const templateFileId = input.templateFileId === undefined ? current.templateFileId : input.templateFileId;
  const status = input.status ?? owned.status;
  const now = new Date();
  if (status === "OPEN" && Date.parse(deadlineAt) <= now.getTime()) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a future deadline.", {
      deadlineAt: "The deadline must be in the future while the requirement is open.",
    });
  }
  await validateTemplate(database, actor, classroomId, templateFileId, requirementId);

  const changedFields = [
    ...(title === current.title ? [] : ["title"]),
    ...(instructions === current.instructions ? [] : ["instructions"]),
    ...(deadlineAt === current.deadlineAt ? [] : ["deadlineAt"]),
    ...(templateFileId === current.templateFileId ? [] : ["templateFileId"]),
    ...(status === owned.status ? [] : ["status"]),
  ];
  if (!changedFields.length) return requirementDto(current);

  const timestamp = now.toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE requirements
      SET title = ?, instructions = ?, deadline_at = ?, template_file_id = ?, status = ?, updated_at = ?
      WHERE id = ? AND classroom_id = ? AND status = ?
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = requirements.classroom_id AND c.status = 'ACTIVE' AND c.archived_at IS NULL
            AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
    `).bind(
      title, instructions, deadlineAt, templateFileId, status, timestamp,
      requirementId, classroomId, owned.status, actor.userId, actor.userId,
    ),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'REQUIREMENT_UPDATED', 'REQUIREMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, requirementId, JSON.stringify({
      classroomId,
      fields: changedFields,
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "REQUIREMENT_UPDATE_CONFLICT", "This requirement changed before it could be saved. Refresh and try again.");
  }
  const updated = await requirementWithTemplate(database, requirementId);
  if (!updated) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return requirementDto(updated);
}

export async function archiveInstructorRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  requirementId: string,
  requestId?: string,
) {
  const owned = await ownedRequirement(database, actor, requirementId);
  if (owned.classroomId !== classroomId) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  await activeOwnedClassroom(database, actor, classroomId);
  if (owned.status === "ARCHIVED") {
    throw new RequestError(409, "REQUIREMENT_ARCHIVED", "This requirement is already archived.");
  }
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE requirements SET status = 'ARCHIVED', updated_at = ?
      WHERE id = ? AND classroom_id = ? AND status = ?
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = requirements.classroom_id AND c.status = 'ACTIVE' AND c.archived_at IS NULL
            AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
    `).bind(timestamp, requirementId, classroomId, owned.status, actor.userId, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'REQUIREMENT_ARCHIVED', 'REQUIREMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, requirementId, JSON.stringify({ classroomId, requestId: requestId ?? null }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "REQUIREMENT_STATUS_CONFLICT", "This requirement changed before it could be archived. Refresh and try again.");
  }
  const archived = await requirementWithTemplate(database, requirementId);
  if (!archived) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return requirementDto(archived);
}

export async function listInternRequirements(database: D1Database, actor: AuthenticatedActor) {
  const session = database.withSession("first-primary");
  const membership = await activeInternMembership(session, actor);
  if (!membership) return { classroomId: null, requirements: [] };
  const rows = await session.prepare(`
    SELECT r.id, r.classroom_id AS classroomId, r.title, r.instructions,
      r.deadline_at AS deadlineAt, r.template_file_id AS templateFileId,
      tf.original_name AS templateName, tf.mime_type AS templateMimeType,
      tf.size_bytes AS templateSizeBytes, tf.category AS templateCategory,
      tf.created_at AS templateCreatedAt, r.status,
      r.created_at AS createdAt, r.updated_at AS updatedAt,
      s.id AS submissionId, s.comment AS submissionComment, s.status AS submissionStatus,
      s.submitted_at AS submittedAt, s.feedback AS submissionFeedback,
      s.reviewed_at AS reviewedAt, s.version_no AS versionNo
    FROM requirements r
    LEFT JOIN file_assets tf ON tf.id = r.template_file_id
    LEFT JOIN requirement_submissions s ON s.id = (
      SELECT latest.id FROM requirement_submissions latest
      WHERE latest.requirement_id = r.id AND latest.membership_id = ?
      ORDER BY latest.version_no DESC LIMIT 1
    )
    WHERE r.classroom_id = ?
    ORDER BY r.deadline_at ASC, r.created_at DESC
  `).bind(membership.membershipId, membership.classroomId).all<RequirementRow & {
    submissionId: string | null;
    submissionComment: string | null;
    submissionStatus: SubmissionStatus | null;
    submittedAt: string | null;
    submissionFeedback: string | null;
    reviewedAt: string | null;
    versionNo: number | null;
  }>();
  const ids = rows.results.map((row) => row.submissionId).filter((id): id is string => Boolean(id));
  const files = await filesBySubmission(session, ids);
  return {
    classroomId: membership.classroomId,
    requirements: rows.results.map((row) => ({
      ...requirementDto(row),
      latestSubmission: row.submissionId ? {
        id: row.submissionId,
        status: row.submissionStatus,
        submittedAt: row.submittedAt,
        comment: row.submissionComment,
        feedback: row.submissionFeedback,
        reviewedAt: row.reviewedAt,
        versionNo: row.versionNo,
        files: files.get(row.submissionId) ?? [],
      } : null,
    })),
  };
}

export async function getInternRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  requirementId: string,
) {
  const membership = await activeInternMembership(database, actor);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const row = await requirementWithTemplate(database, requirementId);
  if (!row || row.classroomId !== membership.classroomId) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
  const submissions = await submissionsForRequirement(database, requirementId, membership.membershipId);
  return { ...requirementDto(row), submissions };
}

export async function submitInternRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  requirementId: string,
  fileIds: string[],
  rawComment?: string,
  requestId?: string,
) {
  const membership = await activeInternMembership(database, actor);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const row = await requirementWithTemplate(database, requirementId);
  if (!row || row.classroomId !== membership.classroomId) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
  if (row.status !== "OPEN") {
    throw new RequestError(409, "REQUIREMENT_CLOSED", "This requirement is not accepting submissions.");
  }
  const comment = rawComment?.trim() || null;
  if (comment && comment.length > MAX_COMMENT_LENGTH) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      comment: `Use no more than ${MAX_COMMENT_LENGTH} characters.`,
    });
  }
  await validateSubmissionFiles(database, actor, requirementId, fileIds);

  const now = new Date();
  const timestamp = now.toISOString();
  if (Date.parse(row.deadlineAt) < now.getTime()) {
    throw new RequestError(409, "DEADLINE_PASSED", "The deadline has passed. New submissions and revisions are closed.");
  }
  const submissionId = makeId();
  const statements: D1PreparedStatement[] = [
    database.prepare(`
      INSERT INTO requirement_submissions (
        id, requirement_id, membership_id, comment, status, submitted_at,
        reviewed_by, feedback, reviewed_at, version_no
      )
      SELECT ?, r.id, cm.id, ?, 'SUBMITTED', ?, NULL, NULL, NULL,
        (SELECT COALESCE(MAX(previous.version_no), 0) + 1
          FROM requirement_submissions previous
          WHERE previous.requirement_id = r.id AND previous.membership_id = cm.id)
      FROM requirements r
      INNER JOIN classrooms c ON c.id = r.classroom_id
      INNER JOIN classroom_memberships cm ON cm.classroom_id = r.classroom_id
      WHERE r.id = ? AND cm.id = ? AND cm.intern_user_id = ? AND cm.status = 'ACTIVE'
        AND c.status = 'ACTIVE' AND c.archived_at IS NULL
        AND r.status = 'OPEN' AND r.deadline_at >= ?
        AND NOT EXISTS (
          SELECT 1 FROM requirement_submissions latest
          WHERE latest.requirement_id = r.id AND latest.membership_id = cm.id
            AND latest.version_no = (
              SELECT MAX(previous.version_no) FROM requirement_submissions previous
              WHERE previous.requirement_id = r.id AND previous.membership_id = cm.id
            )
            AND latest.status <> 'NEEDS_REVISION'
        )
    `).bind(submissionId, comment, timestamp, requirementId, membership.membershipId, actor.userId, timestamp),
  ];
  for (const fileId of fileIds) {
    statements.push(database.prepare(`
      INSERT INTO requirement_submission_files (submission_id, file_id)
      SELECT ?, ? WHERE EXISTS (SELECT 1 FROM requirement_submissions WHERE id = ?)
    `).bind(submissionId, fileId, submissionId));
  }
  statements.push(database.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
    SELECT ?, ?, 'REQUIREMENT_SUBMISSION_CREATED', 'REQUIREMENT_SUBMISSION', ?, ?, NULL, ?
    WHERE EXISTS (SELECT 1 FROM requirement_submissions WHERE id = ?)
  `).bind(makeId(), actor.userId, submissionId, JSON.stringify({
    requirementId,
    classroomId: membership.classroomId,
    fileCount: fileIds.length,
    requestId: requestId ?? null,
  }), timestamp, submissionId));

  const results = await database.batch(statements);
  if (results[0].meta.changes !== 1) {
    const latest = await database.prepare(`
      SELECT s.status, r.status AS requirementStatus, r.deadline_at AS deadlineAt
      FROM requirements r
      LEFT JOIN requirement_submissions s ON s.id = (
        SELECT previous.id FROM requirement_submissions previous
        WHERE previous.requirement_id = r.id AND previous.membership_id = ?
        ORDER BY previous.version_no DESC LIMIT 1
      )
      WHERE r.id = ?
    `).bind(membership.membershipId, requirementId).first<{
      status: SubmissionStatus | null;
      requirementStatus: RequirementStatus;
      deadlineAt: string;
    }>();
    if (!latest || latest.requirementStatus !== "OPEN") {
      throw new RequestError(409, "REQUIREMENT_CLOSED", "This requirement is not accepting submissions.");
    }
    if (Date.parse(latest.deadlineAt) < Date.now()) {
      throw new RequestError(409, "DEADLINE_PASSED", "The deadline has passed. New submissions and revisions are closed.");
    }
    throw new RequestError(409, "SUBMISSION_STATE_CONFLICT", "A submission is awaiting review or is already accepted.");
  }
  const created = await database.prepare(`
    SELECT id, requirement_id AS requirementId, membership_id AS membershipId, comment,
      status, submitted_at AS submittedAt, reviewed_by AS reviewedBy, feedback,
      reviewed_at AS reviewedAt, version_no AS versionNo
    FROM requirement_submissions WHERE id = ? AND membership_id = ?
  `).bind(submissionId, membership.membershipId).first<SubmissionRow>();
  if (!created) throw new RequestError(500, "SUBMISSION_CREATE_FAILED", "The submission could not be loaded.");
  const files = await filesBySubmission(database, [submissionId]);
  return submissionDto(created, files);
}

export async function unsubmitInternRequirement(
  database: D1Database,
  actor: AuthenticatedActor,
  submissionId: string,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  const current = await database.prepare(`
    SELECT s.id, s.requirement_id AS requirementId, s.membership_id AS membershipId,
      s.status, s.version_no AS versionNo
    FROM requirement_submissions s
    INNER JOIN classroom_memberships cm ON cm.id = s.membership_id
    WHERE s.id = ? AND cm.intern_user_id = ?
    LIMIT 1
  `).bind(submissionId, actor.userId).first<{
    id: string;
    requirementId: string;
    membershipId: string;
    status: SubmissionStatus;
    versionNo: number;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const latest = await database.prepare(`
    SELECT id FROM requirement_submissions
    WHERE requirement_id = ? AND membership_id = ?
    ORDER BY version_no DESC LIMIT 1
  `).bind(current.requirementId, current.membershipId).first<{ id: string }>();
  if (current.status !== "SUBMITTED" || latest?.id !== current.id) {
    throw new RequestError(409, "SUBMISSION_CANNOT_BE_UNSUBMITTED", "Only your latest submission awaiting review can be unsubmitted.");
  }

  const files = await database.prepare(`
    SELECT file_id AS fileId FROM requirement_submission_files WHERE submission_id = ?
  `).bind(current.id).all<{ fileId: string }>();
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      DELETE FROM requirement_submission_files
      WHERE submission_id = ?
        AND EXISTS (
          SELECT 1 FROM requirement_submissions s
          INNER JOIN classroom_memberships cm ON cm.id = s.membership_id
          WHERE s.id = ? AND s.status = 'SUBMITTED'
            AND s.version_no = (
              SELECT MAX(previous.version_no) FROM requirement_submissions previous
              WHERE previous.requirement_id = s.requirement_id
                AND previous.membership_id = s.membership_id
            )
            AND cm.intern_user_id = ?
        )
    `).bind(current.id, current.id, actor.userId),
    database.prepare(`
      DELETE FROM requirement_submissions
      WHERE id = ? AND status = 'SUBMITTED'
        AND version_no = (
          SELECT MAX(previous.version_no) FROM requirement_submissions previous
          WHERE previous.requirement_id = requirement_submissions.requirement_id
            AND previous.membership_id = requirement_submissions.membership_id
        )
        AND EXISTS (
          SELECT 1 FROM classroom_memberships cm
          WHERE cm.id = requirement_submissions.membership_id AND cm.intern_user_id = ?
        )
    `).bind(current.id, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'REQUIREMENT_SUBMISSION_UNSUBMITTED', 'REQUIREMENT_SUBMISSION', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, current.id, JSON.stringify({
      requirementId: current.requirementId,
      versionNo: current.versionNo,
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[1].meta.changes !== 1) {
    throw new RequestError(409, "SUBMISSION_UNSUBMIT_CONFLICT", "This submission changed before it could be unsubmitted. Refresh and try again.");
  }
  return { deleted: true as const, fileIds: files.results.map((file) => file.fileId) };
}

export async function listInstructorSubmissions(
  database: D1Database,
  actor: AuthenticatedActor,
  requirementId: string,
  options: PaginationOptions = {},
) {
  const owned = await accessibleRequirement(database, actor, requirementId);
  const count = await database.prepare(`
    SELECT COUNT(DISTINCT s.membership_id) AS total
    FROM requirement_submissions s
    INNER JOIN requirements r ON r.id = s.requirement_id
    INNER JOIN classrooms c ON c.id = r.classroom_id
    WHERE s.requirement_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
  `).bind(requirementId, actor.userId, actor.userId).first<{ total: number }>();
  const page = pageValues(options, count?.total ?? 0);
  const rows = await database.prepare(`
    SELECT s.id, s.requirement_id AS requirementId, s.membership_id AS membershipId,
      s.comment, s.status, s.submitted_at AS submittedAt, s.reviewed_by AS reviewedBy,
      s.feedback, s.reviewed_at AS reviewedAt, s.version_no AS versionNo,
    u.first_name AS internFirstName,
      u.last_name AS internLastName,
      CASE WHEN cm.status = 'ACTIVE' THEN p.profile_file_id ELSE NULL END AS internProfileImageId
    FROM requirement_submissions s
    INNER JOIN requirements r ON r.id = s.requirement_id
    INNER JOIN classrooms c ON c.id = r.classroom_id
    INNER JOIN classroom_memberships cm ON cm.id = s.membership_id AND cm.classroom_id = r.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    LEFT JOIN intern_profiles p ON p.user_id = u.id
    WHERE s.requirement_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
      AND s.version_no = (
        SELECT MAX(latest.version_no)
        FROM requirement_submissions latest
        WHERE latest.requirement_id = s.requirement_id
          AND latest.membership_id = s.membership_id
      )
    ORDER BY s.submitted_at DESC, s.version_no DESC, s.id DESC
    LIMIT ? OFFSET ?
  `).bind(requirementId, actor.userId, actor.userId, page.pageSize, page.offset).all<SubmissionRow & {
    internFirstName: string;
    internLastName: string;
    internProfileImageId: string | null;
  }>();
  const files = await filesBySubmission(database, rows.results.map((row) => row.id));
  return {
    requirementId,
    requirement: {
      id: owned.id,
      classroomId: owned.classroomId,
      title: owned.title,
      classroomStatus: owned.classroomStatus,
      permission: owned.permission,
    },
    submissions: rows.results.map((row) => ({
      ...submissionDto(row, files),
      intern: {
        firstName: row.internFirstName,
        lastName: row.internLastName,
        profileImageId: row.internProfileImageId,
      },
    })),
    pagination: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages } satisfies RequirementPagination,
  };
}

export async function downloadInstructorSubmissionArchive(
  database: D1Database,
  bucket: R2Bucket,
  actor: AuthenticatedActor,
  requirementId: string,
): Promise<Response> {
  const owned = await accessibleRequirement(database, actor, requirementId);
  const classroom = await database.prepare(`
    SELECT c.name AS classroomName, c.semester
    FROM classrooms c
    WHERE c.id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
    LIMIT 1
  `).bind(owned.classroomId, actor.userId, actor.userId).first<{ classroomName: string; semester: string }>();
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const archiveRows = await database.prepare(`
    SELECT f.storage_key AS storageKey, f.original_name AS originalName, f.mime_type AS mimeType,
      f.size_bytes AS sizeBytes, f.checksum, f.owner_user_id AS ownerUserId, f.parent_id AS parentId,
      f.category, f.scan_status AS scanStatus, cm.intern_user_id AS internUserId,
      u.first_name AS internFirstName, u.last_name AS internLastName,
      p.intern_code AS internCode, s.membership_id AS membershipId
    FROM requirement_submissions s
    INNER JOIN requirements r ON r.id = s.requirement_id
    INNER JOIN classrooms c ON c.id = r.classroom_id
    INNER JOIN classroom_memberships cm ON cm.id = s.membership_id AND cm.classroom_id = r.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    LEFT JOIN intern_profiles p ON p.user_id = u.id
    INNER JOIN requirement_submission_files sf ON sf.submission_id = s.id
    INNER JOIN file_assets f ON f.id = sf.file_id
    WHERE s.requirement_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
      AND s.version_no = (
        SELECT MAX(latest.version_no)
        FROM requirement_submissions latest
        WHERE latest.requirement_id = s.requirement_id
          AND latest.membership_id = s.membership_id
      )
    ORDER BY u.last_name, u.first_name, s.membership_id, f.original_name, f.id
  `).bind(requirementId, actor.userId, actor.userId).all<SubmissionArchiveFile>();

  if (!archiveRows.results.length) {
    throw new RequestError(404, "NO_SUBMISSIONS", "There are no submitted files to download.");
  }
  if (archiveRows.results.length > MAX_ARCHIVE_ENTRIES) {
    throw new RequestError(413, "ARCHIVE_TOO_LARGE", "This requirement has too many files for one ZIP archive.");
  }

  const rootFolder = archiveSegment(`${owned.title} - ${classroom.classroomName} - ${classroom.semester}`);
  const students = new Map<string, { name: string; internCode: string | null; membershipId: string }>();
  for (const row of archiveRows.results) {
    if (!students.has(row.internUserId)) {
      students.set(row.internUserId, {
        name: archiveSegment(`${row.internFirstName} ${row.internLastName}`.trim()),
        internCode: row.internCode,
        membershipId: row.membershipId,
      });
    }
  }
  const studentNameCounts = new Map<string, number>();
  for (const student of students.values()) {
    const key = student.name.toLowerCase();
    studentNameCounts.set(key, (studentNameCounts.get(key) ?? 0) + 1);
  }
  const filesByStudent = new Map<string, Set<string>>();
  let totalArchiveBytes = 0;
  const files = archiveRows.results.map((row) => {
    if (
      row.category !== "REQUIREMENT_SUBMISSION"
      || row.ownerUserId !== row.internUserId
      || row.parentId !== requirementId
      || row.scanStatus === "DELETE_PENDING"
      || (!row.mimeType.startsWith("image/") && row.mimeType !== "application/pdf")
      || !Number.isSafeInteger(row.sizeBytes)
      || row.sizeBytes <= 0
    ) {
      throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    }
    const student = students.get(row.internUserId);
    if (!student) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const duplicateName = (studentNameCounts.get(student.name.toLowerCase()) ?? 0) > 1;
    const uniqueStudentName = duplicateName
      ? `${student.name} (${archiveSegment(student.internCode || student.membershipId.slice(0, 8))})`
      : student.name;
    let usedNames = filesByStudent.get(row.internUserId);
    if (!usedNames) {
      usedNames = new Set<string>();
      filesByStudent.set(row.internUserId, usedNames);
    }
    const fileName = uniqueArchiveFileName(row.originalName, usedNames);
    const path = `${rootFolder}/${uniqueStudentName}/${fileName}`;
    totalArchiveBytes += row.sizeBytes + new TextEncoder().encode(path).byteLength * 2 + 256;
    if (!Number.isSafeInteger(totalArchiveBytes) || totalArchiveBytes > MAX_ARCHIVE_BYTES) {
      throw new RequestError(413, "ARCHIVE_TOO_LARGE", "The submitted files exceed the maximum size for one ZIP archive.");
    }
    return {
      storageKey: row.storageKey,
      path,
      sizeBytes: row.sizeBytes,
      checksum: row.checksum,
      ownerUserId: row.ownerUserId,
      mimeType: row.mimeType,
    };
  });

  const downloadName = `${rootFolder}.zip`;
  const asciiName = downloadName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_").slice(0, 150) || "submissions.zip";
  const encodedName = encodeURIComponent(downloadName).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(createSubmissionArchiveStream(bucket, files), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function approveAllInstructorSubmissions(
  database: D1Database,
  actor: AuthenticatedActor,
  requirementId: string,
  requestId?: string,
) {
  const owned = await accessibleRequirement(database, actor, requirementId, "REVIEW");
  if (owned.classroomStatus !== "ACTIVE" || owned.classroomArchivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  const pending = await database.prepare(`
    SELECT s.id
    FROM requirement_submissions s
    INNER JOIN requirements r ON r.id = s.requirement_id
    INNER JOIN classrooms c ON c.id = r.classroom_id
    WHERE s.requirement_id = ? AND s.status = 'SUBMITTED'
      AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
      AND c.status = 'ACTIVE' AND c.archived_at IS NULL
      AND s.version_no = (
        SELECT MAX(latest.version_no)
        FROM requirement_submissions latest
        WHERE latest.requirement_id = s.requirement_id
          AND latest.membership_id = s.membership_id
      )
    ORDER BY s.id
  `).bind(requirementId, actor.userId, actor.userId).all<{ id: string }>();

  const timestamp = new Date().toISOString();
  let approvedCount = 0;
  for (let offset = 0; offset < pending.results.length; offset += 40) {
    const chunk = pending.results.slice(offset, offset + 40);
    const statements = chunk.flatMap(({ id }) => [
      database.prepare(`
        UPDATE requirement_submissions
        SET status = 'ACCEPTED', feedback = NULL, reviewed_by = ?, reviewed_at = ?
        WHERE id = ? AND requirement_id = ? AND status = 'SUBMITTED'
          AND EXISTS (
            SELECT 1 FROM requirements r
            INNER JOIN classrooms c ON c.id = r.classroom_id
            WHERE r.id = requirement_submissions.requirement_id
              AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
              AND c.status = 'ACTIVE' AND c.archived_at IS NULL
          )
      `).bind(actor.userId, timestamp, id, requirementId, actor.userId, actor.userId),
      database.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'REQUIREMENT_SUBMISSION_REVIEWED', 'REQUIREMENT_SUBMISSION', ?, ?, NULL, ?
        WHERE changes() = 1
      `).bind(makeId(), actor.userId, id, JSON.stringify({
        requirementId,
        status: "ACCEPTED",
        bulk: true,
        requestId: requestId ?? null,
      }), timestamp),
    ]);
    const results = await database.batch(statements);
    for (let index = 0; index < chunk.length; index += 1) {
      approvedCount += results[index * 2].meta.changes;
    }
  }

  return { requirementId, approvedCount };
}

export async function getInstructorSubmission(
  database: D1Database,
  actor: AuthenticatedActor,
  submissionId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  return instructorSubmission(database, actor, submissionId);
}

export async function reviewRequirementSubmission(
  database: D1Database,
  actor: AuthenticatedActor,
  submissionId: string,
  status: "ACCEPTED" | "NEEDS_REVISION",
  rawFeedback: string | undefined,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const feedback = rawFeedback?.trim() || null;
  if (status === "NEEDS_REVISION" && !feedback) {
    throw new RequestError(422, "VALIDATION_FAILED", "Provide feedback when requesting a revision.", {
      feedback: "Feedback is required for a revision request.",
    });
  }
  if (feedback && feedback.length > MAX_FEEDBACK_LENGTH) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      feedback: `Use no more than ${MAX_FEEDBACK_LENGTH} characters.`,
    });
  }
  const current = await instructorSubmission(database, actor, submissionId);
  await accessibleRequirement(database, actor, current.requirement.id, "REVIEW");
  const canRequestRevision = current.status === "SUBMITTED" || current.status === "ACCEPTED";
  if (status === "ACCEPTED" ? current.status !== "SUBMITTED" : !canRequestRevision) {
    throw new RequestError(409, "SUBMISSION_ALREADY_REVIEWED", "Only a submitted version can be accepted; submitted or accepted versions can be sent for revision.");
  }
  const previousStatus = current.status;
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE requirement_submissions
      SET status = ?, feedback = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ? AND status = ?
        AND EXISTS (
          SELECT 1 FROM requirements r
          INNER JOIN classrooms c ON c.id = r.classroom_id
          WHERE r.id = requirement_submissions.requirement_id
            AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
        )
    `).bind(status, feedback, actor.userId, timestamp, submissionId, previousStatus, actor.userId, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'REQUIREMENT_SUBMISSION_REVIEWED', 'REQUIREMENT_SUBMISSION', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, submissionId, JSON.stringify({
      requirementId: current.requirement.id,
      status,
      previousStatus,
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "SUBMISSION_REVIEW_CONFLICT", "This submission changed before it could be reviewed. Refresh and try again.");
  }
  return instructorSubmission(database, actor, submissionId);
}
