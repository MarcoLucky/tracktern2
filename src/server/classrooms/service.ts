import { and, asc, desc, eq, sql } from "drizzle-orm";
import { classroomMemberships, classrooms, fileAssets, internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import type { CourseName } from "@/shared/courses";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_LENGTH = 8;
const INVITE_CODE_ATTEMPTS = 5;
const DEFAULT_ROSTER_PAGE_SIZE = 20;
const MAX_ROSTER_PAGE_SIZE = 50;

export type CreateClassroomInput = {
  name: string;
  course: CourseName;
  targetMinutes: number;
  semester: string;
  academicYear: string;
};

export type UpdateClassroomInput = Partial<Pick<
  CreateClassroomInput,
  "name" | "course" | "targetMinutes" | "semester" | "academicYear"
>>;

export type RosterPagination = { page: number; pageSize: number; total: number; totalPages: number };

function makeInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(INVITE_CODE_LENGTH));
  return Array.from(bytes, (byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length]).join("");
}

function makeId(): string {
  return crypto.randomUUID();
}

export async function listInstructorClassrooms(databaseBinding: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INSTRUCTOR");
  return createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      course: classrooms.course,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      inviteCode: classrooms.inviteCode,
      status: classrooms.status,
      archivedAt: classrooms.archivedAt,
      createdAt: classrooms.createdAt,
    })
    .from(classrooms)
    .where(eq(classrooms.instructorUserId, actor.userId))
    .orderBy(desc(classrooms.createdAt))
    .then((rows) => rows.map(({ archivedAt, ...classroom }) => ({
      ...classroom,
      inviteCode: classroom.status === "ACTIVE" && !archivedAt ? classroom.inviteCode : null,
    })));
}

function classroomImage(row: {
  imageId: string | null;
  imageName: string | null;
  imageMimeType: string | null;
  imageSizeBytes: number | null;
  imageCategory: string | null;
  imageScanStatus: string | null;
  imageCreatedAt: string | null;
}) {
  if (
    !row.imageId
    || row.imageCategory !== "CLASSROOM_IMAGE"
    || row.imageScanStatus !== "CLEAN"
    || !row.imageMimeType?.startsWith("image/")
    || row.imageSizeBytes === null
    || !row.imageCreatedAt
  ) return null;

  return {
    id: row.imageId,
    originalName: row.imageName ?? "Classroom image",
    mimeType: row.imageMimeType,
    sizeBytes: row.imageSizeBytes,
    category: "CLASSROOM_IMAGE" as const,
    createdAt: row.imageCreatedAt,
  };
}

export async function getInstructorClassroomDetail(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [row] = await createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      course: classrooms.course,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      inviteCode: classrooms.inviteCode,
      status: classrooms.status,
      archivedAt: classrooms.archivedAt,
      createdAt: classrooms.createdAt,
      updatedAt: classrooms.updatedAt,
      instructorFirstName: users.firstName,
      instructorLastName: users.lastName,
      instructorEmail: users.email,
      hasEvaluations: sql<number>`EXISTS (
        SELECT 1 FROM classroom_memberships cm
        INNER JOIN evaluations e ON e.membership_id = cm.id
        WHERE cm.classroom_id = ${classrooms.id}
      )`,
      imageId: fileAssets.id,
      imageName: fileAssets.originalName,
      imageMimeType: fileAssets.mimeType,
      imageSizeBytes: fileAssets.sizeBytes,
      imageCategory: fileAssets.category,
      imageScanStatus: fileAssets.scanStatus,
      imageCreatedAt: fileAssets.createdAt,
    })
    .from(classrooms)
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .leftJoin(fileAssets, eq(fileAssets.id, classrooms.imageFileId))
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
    .limit(1);
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const { archivedAt, hasEvaluations, ...details } = row;
  return {
    ...details,
    archivedAt,
    inviteCode: details.status === "ACTIVE" && !archivedAt ? details.inviteCode : null,
    image: classroomImage(row),
    targetHoursLocked: hasEvaluations === 1,
  };
}

export async function updateInstructorClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  input: UpdateClassroomInput,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [current] = await createDatabase(databaseBinding)
    .select({
      name: classrooms.name,
      course: classrooms.course,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      status: classrooms.status,
    })
    .from(classrooms)
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
    .limit(1);
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }

  const changes: Record<string, { from: string | number | null; to: string | number | null }> = {};
  const set: string[] = [];
  const values: Array<string | number | null> = [];
  const addChange = (column: string, key: string, from: string | number | null, to: string | number | null) => {
    if (from === to) return;
    set.push(`${column} = ?`);
    values.push(to);
    changes[key] = { from, to };
  };

  if (input.name !== undefined) addChange("name", "name", current.name, input.name.trim());
  if (input.course !== undefined) addChange("course", "course", current.course, input.course);
  if (input.targetMinutes !== undefined) addChange("target_minutes", "targetMinutes", current.targetMinutes, input.targetMinutes);
  if (input.semester !== undefined) addChange("semester", "semester", current.semester, input.semester.trim());
  if (input.academicYear !== undefined) addChange("academic_year", "academicYear", current.academicYear, input.academicYear.trim());
  const targetChanged = current.targetMinutes !== (input.targetMinutes ?? current.targetMinutes);
  if (targetChanged) {
    const evaluation = await databaseBinding.prepare(`
      SELECT 1 AS found FROM evaluations e
      INNER JOIN classroom_memberships cm ON cm.id = e.membership_id
      WHERE cm.classroom_id = ? LIMIT 1
    `).bind(classroomId).first<{ found: number }>();
    if (evaluation) {
      throw new RequestError(409, "TARGET_HOURS_LOCKED", "Target hours cannot change after an evaluation has been created.");
    }
  }

  if (set.length) {
    const now = new Date().toISOString();
    set.push("updated_at = ?");
    values.push(now, classroomId, actor.userId);
    const targetGuard = targetChanged
      ? " AND NOT EXISTS (SELECT 1 FROM evaluations e INNER JOIN classroom_memberships cm ON cm.id = e.membership_id WHERE cm.classroom_id = classrooms.id)"
      : "";
    const metadata = JSON.stringify({ changes, requestId: auditRequestId ?? null });
    const results = await databaseBinding.batch([
      databaseBinding.prepare(`
        UPDATE classrooms SET ${set.join(", ")}
        WHERE id = ? AND instructor_user_id = ? AND status = 'ACTIVE'${targetGuard}
      `).bind(...values),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_SETTINGS_UPDATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = ? AND c.instructor_user_id = ? AND c.status = 'ACTIVE'${targetGuard.replaceAll("classrooms.id", "c.id")}
        )
      `).bind(makeId(), actor.userId, classroomId, metadata, now, classroomId, actor.userId),
    ]);

    if (results[0].meta.changes !== 1) {
      const [latest] = await createDatabase(databaseBinding)
        .select({ status: classrooms.status })
        .from(classrooms)
        .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
        .limit(1);
      if (!latest) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
      if (latest.status !== "ACTIVE") throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
      if (targetChanged) throw new RequestError(409, "TARGET_HOURS_LOCKED", "Target hours cannot change after an evaluation has been created.");
      throw new RequestError(409, "CLASSROOM_UPDATE_CONFLICT", "The classroom settings could not be updated. Refresh and try again.");
    }
  }

  return getInstructorClassroomDetail(databaseBinding, actor, classroomId);
}

export async function rotateInstructorClassroomInviteCode(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS; attempt += 1) {
    const inviteCode = makeInviteCode();
    const now = new Date().toISOString();
    const results = await databaseBinding.batch([
      databaseBinding.prepare(`
        UPDATE classrooms SET invite_code = ?, updated_at = ?
        WHERE id = ? AND instructor_user_id = ? AND status = 'ACTIVE' AND archived_at IS NULL
          AND invite_code <> ?
          AND NOT EXISTS (SELECT 1 FROM classrooms other WHERE other.invite_code = ? AND other.id <> classrooms.id)
      `).bind(inviteCode, now, classroomId, actor.userId, inviteCode, inviteCode),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_INVITE_CODE_ROTATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (
          SELECT 1 FROM classrooms
          WHERE id = ? AND instructor_user_id = ? AND status = 'ACTIVE'
            AND invite_code = ? AND updated_at = ?
        )
      `).bind(
        makeId(), actor.userId, classroomId, JSON.stringify({ requestId: auditRequestId ?? null }), now,
        classroomId, actor.userId, inviteCode, now,
      ),
    ]);
    if (results[0].meta.changes === 1) return { classroomId, inviteCode, rotatedAt: now };

    const [classroom] = await createDatabase(databaseBinding)
      .select({ status: classrooms.status })
      .from(classrooms)
      .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
      .limit(1);
    if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    if (classroom.status !== "ACTIVE") {
      throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
    }
  }
  throw new RequestError(503, "INVITE_CODE_UNAVAILABLE", "A classroom code could not be generated. Please try again.");
}

export async function archiveInstructorClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [current] = await createDatabase(databaseBinding)
    .select({ status: classrooms.status })
    .from(classrooms)
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
    .limit(1);
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "This classroom is already archived.");
  }

  const archivedAt = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE classrooms SET status = 'ARCHIVED', archived_at = ?, updated_at = ?
      WHERE id = ? AND instructor_user_id = ? AND status = 'ACTIVE' AND archived_at IS NULL
    `).bind(archivedAt, archivedAt, classroomId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_ARCHIVED', 'CLASSROOM', ?, ?, NULL, ?
      WHERE EXISTS (
        SELECT 1 FROM classrooms
        WHERE id = ? AND instructor_user_id = ? AND status = 'ARCHIVED' AND archived_at = ?
      )
    `).bind(
      makeId(), actor.userId, classroomId,
      JSON.stringify({ preservedHistory: true, requestId: auditRequestId ?? null }), archivedAt,
      classroomId, actor.userId, archivedAt,
    ),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "This classroom is already archived.");
  }
  return { classroomId, status: "ARCHIVED" as const, archivedAt };
}

export async function createInstructorClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  input: CreateClassroomInput,
) {
  requireRole(actor, "INSTRUCTOR");
  const now = new Date().toISOString();

  for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS; attempt += 1) {
    const id = makeId();
    const inviteCode = makeInviteCode();
    const [inserted] = await databaseBinding.batch([
      databaseBinding.prepare(`
        INSERT INTO classrooms (
          id, instructor_user_id, name, course, target_minutes, semester,
          academic_year, invite_code, status, created_at, updated_at, archived_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL)
        ON CONFLICT(invite_code) DO NOTHING
      `).bind(
        id,
        actor.userId,
        input.name,
        input.course,
        input.targetMinutes,
        input.semester,
        input.academicYear,
        inviteCode,
        now,
        now,
      ),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_CREATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (SELECT 1 FROM classrooms WHERE id = ?)
      `).bind(
        makeId(),
        actor.userId,
        id,
        JSON.stringify({ name: input.name, course: input.course, semester: input.semester, academicYear: input.academicYear }),
        now,
        id,
      ),
    ]);

    if (inserted.meta.changes === 1) {
      return {
        id,
        name: input.name,
        course: input.course,
        targetMinutes: input.targetMinutes,
        semester: input.semester,
        academicYear: input.academicYear,
        inviteCode,
        status: "ACTIVE" as const,
        createdAt: now,
      };
    }
  }

  throw new RequestError(503, "INVITE_CODE_UNAVAILABLE", "A classroom code could not be generated. Please try again.");
}

export async function listInternClassrooms(databaseBinding: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INTERN");
  return createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      course: classrooms.course,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      classroomStatus: classrooms.status,
      membershipStatus: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      instructorFirstName: users.firstName,
      instructorLastName: users.lastName,
      instructorEmail: users.email,
      imageId: fileAssets.id,
      imageName: fileAssets.originalName,
      imageMimeType: fileAssets.mimeType,
      imageSizeBytes: fileAssets.sizeBytes,
      imageCategory: fileAssets.category,
      imageScanStatus: fileAssets.scanStatus,
      imageCreatedAt: fileAssets.createdAt,
    })
    .from(classroomMemberships)
    .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .leftJoin(fileAssets, eq(fileAssets.id, classrooms.imageFileId))
    .where(eq(classroomMemberships.internUserId, actor.userId))
    .orderBy(desc(classroomMemberships.joinedAt))
    .then((rows) => rows.map((row) => {
      const {
        imageId,
        imageName,
        imageMimeType,
        imageSizeBytes,
        imageCategory,
        imageScanStatus,
        imageCreatedAt,
        ...details
      } = row;
      return {
        ...details,
        image: classroomImage({ imageId, imageName, imageMimeType, imageSizeBytes, imageCategory, imageScanStatus, imageCreatedAt }),
      };
    }));
}

export async function getInternClassroomView(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INTERN");
  const [classroom] = await createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      course: classrooms.course,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      classroomStatus: classrooms.status,
      membershipStatus: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      instructorFirstName: users.firstName,
      instructorLastName: users.lastName,
      instructorEmail: users.email,
      imageId: fileAssets.id,
      imageName: fileAssets.originalName,
      imageMimeType: fileAssets.mimeType,
      imageSizeBytes: fileAssets.sizeBytes,
      imageCategory: fileAssets.category,
      imageScanStatus: fileAssets.scanStatus,
      imageCreatedAt: fileAssets.createdAt,
    })
    .from(classroomMemberships)
    .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .leftJoin(fileAssets, eq(fileAssets.id, classrooms.imageFileId))
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const {
    imageId,
    imageName,
    imageMimeType,
    imageSizeBytes,
    imageCategory,
    imageScanStatus,
    imageCreatedAt,
    ...details
  } = classroom;
  return {
    ...details,
    image: classroomImage({ imageId, imageName, imageMimeType, imageSizeBytes, imageCategory, imageScanStatus, imageCreatedAt }),
  };
}

export async function joinClassroomByCode(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  rawCode: string,
) {
  requireRole(actor, "INTERN");
  const code = rawCode.trim().toUpperCase();
  const membershipId = makeId();
  const joinedAt = new Date().toISOString();
  const [inserted] = await databaseBinding.batch([
    databaseBinding.prepare(`
      INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at, ended_at)
      SELECT ?, classrooms.id, ?, 'ACTIVE', ?, NULL
      FROM classrooms
      WHERE classrooms.invite_code = ?
        AND classrooms.status = 'ACTIVE'
        AND classrooms.archived_at IS NULL
        AND classrooms.course IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM intern_profiles
          WHERE intern_profiles.user_id = ? AND intern_profiles.course = classrooms.course
        )
        AND NOT EXISTS (
          SELECT 1 FROM classroom_memberships
          WHERE classroom_memberships.intern_user_id = ? AND classroom_memberships.status = 'ACTIVE'
        )
      ON CONFLICT DO NOTHING
    `).bind(membershipId, actor.userId, joinedAt, code, actor.userId, actor.userId),
  ]);

  if (inserted.meta.changes === 1) {
    return { membershipId, classroomId: await getClassroomId(databaseBinding, code), joinedAt };
  }

  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, status: classrooms.status, archivedAt: classrooms.archivedAt, course: classrooms.course })
    .from(classrooms)
    .where(eq(classrooms.inviteCode, code))
    .limit(1);
  if (!classroom) throw new RequestError(404, "INVALID_INVITE_CODE", "That classroom code was not found. Check the code with your Instructor.");
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(410, "CLASSROOM_CLOSED", "This classroom is closed. Ask the Instructor for an active classroom code.");
  }

  const [existing] = await createDatabase(databaseBinding)
    .select({ status: classroomMemberships.status })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.classroomId, classroom.id),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .limit(1);
  if (existing) throw new RequestError(409, "ALREADY_JOINED", "You already have a membership record for this classroom.");

  const [active] = await createDatabase(databaseBinding)
    .select({ id: classroomMemberships.id })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.internUserId, actor.userId),
      eq(classroomMemberships.status, "ACTIVE"),
    ))
    .limit(1);
  if (active) {
    throw new RequestError(409, "ACTIVE_CLASSROOM_EXISTS", "You are already enrolled in another classroom. Ask that classroom's Instructor to end your membership before joining this one.");
  }

  if (!classroom.course) {
    throw new RequestError(409, "CLASSROOM_COURSE_NOT_SET", "This classroom has no course assigned. Ask the Instructor to select a course before joining.");
  }
  const [internProfile] = await createDatabase(databaseBinding)
    .select({ course: internProfiles.course })
    .from(internProfiles)
    .where(eq(internProfiles.userId, actor.userId))
    .limit(1);
  if (!internProfile?.course) {
    throw new RequestError(409, "INTERN_COURSE_REQUIRED", "Select your course in account settings before joining a classroom.");
  }
  if (internProfile.course !== classroom.course) {
    throw new RequestError(403, "CLASSROOM_COURSE_MISMATCH", "This classroom only accepts Interns with its selected course. Update your course in account settings or ask the Instructor to review the classroom course.");
  }

  throw new RequestError(409, "CLASSROOM_JOIN_CONFLICT", "This classroom could not be joined. Refresh and try again.");
}

async function getClassroomId(databaseBinding: D1Database, code: string): Promise<string> {
  const result = await databaseBinding.prepare("SELECT id FROM classrooms WHERE invite_code = ? LIMIT 1")
    .bind(code)
    .first<{ id: string }>();
  if (!result) throw new RequestError(409, "CLASSROOM_JOIN_CONFLICT", "This classroom could not be joined. Refresh and try again.");
  return result.id;
}

export async function getInstructorClassroomRoster(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: { page?: number; pageSize?: number } = {},
) {
  requireRole(actor, "INSTRUCTOR");
  const requestedPage = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(options.pageSize ?? DEFAULT_ROSTER_PAGE_SIZE, MAX_ROSTER_PAGE_SIZE);
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, instructorUserId: classrooms.instructorUserId })
    .from(classrooms)
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classrooms.instructorUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const totalResult = await databaseBinding.prepare(
    "SELECT COUNT(*) AS total FROM classroom_memberships WHERE classroom_id = ?",
  ).bind(classroomId).first<{ total: number }>();
  const total = totalResult?.total ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(requestedPage, totalPages) : 1;
  const offset = (page - 1) * pageSize;
  const interns = await createDatabase(databaseBinding)
    .select({
      membershipId: classroomMemberships.id,
      status: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      firstName: users.firstName,
      lastName: users.lastName,
      internCode: internProfiles.internCode,
      course: internProfiles.course,
      companyName: internProfiles.companyName,
      companyLocation: internProfiles.companyLocation,
    })
    .from(classroomMemberships)
    .innerJoin(internProfiles, eq(internProfiles.userId, classroomMemberships.internUserId))
    .innerJoin(users, eq(users.id, classroomMemberships.internUserId))
    .where(eq(classroomMemberships.classroomId, classroomId))
    .orderBy(desc(classroomMemberships.joinedAt), asc(internProfiles.internCode), asc(classroomMemberships.id))
    .limit(pageSize)
    .offset(offset);

  const pagination: RosterPagination = { page, pageSize, total, totalPages };
  return { classroomId, interns, pagination };
}

export async function unenrollInstructorIntern(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  membershipId: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, status: classrooms.status })
    .from(classrooms)
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classrooms.instructorUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (classroom.status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }

  const endedAt = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE classroom_memberships
      SET status = 'LEFT', ended_at = ?
      WHERE id = ? AND classroom_id = ? AND status = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = classroom_memberships.classroom_id
            AND c.instructor_user_id = ? AND c.status = 'ACTIVE'
        )
    `).bind(endedAt, membershipId, classroomId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_INTERN_UNENROLLED', 'CLASSROOM_MEMBERSHIP', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(
      makeId(),
      actor.userId,
      membershipId,
      JSON.stringify({ classroomId, endedAt, preservedHistory: true, requestId: auditRequestId ?? null }),
      endedAt,
    ),
  ]);
  if (results[0].meta.changes === 1) return { membershipId, status: "LEFT" as const, endedAt };

  const [membership] = await createDatabase(databaseBinding)
    .select({ status: classroomMemberships.status })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.id, membershipId),
      eq(classroomMemberships.classroomId, classroomId),
    ))
    .limit(1);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "This Intern is no longer actively enrolled in the classroom.");
}
