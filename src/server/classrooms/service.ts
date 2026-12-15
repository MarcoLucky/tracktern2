import { and, desc, eq, sql } from "drizzle-orm";
import { classroomMemberships, classrooms, fileAssets, internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import type { CourseName } from "@/shared/courses";
import { requireInstructorClassroomOwner, requireInstructorClassroomAccess, requireInstructorClassroomManager } from "@/server/dal/access";
import { getMembershipProgresses } from "@/server/attendance/progress";
import { getInternArchiveSnapshot, INSERT_CLASSROOM_ARCHIVE_SNAPSHOTS } from "@/server/classrooms/archive-snapshot";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_LENGTH = 8;
const INVITE_CODE_ATTEMPTS = 5;
const DEFAULT_ROSTER_PAGE_SIZE = 25;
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

function campusLocalDate(value: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const selected = parts.find((item) => item.type === type);
    if (!selected) throw new Error(`The campus clock did not provide ${type}.`);
    return selected.value;
  };
  return `${part("year")}-${part("month")}-${part("day")}`;
}

type RosterAttendanceStatus = "OPEN" | "COMPLETE" | "FLAGGED";
type RosterMembershipStatus = "ACTIVE" | "COMPLETED" | "LEFT";

function rosterAttendanceStatus(value: string | null): RosterAttendanceStatus | null {
  if (value === null) return null;
  if (value === "OPEN" || value === "COMPLETE" || value === "FLAGGED") return value;
  throw new Error("The attendance record has an invalid status.");
}

export async function listInstructorClassrooms(databaseBinding: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INSTRUCTOR");
  const rows = await databaseBinding.prepare(`
    SELECT c.id, c.name, c.course, c.target_minutes AS targetMinutes,
      c.semester, c.academic_year AS academicYear, c.invite_code AS inviteCode,
      c.status, c.archived_at AS archivedAt, c.created_at AS createdAt,
      CASE WHEN c.instructor_user_id = ? THEN 'OWNED' ELSE 'ASSIGNED' END AS accessType,
      CASE WHEN c.instructor_user_id = ? THEN 'OWNER' ELSE (
        SELECT ci.permission FROM classroom_instructors ci
        WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? LIMIT 1
      ) END AS permission,
      (SELECT ci.status FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? LIMIT 1) AS invitationStatus,
      (SELECT ci.id FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? LIMIT 1) AS assignmentId
    FROM classrooms c
    WHERE c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ?
    )
    ORDER BY c.created_at DESC
  `).bind(actor.userId, actor.userId, actor.userId, actor.userId, actor.userId, actor.userId, actor.userId).all<{
    id: string; name: string; course: string | null; targetMinutes: number; semester: string; academicYear: string;
    inviteCode: string; status: string; archivedAt: string | null; createdAt: string;
    accessType: "OWNED" | "ASSIGNED"; permission: "OWNER" | "VIEW_ONLY" | "EDIT";
    invitationStatus: "PENDING" | "ACCEPTED" | null; assignmentId: string | null;
  }>();
  return rows.results.map(({ archivedAt, ...classroom }) => ({
      ...classroom,
      inviteCode: classroom.accessType === "OWNED" && classroom.status === "ACTIVE" && !archivedAt ? classroom.inviteCode : null,
    }));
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
  const access = await requireInstructorClassroomAccess(databaseBinding, actor, classroomId);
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
    .where(eq(classrooms.id, classroomId))
    .limit(1);
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const { archivedAt, hasEvaluations, ...details } = row;
  return {
    ...details,
    archivedAt,
    inviteCode: details.status === "ACTIVE" && !archivedAt ? details.inviteCode : null,
    image: classroomImage(row),
    targetHoursLocked: hasEvaluations === 1,
    accessType: access === "OWNER" ? "OWNED" : "ASSIGNED",
    permission: access,
  };
}

export async function updateInstructorClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  input: UpdateClassroomInput,
  auditRequestId?: string,
) {
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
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
    .where(eq(classrooms.id, classroomId))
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
    values.push(now, classroomId, actor.userId, actor.userId);
    const targetGuard = targetChanged
      ? " AND NOT EXISTS (SELECT 1 FROM evaluations e INNER JOIN classroom_memberships cm ON cm.id = e.membership_id WHERE cm.classroom_id = classrooms.id)"
      : "";
    const metadata = JSON.stringify({ changes, requestId: auditRequestId ?? null });
    const results = await databaseBinding.batch([
      databaseBinding.prepare(`
        UPDATE classrooms SET ${set.join(", ")}
        WHERE id = ? AND status = 'ACTIVE' AND (instructor_user_id = ? OR EXISTS (
          SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = classrooms.id
            AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
        ))${targetGuard}
      `).bind(...values),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_SETTINGS_UPDATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = ? AND c.status = 'ACTIVE' AND (c.instructor_user_id = ? OR EXISTS (
            SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
              AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
          ))${targetGuard.replaceAll("classrooms.id", "c.id")}
        )
      `).bind(makeId(), actor.userId, classroomId, metadata, now, classroomId, actor.userId, actor.userId),
    ]);

    if (results[0].meta.changes !== 1) {
      const [latest] = await createDatabase(databaseBinding)
        .select({ status: classrooms.status })
        .from(classrooms)
        .where(eq(classrooms.id, classroomId))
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
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
  for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS; attempt += 1) {
    const inviteCode = makeInviteCode();
    const now = new Date().toISOString();
    const results = await databaseBinding.batch([
      databaseBinding.prepare(`
        UPDATE classrooms SET invite_code = ?, updated_at = ?
        WHERE id = ? AND status = 'ACTIVE' AND archived_at IS NULL AND (instructor_user_id = ? OR EXISTS (
          SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = classrooms.id
            AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
        ))
          AND invite_code <> ?
          AND NOT EXISTS (SELECT 1 FROM classrooms other WHERE other.invite_code = ? AND other.id <> classrooms.id)
      `).bind(inviteCode, now, classroomId, actor.userId, actor.userId, inviteCode, inviteCode),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_INVITE_CODE_ROTATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (
          SELECT 1 FROM classrooms
          WHERE id = ? AND status = 'ACTIVE' AND (instructor_user_id = ? OR EXISTS (
            SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = classrooms.id
              AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
          ))
            AND invite_code = ? AND updated_at = ?
        )
      `).bind(
        makeId(), actor.userId, classroomId, JSON.stringify({ requestId: auditRequestId ?? null }), now,
        classroomId, actor.userId, actor.userId, inviteCode, now,
      ),
    ]);
    if (results[0].meta.changes === 1) return { classroomId, inviteCode, rotatedAt: now };

    const [classroom] = await createDatabase(databaseBinding)
      .select({ status: classrooms.status })
      .from(classrooms)
      .where(eq(classrooms.id, classroomId))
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
  await requireInstructorClassroomOwner(databaseBinding, actor, classroomId);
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
    databaseBinding.prepare(INSERT_CLASSROOM_ARCHIVE_SNAPSHOTS).bind(archivedAt, classroomId, actor.userId),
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
  if (results[1].meta.changes !== 1) {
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
  const snapshot = await getInternArchiveSnapshot(databaseBinding, actor.userId, classroomId);
  if (snapshot) return JSON.parse(snapshot.detail_json) as Record<string, unknown>;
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

export async function leaveInternClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INTERN");
  const membership = await databaseBinding.prepare(`
    SELECT id, status FROM classroom_memberships
    WHERE classroom_id = ? AND intern_user_id = ? LIMIT 1
  `).bind(classroomId, actor.userId).first<{ id: string; status: string }>();
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested classroom membership was not found.");
  if (membership.status !== "ACTIVE") {
    throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "You are no longer actively enrolled in this classroom.");
  }

  const endedAt = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE classroom_memberships
      SET status = 'LEFT', ended_at = ?
      WHERE id = ? AND classroom_id = ? AND intern_user_id = ? AND status = 'ACTIVE'
        AND NOT EXISTS (
          SELECT 1 FROM attendance_records a
          WHERE a.membership_id = classroom_memberships.id AND a.status = 'OPEN' AND a.time_out_at IS NULL
        )
    `).bind(endedAt, membership.id, classroomId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'INTERN_LEFT_CLASSROOM', 'CLASSROOM_MEMBERSHIP', ?, ?, ?
      WHERE changes() = 1
    `).bind(
      makeId(), actor.userId, membership.id,
      JSON.stringify({ classroomId, endedAt, preservedHistory: true, requestId: auditRequestId ?? null }), endedAt,
    ),
  ]);
  if (results[0].meta.changes === 1) {
    return { membershipId: membership.id, status: "LEFT" as const, endedAt };
  }

  const openAttendance = await databaseBinding.prepare(`
    SELECT 1 AS found FROM attendance_records
    WHERE membership_id = ? AND status = 'OPEN' AND time_out_at IS NULL LIMIT 1
  `).bind(membership.id).first<{ found: number }>();
  if (openAttendance) {
    throw new RequestError(409, "ATTENDANCE_OPEN_CANNOT_LEAVE", "Time out before leaving this classroom so your open attendance session can be closed.");
  }
  throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "Your classroom membership changed. Refresh and try again.");
}

async function getClassroomId(databaseBinding: D1Database, code: string): Promise<string> {
  const result = await databaseBinding.prepare("SELECT id FROM classrooms WHERE invite_code = ? LIMIT 1")
    .bind(code)
    .first<{ id: string }>();
  if (!result) throw new RequestError(409, "CLASSROOM_JOIN_CONFLICT", "This classroom could not be joined. Refresh and try again.");
  return result.id;
}

export async function addInstructorClassroomIntern(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  internCode: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
  const classroom = await databaseBinding.prepare(`
    SELECT id, status, archived_at, course FROM classrooms
    WHERE id = ? LIMIT 1
  `).bind(classroomId).first<{
    id: string;
    status: string;
    archived_at: string | null;
    course: string | null;
  }>();
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (classroom.status !== "ACTIVE" || classroom.archived_at) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }

  const intern = await databaseBinding.prepare(`
    SELECT p.user_id, p.intern_code, p.course, u.first_name, u.last_name, u.role, u.status
    FROM intern_profiles p
    INNER JOIN users u ON u.id = p.user_id
    WHERE p.intern_code = ? LIMIT 1
  `).bind(internCode).first<{
    user_id: string;
    intern_code: string;
    course: string | null;
    first_name: string;
    last_name: string;
    role: string;
    status: string;
  }>();
  if (!intern) throw new RequestError(404, "INTERN_NOT_FOUND", "No Intern was found with that ID.");
  if (intern.role !== "INTERN" || intern.status !== "ACTIVE") {
    throw new RequestError(409, "INTERN_NOT_ACTIVE", "Only active Intern accounts can be added to a classroom.");
  }
  if (!classroom.course) {
    throw new RequestError(409, "CLASSROOM_COURSE_NOT_SET", "This classroom has no course assigned. Ask the Instructor to select a course before adding Interns.");
  }
  if (!intern.course) {
    throw new RequestError(409, "INTERN_COURSE_REQUIRED", "This Intern must select a course before joining a classroom.");
  }
  if (intern.course !== classroom.course) {
    throw new RequestError(403, "CLASSROOM_COURSE_MISMATCH", "This classroom only accepts Interns with its selected course.");
  }

  const existing = await databaseBinding.prepare(`
    SELECT id FROM classroom_memberships WHERE classroom_id = ? AND intern_user_id = ? LIMIT 1
  `).bind(classroomId, intern.user_id).first<{ id: string }>();
  if (existing) throw new RequestError(409, "ALREADY_JOINED", "This Intern already has a membership record for the classroom.");

  const activeMembership = await databaseBinding.prepare(`
    SELECT id FROM classroom_memberships WHERE intern_user_id = ? AND status = 'ACTIVE' LIMIT 1
  `).bind(intern.user_id).first<{ id: string }>();
  if (activeMembership) {
    throw new RequestError(409, "ACTIVE_CLASSROOM_EXISTS", "This Intern is already enrolled in another classroom.");
  }

  const membershipId = makeId();
  const joinedAt = new Date().toISOString();
  const result = await databaseBinding.batch([
    databaseBinding.prepare(`
      INSERT INTO classroom_memberships (
        id, classroom_id, intern_user_id, status, joined_at, ended_at, weekend_attendance_enabled
      )
      SELECT ?, c.id, p.user_id, 'ACTIVE', ?, NULL, 0
      FROM classrooms c
      INNER JOIN intern_profiles p ON p.intern_code = ?
      INNER JOIN users u ON u.id = p.user_id
      WHERE c.id = ? AND c.status = 'ACTIVE' AND c.archived_at IS NULL
        AND (c.instructor_user_id = ? OR EXISTS (
          SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
            AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
        ))
        AND c.course IS NOT NULL AND p.course = c.course
        AND u.role = 'INTERN' AND u.status = 'ACTIVE'
        AND NOT EXISTS (
          SELECT 1 FROM classroom_memberships m
          WHERE m.classroom_id = c.id AND m.intern_user_id = p.user_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM classroom_memberships m
          WHERE m.intern_user_id = p.user_id AND m.status = 'ACTIVE'
        )
      ON CONFLICT DO NOTHING
    `).bind(membershipId, joinedAt, internCode, classroomId, actor.userId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_INTERN_ADDED', 'CLASSROOM_MEMBERSHIP', ?, ?, NULL, ?
      WHERE EXISTS (
        SELECT 1 FROM classroom_memberships
        WHERE id = ? AND classroom_id = ? AND intern_user_id = ? AND status = 'ACTIVE'
      )
    `).bind(
      makeId(),
      actor.userId,
      membershipId,
      JSON.stringify({ classroomId, internCode, addedByInstructor: true, requestId: auditRequestId ?? null }),
      joinedAt,
      membershipId,
      classroomId,
      intern.user_id,
    ),
  ]);
  if (result[0].meta.changes !== 1) {
    throw new RequestError(409, "CLASSROOM_ADD_CONFLICT", "The Intern could not be added because their membership changed. Refresh and try again.");
  }

  return {
    membershipId,
    classroomId,
    joinedAt,
    intern: {
      id: intern.user_id,
      firstName: intern.first_name,
      lastName: intern.last_name,
      internCode: intern.intern_code,
    },
  };
}

export async function getInstructorClassroomRoster(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  timezone: string,
  options: {
    page?: number;
    pageSize?: number;
    search?: string;
    attendanceStatus?: RosterAttendanceStatus | "NONE";
  } = {},
) {
  const access = await requireInstructorClassroomAccess(databaseBinding, actor, classroomId);
  const requestedPage = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(options.pageSize ?? DEFAULT_ROSTER_PAGE_SIZE, MAX_ROSTER_PAGE_SIZE);
  const [classroom] = await createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      instructorUserId: classrooms.instructorUserId,
    })
    .from(classrooms)
    .where(eq(classrooms.id, classroomId))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const today = campusLocalDate(new Date(), timezone);
  const where: string[] = ["m.classroom_id = ?"];
  const values: string[] = [classroomId];
  if (options.search) {
    where.push("(instr(lower(u.first_name || ' ' || u.last_name), lower(?)) > 0 OR instr(lower(p.intern_code), lower(?)) > 0)");
    values.push(options.search, options.search);
  }
  const todayStatusSql = `(SELECT a.status FROM attendance_records a
    WHERE a.membership_id = m.id AND a.attendance_date = ?
    ORDER BY a.time_in_at DESC, a.id DESC LIMIT 1)`;
  if (options.attendanceStatus === "NONE") {
    where.push(`NOT EXISTS (
      SELECT 1 FROM attendance_records a
      WHERE a.membership_id = m.id AND a.attendance_date = ?
    )`);
    values.push(today);
  } else if (options.attendanceStatus) {
    where.push(`${todayStatusSql} = ?`);
    values.push(today, options.attendanceStatus);
  }
  const whereSql = where.join(" AND ");
  const totalResult = await databaseBinding.prepare(`
    SELECT COUNT(*) AS total
    FROM classroom_memberships m
    INNER JOIN intern_profiles p ON p.user_id = m.intern_user_id
    INNER JOIN users u ON u.id = m.intern_user_id
    WHERE ${whereSql}
  `).bind(...values).first<{ total: number }>();
  const total = totalResult?.total ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(requestedPage, totalPages) : 1;
  const offset = (page - 1) * pageSize;
  const [rosterResult, summaryResult] = await Promise.all([
    databaseBinding.prepare(`
      SELECT m.id AS membership_id, m.status, m.joined_at, m.ended_at, m.weekend_attendance_enabled,
        EXISTS (
          SELECT 1 FROM attendance_records a
          WHERE a.membership_id = m.id AND a.status = 'OPEN' AND a.time_out_at IS NULL
            AND strftime('%w', a.attendance_date) IN ('0', '6')
        ) AS has_open_weekend_attendance,
        u.first_name, u.last_name, u.email, p.contact_number, p.profile_file_id, p.intern_code, p.course,
        p.company_name, p.company_location,
        ${todayStatusSql} AS attendance_status
      FROM classroom_memberships m
      INNER JOIN intern_profiles p ON p.user_id = m.intern_user_id
      INNER JOIN users u ON u.id = m.intern_user_id
      WHERE ${whereSql}
      ORDER BY m.joined_at DESC, p.intern_code ASC, m.id ASC
      LIMIT ? OFFSET ?
    `).bind(today, ...values, pageSize, offset)
      .all<{
        membership_id: string;
        status: RosterMembershipStatus;
        joined_at: string;
        ended_at: string | null;
        weekend_attendance_enabled: number;
        has_open_weekend_attendance: number;
        first_name: string;
        last_name: string;
        email: string;
        contact_number: string | null;
        profile_file_id: string | null;
        intern_code: string;
        course: string | null;
        company_name: string | null;
        company_location: string | null;
        attendance_status: string | null;
      }>(),
    databaseBinding.prepare(`
      SELECT COUNT(DISTINCT CASE WHEN m.status = 'ACTIVE' THEN m.id END) AS total_interns,
        COUNT(DISTINCT CASE WHEN m.status = 'ACTIVE' AND m.weekend_attendance_enabled = 1 THEN m.id END) AS weekend_enabled,
        COUNT(DISTINCT CASE WHEN m.status = 'ACTIVE' AND a.id IS NOT NULL THEN m.id END) AS currently_time_in,
        COUNT(DISTINCT CASE WHEN m.status = 'ACTIVE' AND a.status = 'OPEN' AND a.time_out_at IS NULL THEN m.id END) AS on_duty_now
      FROM classroom_memberships m
      LEFT JOIN attendance_records a ON a.membership_id = m.id AND a.attendance_date = ?
      WHERE m.classroom_id = ?
    `).bind(today, classroomId)
      .first<{
        total_interns: number;
        weekend_enabled: number;
        currently_time_in: number;
        on_duty_now: number;
      }>(),
  ]);
  const progressByMembership = await getMembershipProgresses(
    databaseBinding,
    rosterResult.results.map((intern) => intern.membership_id),
  );

  const pagination: RosterPagination = { page, pageSize, total, totalPages };
  return {
    classroomId,
    permission: access,
    interns: rosterResult.results.map((intern) => {
      const progress = progressByMembership.get(intern.membership_id)!;
      return {
        ...progress,
        renderedHours: (progress.renderedMinutes / 60).toFixed(2),
        remainingHours: (progress.remainingMinutes / 60).toFixed(2),
        membershipId: intern.membership_id,
        status: intern.status,
        joinedAt: intern.joined_at,
        endedAt: intern.ended_at,
        weekendAttendanceEnabled: intern.weekend_attendance_enabled === 1,
        hasOpenWeekendAttendance: intern.has_open_weekend_attendance === 1,
        firstName: intern.first_name,
        lastName: intern.last_name,
        email: intern.email,
        contactNumber: intern.contact_number,
        profileImageId: intern.profile_file_id,
        internCode: intern.intern_code,
        course: intern.course,
        companyName: intern.company_name,
        companyLocation: intern.company_location,
        attendanceStatus: rosterAttendanceStatus(intern.attendance_status),
      };
    }),
    summary: {
      totalInterns: Number(summaryResult?.total_interns ?? 0),
      weekendAttendanceEnabled: Number(summaryResult?.weekend_enabled ?? 0),
      todayTimeIn: Number(summaryResult?.currently_time_in ?? 0),
      onDutyNow: Number(summaryResult?.on_duty_now ?? 0),
    },
    pagination,
  };
}

export async function updateInstructorMembershipWeekendAttendance(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  membershipId: string,
  enabled: boolean,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
  const membership = await databaseBinding.prepare(`
    SELECT m.id, m.status, m.weekend_attendance_enabled, c.status AS classroom_status
    FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id = m.classroom_id
    WHERE m.id = ? AND m.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
        AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
    ))
    LIMIT 1
  `).bind(membershipId, classroomId, actor.userId, actor.userId).first<{
    id: string;
    status: string;
    weekend_attendance_enabled: number;
    classroom_status: string;
  }>();
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (membership.classroom_status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  if (membership.status !== "ACTIVE") {
    throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "Weekend attendance can only be changed for an active membership.");
  }

  const previousEnabled = membership.weekend_attendance_enabled === 1;
  if (previousEnabled === enabled) {
    return { membershipId, weekendAttendanceEnabled: previousEnabled };
  }

  const now = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE classroom_memberships
      SET weekend_attendance_enabled = ?
      WHERE id = ? AND classroom_id = ? AND status = 'ACTIVE'
        AND weekend_attendance_enabled = ?
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = classroom_memberships.classroom_id
            AND c.status = 'ACTIVE' AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
        AND (
          ? = 1 OR NOT EXISTS (
            SELECT 1 FROM attendance_records a
            WHERE a.membership_id = classroom_memberships.id
              AND a.status = 'OPEN' AND a.time_out_at IS NULL
              AND strftime('%w', a.attendance_date) IN ('0', '6')
          )
        )
    `).bind(
      enabled ? 1 : 0,
      membershipId,
      classroomId,
      previousEnabled ? 1 : 0,
      actor.userId,
      actor.userId,
      enabled ? 1 : 0,
    ),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_WEEKEND_ATTENDANCE_UPDATED', 'CLASSROOM_MEMBERSHIP', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(
      makeId(),
      actor.userId,
      membershipId,
      JSON.stringify({
        classroomId,
        previousWeekendAttendanceEnabled: previousEnabled,
        weekendAttendanceEnabled: enabled,
        requestId: auditRequestId ?? null,
      }),
      now,
    ),
  ]);
  if (results[0].meta.changes === 1) {
    return { membershipId, weekendAttendanceEnabled: enabled };
  }

  if (!enabled) {
    const openWeekendAttendance = await databaseBinding.prepare(`
      SELECT 1 AS found
      FROM attendance_records
      WHERE membership_id = ? AND status = 'OPEN' AND time_out_at IS NULL
        AND strftime('%w', attendance_date) IN ('0', '6')
      LIMIT 1
    `).bind(membershipId).first<{ found: number }>();
    if (openWeekendAttendance) {
      throw new RequestError(
        409,
        "ATTENDANCE_WEEKEND_RECORD_OPEN",
        "The Intern must time out of the open weekend attendance record before weekend attendance can be disabled.",
      );
    }
  }

  const current = await databaseBinding.prepare(`
    SELECT m.weekend_attendance_enabled, m.status, c.status AS classroom_status
    FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id = m.classroom_id
    WHERE m.id = ? AND m.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
        AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
    ))
    LIMIT 1
  `).bind(membershipId, classroomId, actor.userId, actor.userId).first<{
    weekend_attendance_enabled: number;
    status: string;
    classroom_status: string;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.classroom_status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  if (current.status !== "ACTIVE") {
    throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "Weekend attendance can only be changed for an active membership.");
  }
  if ((current.weekend_attendance_enabled === 1) === enabled) {
    return { membershipId, weekendAttendanceEnabled: enabled };
  }
  throw new RequestError(409, "MEMBERSHIP_POLICY_CHANGED", "The membership policy changed. Refresh the roster and try again.");
}

export async function unenrollInstructorIntern(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  membershipId: string,
  auditRequestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, status: classrooms.status })
    .from(classrooms)
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classrooms.id, classroomId),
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
            AND c.status = 'ACTIVE' AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
    `).bind(endedAt, membershipId, classroomId, actor.userId, actor.userId),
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
