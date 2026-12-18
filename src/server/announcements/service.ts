import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { announcementFiles, announcements, classroomMemberships, classrooms, fileAssets, users } from "@/db/schema";
import { createDatabase, type D1QueryBinding } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { deleteFile, type FileServiceEnvironment } from "@/server/files/service";
import { FILE_POLICIES, type FileMetadataDto } from "@/shared/files";
import { requireInstructorClassroomAccess, requireInstructorClassroomManager } from "@/server/dal/access";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 50;

export type AnnouncementInput = { title: string; body: string; attachmentIds?: string[] };
export type AnnouncementUpdate = Partial<AnnouncementInput>;
export type AnnouncementPagination = { page: number; pageSize: number; total: number; totalPages: number };

type PaginationOptions = { page?: number; pageSize?: number };

function makeId(): string {
  return crypto.randomUUID();
}

function pagination(options: PaginationOptions, total: number) {
  const requestedPage = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(Math.max(1, options.pageSize ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(requestedPage, totalPages) : 1;
  return { page, pageSize, total, totalPages, offset: (page - 1) * pageSize };
}

function cleanInput(input: AnnouncementInput): AnnouncementInput {
  return { title: input.title.trim(), body: input.body.trim() };
}

async function validateAnnouncementAttachments(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  fileIds: string[],
  announcementId?: string,
): Promise<void> {
  if (fileIds.length > FILE_POLICIES.ANNOUNCEMENT_ATTACHMENT.maxFiles || new Set(fileIds).size !== fileIds.length) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose up to five different attachments.", {
      attachmentIds: "Choose up to five different attachments.",
    });
  }
  if (fileIds.length === 0) return;

  const rows = await createDatabase(databaseBinding)
    .select({ id: fileAssets.id, ownerUserId: fileAssets.ownerUserId })
    .from(fileAssets)
    .where(and(
      inArray(fileAssets.id, fileIds),
      eq(fileAssets.ownerUserId, actor.userId),
      eq(fileAssets.category, "ANNOUNCEMENT_ATTACHMENT"),
      eq(fileAssets.parentId, classroomId),
    ));
  const validIds = new Set(rows.map((row) => row.id));
  const allowedIds = new Set(rows.filter((row) => row.ownerUserId === actor.userId).map((row) => row.id));
  if (announcementId) {
    const linked = await createDatabase(databaseBinding)
      .select({ fileId: announcementFiles.fileId })
      .from(announcementFiles)
      .where(and(
        eq(announcementFiles.announcementId, announcementId),
        inArray(announcementFiles.fileId, fileIds),
      ));
    for (const row of linked) if (validIds.has(row.fileId)) allowedIds.add(row.fileId);
  }
  if (allowedIds.size !== fileIds.length) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
}

async function attachmentsByAnnouncement(
  databaseBinding: D1QueryBinding,
  announcementIds: string[],
): Promise<Map<string, FileMetadataDto[]>> {
  const grouped = new Map<string, FileMetadataDto[]>();
  if (announcementIds.length === 0) return grouped;

  const rows = await createDatabase(databaseBinding)
    .select({
      announcementId: announcementFiles.announcementId,
      id: fileAssets.id,
      originalName: fileAssets.originalName,
      mimeType: fileAssets.mimeType,
      sizeBytes: fileAssets.sizeBytes,
      category: fileAssets.category,
      createdAt: fileAssets.createdAt,
    })
    .from(announcementFiles)
    .innerJoin(fileAssets, eq(fileAssets.id, announcementFiles.fileId))
    .where(inArray(announcementFiles.announcementId, announcementIds))
    .orderBy(asc(announcementFiles.announcementId), asc(announcementFiles.position));

  for (const row of rows) {
    const files = grouped.get(row.announcementId) ?? [];
    files.push({ ...row, category: row.category as FileMetadataDto["category"] });
    grouped.set(row.announcementId, files);
  }
  return grouped;
}

async function ownedClassroom(databaseBinding: D1Database, actor: AuthenticatedActor, classroomId: string) {
  requireRole(actor, "INSTRUCTOR");
  await requireInstructorClassroomManager(databaseBinding, actor, classroomId);
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, status: classrooms.status, archivedAt: classrooms.archivedAt })
    .from(classrooms)
    .where(eq(classrooms.id, classroomId))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return classroom;
}

async function instructorAnnouncement(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  announcementId: string,
) {
  await requireInstructorClassroomAccess(databaseBinding, actor, classroomId);
  const [announcement] = await createDatabase(databaseBinding)
    .select({
      id: announcements.id,
      classroomId: announcements.classroomId,
      title: announcements.title,
      body: announcements.body,
      status: announcements.status,
      publishedAt: announcements.publishedAt,
      archivedAt: announcements.archivedAt,
      createdAt: announcements.createdAt,
      updatedAt: announcements.updatedAt,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
    })
    .from(announcements)
    .innerJoin(classrooms, eq(classrooms.id, announcements.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .where(and(
      eq(announcements.id, announcementId),
      eq(announcements.classroomId, classroomId),
      sql`(${classrooms.instructorUserId} = ${actor.userId} OR EXISTS (
        SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = ${classrooms.id}
          AND ci.instructor_user_id = ${actor.userId} AND ci.status = 'ACCEPTED'
      ))`,
    ))
    .limit(1);
  if (!announcement) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const attachments = await attachmentsByAnnouncement(databaseBinding, [announcement.id]);
  return {
    id: announcement.id,
    classroomId: announcement.classroomId,
    title: announcement.title,
    body: announcement.body,
    status: announcement.status,
    publishedAt: announcement.publishedAt,
    archivedAt: announcement.archivedAt,
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt,
    author: { firstName: announcement.authorFirstName, lastName: announcement.authorLastName },
    attachments: attachments.get(announcement.id) ?? [],
  };
}

export async function listInstructorAnnouncements(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: PaginationOptions = {},
) {
  const session = databaseBinding.withSession("first-primary");
  await requireInstructorClassroomAccess(session, actor, classroomId);
  const totalResult = await session.prepare(
    `SELECT COUNT(*) AS total FROM announcements a
     WHERE a.classroom_id = ? AND EXISTS (
       SELECT 1 FROM classrooms c WHERE c.id = a.classroom_id AND (c.instructor_user_id = ? OR EXISTS (
         SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'
       ))
     )`,
  ).bind(classroomId, actor.userId, actor.userId).first<{ total: number }>();
  const page = pagination(options, totalResult?.total ?? 0);
  const rows = await createDatabase(session)
    .select({
      id: announcements.id,
      classroomId: announcements.classroomId,
      title: announcements.title,
      body: announcements.body,
      status: announcements.status,
      publishedAt: announcements.publishedAt,
      archivedAt: announcements.archivedAt,
      createdAt: announcements.createdAt,
      updatedAt: announcements.updatedAt,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
    })
    .from(announcements)
    .innerJoin(classrooms, eq(classrooms.id, announcements.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .where(and(eq(announcements.classroomId, classroomId), sql`(${classrooms.instructorUserId} = ${actor.userId} OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = ${classrooms.id} AND ci.instructor_user_id = ${actor.userId} AND ci.status = 'ACCEPTED'
    ))`))
    .orderBy(desc(announcements.publishedAt), desc(announcements.createdAt), asc(announcements.id))
    .limit(page.pageSize)
    .offset(page.offset);

  const attachments = await attachmentsByAnnouncement(session, rows.map((row) => row.id));

  return {
    announcements: rows.map((row) => ({
      id: row.id,
      classroomId: row.classroomId,
      title: row.title,
      body: row.body,
      status: row.status,
      publishedAt: row.publishedAt,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: { firstName: row.authorFirstName, lastName: row.authorLastName },
      attachments: attachments.get(row.id) ?? [],
    })),
    pagination: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages } satisfies AnnouncementPagination,
  };
}

export async function createInstructorAnnouncement(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  rawInput: AnnouncementInput,
  requestId?: string,
) {
  const classroom = await ownedClassroom(databaseBinding, actor, classroomId);
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }

  const attachmentIds = rawInput.attachmentIds ?? [];
  await validateAnnouncementAttachments(databaseBinding, actor, classroomId, attachmentIds);
  const input = cleanInput(rawInput);
  const now = new Date().toISOString();
  const id = makeId();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      INSERT INTO announcements (
        id, classroom_id, title, body, status, published_at, archived_at, created_at, updated_at
      )
      SELECT ?, c.id, ?, ?, 'ACTIVE', ?, NULL, ?, ?
      FROM classrooms c
      WHERE c.id = ? AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND (c.instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
          AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      ))
    `).bind(id, input.title, input.body, now, now, now, classroomId, actor.userId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'ANNOUNCEMENT_CREATED', 'ANNOUNCEMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, id, JSON.stringify({ classroomId, attachmentCount: attachmentIds.length, requestId: requestId ?? null }), now),
    ...attachmentIds.map((fileId, position) => databaseBinding.prepare(`
      INSERT INTO announcement_files (announcement_id, file_id, position) VALUES (?, ?, ?)
    `).bind(id, fileId, position)),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "ANNOUNCEMENT_CREATE_CONFLICT", "This announcement could not be created. Refresh and try again.");
  }
  return instructorAnnouncement(databaseBinding, actor, classroomId, id);
}

export async function updateInstructorAnnouncement(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  announcementId: string,
  rawInput: AnnouncementUpdate,
  requestId?: string,
  fileEnvironment?: FileServiceEnvironment,
) {
  const classroom = await ownedClassroom(databaseBinding, actor, classroomId);
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  const current = await instructorAnnouncement(databaseBinding, actor, classroomId, announcementId);
  if (current.status !== "ACTIVE" || current.archivedAt) {
    throw new RequestError(409, "ANNOUNCEMENT_ARCHIVED", "Archived announcements cannot be edited.");
  }

  const attachmentIds = rawInput.attachmentIds ?? current.attachments.map((file) => file.id);
  await validateAnnouncementAttachments(databaseBinding, actor, classroomId, attachmentIds, announcementId);
  const input = cleanInput({ title: rawInput.title ?? current.title, body: rawInput.body ?? current.body });
  const changedFields = [
    ...(input.title === current.title ? [] : ["title"]),
    ...(input.body === current.body ? [] : ["body"]),
    ...(attachmentIds.length === current.attachments.length
      && attachmentIds.every((id, index) => id === current.attachments[index]?.id) ? [] : ["attachments"]),
  ];
  if (!changedFields.length) return current;

  const now = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE announcements SET title = ?, body = ?, updated_at = ?
      WHERE id = ? AND classroom_id = ? AND status = 'ACTIVE' AND archived_at IS NULL
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = announcements.classroom_id AND c.status = 'ACTIVE' AND c.archived_at IS NULL
            AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
    `).bind(input.title, input.body, now, announcementId, classroomId, actor.userId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'ANNOUNCEMENT_UPDATED', 'ANNOUNCEMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(
      makeId(), actor.userId, announcementId,
      JSON.stringify({ classroomId, fields: changedFields, requestId: requestId ?? null }), now,
    ),
    databaseBinding.prepare(`
      DELETE FROM announcement_files WHERE announcement_id = ? AND EXISTS (
        SELECT 1 FROM announcements a
        INNER JOIN classrooms c ON c.id = a.classroom_id
        WHERE a.id = ? AND a.classroom_id = ? AND a.status = 'ACTIVE' AND a.archived_at IS NULL
          AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND (c.instructor_user_id = ? OR EXISTS (
            SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
              AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
          ))
      )
    `).bind(announcementId, announcementId, classroomId, actor.userId, actor.userId),
    ...attachmentIds.map((fileId, position) => databaseBinding.prepare(`
      INSERT INTO announcement_files (announcement_id, file_id, position) VALUES (?, ?, ?)
    `).bind(announcementId, fileId, position)),
  ]);
  if (results[0].meta.changes !== 1) {
    const latest = await instructorAnnouncement(databaseBinding, actor, classroomId, announcementId);
    if (latest.status !== "ACTIVE" || latest.archivedAt) {
      throw new RequestError(409, "ANNOUNCEMENT_ARCHIVED", "Archived announcements cannot be edited.");
    }
    throw new RequestError(409, "ANNOUNCEMENT_UPDATE_CONFLICT", "This announcement changed before it could be saved. Refresh and try again.");
  }

  if (fileEnvironment) {
    const retained = new Set(attachmentIds);
    await Promise.all(current.attachments
      .filter((file) => !retained.has(file.id))
      .map((file) => deleteFile(actor, fileEnvironment, file.id).catch(() => undefined)));
  }
  return instructorAnnouncement(databaseBinding, actor, classroomId, announcementId);
}

export async function archiveInstructorAnnouncement(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  announcementId: string,
  requestId?: string,
) {
  const classroom = await ownedClassroom(databaseBinding, actor, classroomId);
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
  const current = await instructorAnnouncement(databaseBinding, actor, classroomId, announcementId);
  if (current.status !== "ACTIVE" || current.archivedAt) {
    throw new RequestError(409, "ANNOUNCEMENT_ARCHIVED", "This announcement is already archived.");
  }

  const now = new Date().toISOString();
  const results = await databaseBinding.batch([
    databaseBinding.prepare(`
      UPDATE announcements SET status = 'ARCHIVED', archived_at = ?, updated_at = ?
      WHERE id = ? AND classroom_id = ? AND status = 'ACTIVE' AND archived_at IS NULL
        AND EXISTS (
          SELECT 1 FROM classrooms c
          WHERE c.id = announcements.classroom_id AND c.status = 'ACTIVE' AND c.archived_at IS NULL
            AND (c.instructor_user_id = ? OR EXISTS (
              SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
            ))
        )
    `).bind(now, now, announcementId, classroomId, actor.userId, actor.userId),
    databaseBinding.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'ANNOUNCEMENT_ARCHIVED', 'ANNOUNCEMENT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(
      makeId(), actor.userId, announcementId,
      JSON.stringify({ classroomId, archivedAt: now, requestId: requestId ?? null }), now,
    ),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "ANNOUNCEMENT_ARCHIVED", "This announcement could not be archived. Refresh and try again.");
  }
  return instructorAnnouncement(databaseBinding, actor, classroomId, announcementId);
}

export async function listInternAnnouncements(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  options: PaginationOptions & { classroomId?: string } = {},
) {
  requireRole(actor, "INTERN");
  const session = databaseBinding.withSession("first-primary");
  const database = createDatabase(session);
  let classroomId = options.classroomId;

  if (classroomId) {
    const [membership] = await database
      .select({ id: classroomMemberships.id })
      .from(classroomMemberships)
      .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
      .where(and(
        eq(classroomMemberships.classroomId, classroomId),
        eq(classroomMemberships.internUserId, actor.userId),
        eq(classroomMemberships.status, "ACTIVE"),
        eq(classrooms.status, "ACTIVE"),
        isNull(classrooms.archivedAt),
      ))
      .limit(1);
    if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  } else {
    const [membership] = await database
      .select({ classroomId: classrooms.id })
      .from(classroomMemberships)
      .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
      .where(and(
        eq(classroomMemberships.internUserId, actor.userId),
        eq(classroomMemberships.status, "ACTIVE"),
        eq(classrooms.status, "ACTIVE"),
        isNull(classrooms.archivedAt),
      ))
      .limit(1);
    classroomId = membership?.classroomId;
  }

  if (!classroomId) {
    const page = pagination(options, 0);
    return { announcements: [], pagination: { page: page.page, pageSize: page.pageSize, total: 0, totalPages: 0 } satisfies AnnouncementPagination };
  }

  const totalResult = await session.prepare(`
    SELECT COUNT(*) AS total
    FROM announcements a
    INNER JOIN classrooms c ON c.id = a.classroom_id
    INNER JOIN classroom_memberships cm ON cm.classroom_id = c.id AND cm.intern_user_id = ?
    WHERE a.classroom_id = ? AND a.status = 'ACTIVE' AND a.archived_at IS NULL AND a.published_at IS NOT NULL
      AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND cm.status = 'ACTIVE'
  `).bind(actor.userId, classroomId).first<{ total: number }>();
  const page = pagination(options, totalResult?.total ?? 0);
  const rows = await database
    .select({
      id: announcements.id,
      classroomId: announcements.classroomId,
      title: announcements.title,
      body: announcements.body,
      status: announcements.status,
      publishedAt: announcements.publishedAt,
      archivedAt: announcements.archivedAt,
      createdAt: announcements.createdAt,
      updatedAt: announcements.updatedAt,
      authorFirstName: users.firstName,
      authorLastName: users.lastName,
    })
    .from(announcements)
    .innerJoin(classrooms, eq(classrooms.id, announcements.classroomId))
    .innerJoin(classroomMemberships, and(
      eq(classroomMemberships.classroomId, classrooms.id),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .where(and(
      eq(announcements.classroomId, classroomId),
      eq(announcements.status, "ACTIVE"),
      isNull(announcements.archivedAt),
      isNull(classrooms.archivedAt),
      eq(classrooms.status, "ACTIVE"),
      eq(classroomMemberships.status, "ACTIVE"),
    ))
    .orderBy(desc(announcements.publishedAt), desc(announcements.createdAt), asc(announcements.id))
    .limit(page.pageSize)
    .offset(page.offset);

  const attachments = await attachmentsByAnnouncement(session, rows.map((row) => row.id));

  return {
    announcements: rows.map((row) => ({
      id: row.id,
      classroomId: row.classroomId,
      title: row.title,
      body: row.body,
      status: row.status,
      publishedAt: row.publishedAt,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: { firstName: row.authorFirstName, lastName: row.authorLastName },
      attachments: attachments.get(row.id) ?? [],
    })),
    pagination: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages } satisfies AnnouncementPagination,
  };
}
