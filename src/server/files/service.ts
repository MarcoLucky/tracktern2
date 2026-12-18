import { validateReportImage } from "@/server/drive/images";
import { isDriveKey, readDriveImage, putDriveImage, reserveDriveObject, deleteStoredObject } from "@/server/drive/storage";
import type { DriveEnvironment } from "@/server/drive/connection";
import { and, eq } from "drizzle-orm";
import {
  classrooms,
  fileAssets,
  fileDeletionJobs,
  fileUploadIntents,
  requirements,
} from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { FILE_POLICIES, type FileCategory, type FileMetadataDto, type FilePurpose, type FileUploadIntentDto } from "@/shared/files";
import { formatAccomplishmentPdfFileName } from "@/shared/date-format";
import { RequestError } from "@/server/http";
import { requireInstructorClassroom, requireInstructorClassroomAccess } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";

export interface FileServiceEnvironment extends DriveEnvironment {
  DB: D1Database;
  FILES: R2Bucket;
}

export interface CreateIntentInput {
  purpose: FilePurpose;
  parentId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

interface IntentRecord {
  id: string;
  ownerUserId: string;
  purpose: FilePurpose;
  parentId: string | null;
  objectKey: string;
  originalName: string;
  expectedMimeType: string;
  expectedSizeBytes: number;
  status: string;
  expiresAt: string;
}

function genericNotFound(): never {
  throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
}

function notPermitted(): never {
  throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
}

function purposeFrom(value: string): value is FilePurpose {
  return Object.hasOwn(FILE_POLICIES, value);
}

function safeDisplayName(value: string): string {
  const basename = value.replaceAll("\\", "/").split("/").at(-1) ?? "";
  const sanitized = basename
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .slice(0, 180);
  if (!sanitized || sanitized === "." || sanitized === "..") {
    throw new RequestError(422, "VALIDATION_FAILED", "Please choose a valid file name.", { originalName: "Please choose a valid file name." });
  }
  return sanitized;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

function storagePrefix(purpose: FilePurpose): string {
  return purpose.toLowerCase().replaceAll("_", "/");
}

function checkSizeAndDeclaredType(input: CreateIntentInput): void {
  const policy = FILE_POLICIES[input.purpose];
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > policy.maxBytes) {
    throw new RequestError(413, "FILE_TOO_LARGE", `This file must be no larger than ${Math.floor(policy.maxBytes / (1024 * 1024))} MB.`, {
      sizeBytes: `Maximum size is ${Math.floor(policy.maxBytes / (1024 * 1024))} MB.`,
    });
  }
  if (!policy.mimeTypes.includes(input.mimeType.toLowerCase()) || !policy.extensions.includes(extensionOf(input.originalName))) {
    throw new RequestError(415, "UNSUPPORTED_FILE", "This file type is not supported.", {
      originalName: `Choose an allowed ${policy.label.toLowerCase()} file.`,
    });
  }
}

async function authorizeUploadParent(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  purpose: FilePurpose,
  parentId?: string,
): Promise<string | null> {
  const database = createDatabase(environment.DB);
  if (purpose === "PROFILE_IMAGE") {
    if (parentId && parentId !== actor.userId) notPermitted();
    return actor.userId;
  }

  if (!parentId) throw new RequestError(422, "VALIDATION_FAILED", "Choose the record this file belongs to.", { parentId: "This field is required." });

  if (purpose === "CLASSROOM_IMAGE") {
    await requireInstructorClassroom(environment.DB, actor, parentId);
    return parentId;
  }

  if (purpose === "DOCUMENT_FORMAT_LOGO") {
    await requireInstructorClassroomAccess(environment.DB, actor, parentId, "REVIEW");
    const classroom = await environment.DB.prepare(`
      SELECT id FROM classrooms WHERE id = ? AND status = 'ACTIVE' AND archived_at IS NULL
    `).bind(parentId).first<{ id: string }>();
    if (!classroom) throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
    return parentId;
  }

  if (purpose === "ANNOUNCEMENT_ATTACHMENT") {
    requireRole(actor, "INSTRUCTOR");
    const [classroom] = await database
      .select({ id: classrooms.id, status: classrooms.status, archivedAt: classrooms.archivedAt })
      .from(classrooms)
      .where(and(eq(classrooms.id, parentId), eq(classrooms.instructorUserId, actor.userId)))
      .limit(1);
    if (!classroom) notPermitted();
    if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
      throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
    }
    return parentId;
  }

  if (purpose === "REQUIREMENT_TEMPLATE") {
    requireRole(actor, "INSTRUCTOR");
    const [classroom] = await database
      .select({ id: classrooms.id, status: classrooms.status, archivedAt: classrooms.archivedAt })
      .from(classrooms)
      .where(and(eq(classrooms.id, parentId), eq(classrooms.instructorUserId, actor.userId)))
      .limit(1);
    if (classroom) {
      if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
        throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
      }
      return parentId;
    }

    const [record] = await database
      .select({
        classroomId: requirements.classroomId,
        classroomStatus: classrooms.status,
        classroomArchivedAt: classrooms.archivedAt,
      })
      .from(requirements)
      .innerJoin(classrooms, eq(classrooms.id, requirements.classroomId))
      .where(eq(requirements.id, parentId))
      .limit(1);
    if (!record) notPermitted();
    await requireInstructorClassroom(environment.DB, actor, record.classroomId);
    if (record.classroomStatus !== "ACTIVE" || record.classroomArchivedAt) {
      throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
    }
    return parentId;
  }

  if (purpose === "REQUIREMENT_SUBMISSION") {
    requireRole(actor, "INTERN");
    const record = await environment.DB.prepare(`
      SELECT r.id
      FROM requirements r
      INNER JOIN classroom_memberships cm ON cm.classroom_id = r.classroom_id
      WHERE r.id = ? AND cm.intern_user_id = ? AND cm.status = 'ACTIVE'
        AND r.status = 'OPEN'
        AND r.deadline_at >= ?
      LIMIT 1
    `).bind(parentId, actor.userId, new Date().toISOString()).first<{ id: string }>();
    if (!record) notPermitted();
    return parentId;
  }

  if (purpose === "DAILY_REPORT_ATTACHMENT") {
    requireRole(actor, "INTERN");
    const record = await environment.DB.prepare(`
      SELECT a.id FROM attendance_records a
      INNER JOIN classroom_memberships cm ON cm.id = a.membership_id
      WHERE a.id = ? AND cm.intern_user_id = ? AND cm.status = 'ACTIVE' AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM daily_accomplishment_reports d
          INNER JOIN weekly_report_items i ON i.daily_report_id = d.id
          INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
          WHERE d.attendance_id = a.id AND d.membership_id = a.membership_id
            AND w.status IN ('SUBMITTED', 'APPROVED')
        )
        AND NOT EXISTS (
          SELECT 1
          FROM daily_accomplishment_reports d
          INNER JOIN weekly_report_version_items i ON i.daily_report_id = d.id
          INNER JOIN weekly_report_versions v ON v.id = i.weekly_version_id
          INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
          WHERE d.attendance_id = a.id AND d.membership_id = a.membership_id
            AND w.latest_submitted_version_id = v.id AND w.status IN ('SUBMITTED', 'APPROVED')
        )
      LIMIT 1
    `).bind(parentId, actor.userId).first<{ id: string }>();
    if (!record) notPermitted();
    return parentId;
  }

  return null;
}

function detectMimeType(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  if (bytes.length >= 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
    && bytes[4] === 0xa1 && bytes[5] === 0xb1 && bytes[6] === 0x1a && bytes[7] === 0xe1) return "application/msword";
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
    && includesAscii(bytes, "[Content_Types].xml") && includesAscii(bytes, "word/document.xml")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  return null;
}

function includesAscii(bytes: Uint8Array, value: string): boolean {
  for (let offset = 0; offset <= bytes.length - value.length; offset += 1) {
    let matched = true;
    for (let index = 0; index < value.length; index += 1) {
      if (bytes[offset + index] !== value.charCodeAt(index)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

async function checksumHex(bytes: Uint8Array): Promise<string> {
  const stableBytes = Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest("SHA-256", stableBytes.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function intentById(
  environment: FileServiceEnvironment,
  actor: AuthenticatedActor,
  id: string,
): Promise<IntentRecord> {
  const [intent] = await createDatabase(environment.DB)
    .select()
    .from(fileUploadIntents)
    .where(and(eq(fileUploadIntents.id, id), eq(fileUploadIntents.ownerUserId, actor.userId)))
    .limit(1);
  if (!intent || !purposeFrom(intent.purpose)) genericNotFound();
  return intent as IntentRecord;
}

export async function createUploadIntent(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  input: CreateIntentInput,
): Promise<FileUploadIntentDto> {
  checkSizeAndDeclaredType(input);
  const parentId = await authorizeUploadParent(actor, environment, input.purpose, input.parentId);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString();
  const id = crypto.randomUUID();
  const mimeType = input.mimeType.toLowerCase();
  const drive = input.purpose === "DAILY_REPORT_ATTACHMENT" && mimeType.startsWith("image/");
  if (drive && environment.GOOGLE_DRIVE_ENABLED !== "true") {
    throw new RequestError(409, "DRIVE_DISABLED", "New Google Drive image uploads are paused.");
  }
  if (drive && input.sizeBytes > 5 * 1024 * 1024) throw new RequestError(413, "FILE_TOO_LARGE", "Choose an image of 5 MB or less.");
  if (drive && !["image/png", "image/jpeg"].includes(mimeType)) throw new RequestError(415, "UNSUPPORTED_FILE", "Choose a JPEG or PNG image for your weekly PDF.");
  const objectKey = drive ? "drive/" + id : `${storagePrefix(input.purpose)}/${crypto.randomUUID()}`;
  const originalName = safeDisplayName(input.originalName);

  const inserted = await environment.DB.prepare(`
    INSERT INTO file_upload_intents (
      id, owner_user_id, purpose, parent_id, object_key, original_name,
      expected_mime_type, expected_size_bytes, status, expires_at, created_at, updated_at
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?
    WHERE (SELECT COUNT(*) FROM file_upload_intents
      WHERE owner_user_id = ? AND purpose = ? AND parent_id IS ?
        AND status IN ('OPEN', 'UPLOADING', 'UPLOADED') AND expires_at > ?) < ?
  `).bind(
    id, actor.userId, input.purpose, parentId, objectKey, originalName, mimeType, input.sizeBytes,
    expiresAt, now.toISOString(), now.toISOString(), actor.userId, input.purpose, parentId, now.toISOString(),
    FILE_POLICIES[input.purpose].maxFiles,
  ).run();
  if (inserted.meta.changes !== 1) {
    throw new RequestError(409, "FILE_LIMIT_REACHED", `You can upload up to ${FILE_POLICIES[input.purpose].maxFiles} file${FILE_POLICIES[input.purpose].maxFiles === 1 ? "" : "s"} at a time.`);
  }

  if (drive) {
    try {
      await reserveDriveObject(environment, objectKey, actor.userId);
    } catch (error) {
      await environment.DB.prepare("UPDATE file_upload_intents SET status='EXPIRED', expires_at=? WHERE id=?").bind(now.toISOString(), id).run();
      throw error;
    }
  }
  return { id, expiresAt, uploadUrl: `/api/v1/files/upload-intents/${id}/content` };
}

async function readBoundedBody(request: Request, limit: number): Promise<Uint8Array> {
  const header = request.headers.get("content-length");
  if (header !== null && (!/^\d+$/.test(header) || Number(header) > limit)) {
    throw new RequestError(413, "FILE_TOO_LARGE", "This file is larger than the allowed limit.");
  }
  if (!request.body) throw new RequestError(400, "EMPTY_FILE", "The uploaded file is empty.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new RequestError(413, "FILE_TOO_LARGE", "This file is larger than the allowed limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (length < 1) throw new RequestError(400, "EMPTY_FILE", "The uploaded file is empty.");
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

export async function uploadIntentContent(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  id: string,
  request: Request,
): Promise<void> {
  const intent = await intentById(environment, actor, id);
  const now = new Date().toISOString();
  if (Date.parse(intent.expiresAt) <= Date.parse(now) || intent.status === "EXPIRED") {
    throw new RequestError(410, "UPLOAD_EXPIRED", "This upload has expired. Please try again.");
  }
  if (isDriveKey(intent.objectKey) && (intent.status === "UPLOADED" || intent.status === "COMPLETED")) {
    const bytes = await readBoundedBody(request, intent.expectedSizeBytes);
    const checksum = await environment.DB.prepare("SELECT checksum FROM drive_objects WHERE storage_key=? AND owner=?").bind(intent.objectKey, actor.userId).first<string>("checksum");
    if (checksum === await checksumHex(bytes)) return;
    throw new RequestError(409, "UPLOAD_PAYLOAD_CHANGED", "Start a new upload for a different file.");
  }
  if (intent.status !== "OPEN") {
    throw new RequestError(409, "UPLOAD_STATE_INVALID", "This upload can no longer receive file data.");
  }
  const reserved = await environment.DB.prepare(`
    UPDATE file_upload_intents SET status = 'UPLOADING', updated_at = ?
    WHERE id = ? AND owner_user_id = ? AND status = 'OPEN' AND expires_at > ?
    ${isDriveKey(intent.objectKey) ? "AND (SELECT COUNT(*) FROM file_upload_intents WHERE owner_user_id=? AND object_key LIKE 'drive/%' AND status='UPLOADING' AND expires_at>?) < 2" : ""}
  `).bind(now, id, actor.userId, now, ...(isDriveKey(intent.objectKey) ? [actor.userId, now] : [])).run();
  if (reserved.meta.changes !== 1) throw new RequestError(409, "UPLOAD_STATE_INVALID", "An upload is in progress or has expired. Retry after the current uploads finish.");

  try {
    const bytes = await readBoundedBody(request, Math.min(intent.expectedSizeBytes, FILE_POLICIES[intent.purpose].maxBytes));
    const detected = detectMimeType(bytes);
    const extension = extensionOf(intent.originalName);
    if (
      bytes.byteLength !== intent.expectedSizeBytes
      || !detected
      || detected !== intent.expectedMimeType
      || !FILE_POLICIES[intent.purpose].mimeTypes.includes(detected)
      || !FILE_POLICIES[intent.purpose].extensions.includes(extension)
    ) {
      throw new RequestError(415, "FILE_CONTENT_MISMATCH", "The file contents do not match the selected file type.");
    }
    const checksum = await checksumHex(bytes);
    if (isDriveKey(intent.objectKey)) {
      await authorizeUploadParent(actor, environment, intent.purpose, intent.parentId ?? undefined);
      await validateReportImage(bytes, detected);
      await putDriveImage(environment, intent.objectKey, actor.userId, intent.parentId!, intent.originalName, detected, bytes, checksum);
    } else await environment.FILES.put(intent.objectKey, bytes, {
      httpMetadata: { contentType: detected, cacheControl: "private, no-store" },
      customMetadata: { uploadIntentId: intent.id, ownerUserId: intent.ownerUserId, checksum },
    });
    const updated = await environment.DB.prepare(`
      UPDATE file_upload_intents SET status = 'UPLOADED', updated_at = ?
      WHERE id = ? AND owner_user_id = ? AND status = 'UPLOADING' AND expires_at > ?
    `).bind(new Date().toISOString(), id, actor.userId, new Date().toISOString()).run();
    if (updated.meta.changes !== 1) {
      await deleteStoredObject(environment, intent.objectKey);
      throw new RequestError(410, "UPLOAD_EXPIRED", "This upload has expired. Please try again.");
    }
  } catch (error) {
    await environment.DB.prepare(`
      UPDATE file_upload_intents SET status = 'OPEN', updated_at = ?
      WHERE id = ? AND owner_user_id = ? AND status = 'UPLOADING'
    `).bind(new Date().toISOString(), id, actor.userId).run().catch(() => undefined);
    throw error;
  }
}

function toMetadata(asset: typeof fileAssets.$inferSelect): FileMetadataDto {
  return {
    id: asset.id,
    originalName: asset.originalName,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    category: asset.category as FileCategory,
    createdAt: asset.createdAt,
  };
}

export async function completeUpload(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  id: string,
): Promise<FileMetadataDto> {
  const database = createDatabase(environment.DB);
  const intent = await intentById(environment, actor, id);
  const [existing] = await database.select().from(fileAssets).where(eq(fileAssets.storageKey, intent.objectKey)).limit(1);
  if (existing) return toMetadata(existing);
  const now = new Date().toISOString();
  if (Date.parse(intent.expiresAt) <= Date.parse(now) || intent.status === "EXPIRED") {
    throw new RequestError(410, "UPLOAD_EXPIRED", "This upload has expired. Please try again.");
  }
  if (intent.status !== "UPLOADED") {
    throw new RequestError(409, "UPLOAD_INCOMPLETE", "The file has not finished uploading.");
  }
  await authorizeUploadParent(actor, environment, intent.purpose, intent.parentId ?? undefined);

  const drive = isDriveKey(intent.objectKey);
  const object = drive ? await readDriveImage(environment, intent.objectKey, actor.userId, intent.expectedMimeType, intent.expectedSizeBytes) : await environment.FILES.get(intent.objectKey);
  if (
    !object
    || (!drive && !intent.objectKey.startsWith(`${storagePrefix(intent.purpose)}/`))
    || (!drive && !/^[a-f0-9-]{36}$/.test(intent.objectKey.slice(storagePrefix(intent.purpose).length + 1)))
    || object.size !== intent.expectedSizeBytes
    || object.customMetadata?.uploadIntentId !== intent.id
    || object.customMetadata?.ownerUserId !== actor.userId
    || object.httpMetadata?.contentType !== intent.expectedMimeType
  ) {
    await deleteStoredObject(environment, intent.objectKey);
    await database.update(fileUploadIntents).set({ status: "EXPIRED", updatedAt: now }).where(eq(fileUploadIntents.id, id));
    throw new RequestError(422, "UPLOAD_VERIFICATION_FAILED", "The uploaded file could not be verified. Please upload it again.");
  }

  const bytes = new Uint8Array(await object.arrayBuffer());
  const detected = detectMimeType(bytes);
  const checksum = await checksumHex(bytes);
  if (
    bytes.byteLength !== intent.expectedSizeBytes
    || detected !== intent.expectedMimeType
    || checksum !== object.customMetadata?.checksum
    || !FILE_POLICIES[intent.purpose].extensions.includes(extensionOf(intent.originalName))
  ) {
    await deleteStoredObject(environment, intent.objectKey);
    await database.update(fileUploadIntents).set({ status: "EXPIRED", updatedAt: now }).where(eq(fileUploadIntents.id, id));
    throw new RequestError(422, "UPLOAD_VERIFICATION_FAILED", "The uploaded file could not be verified. Please upload it again.");
  }

  const driveGuard = drive ? `AND EXISTS (
    SELECT 1 FROM drive_objects o
    JOIN attendance_records a ON a.id=? JOIN classroom_memberships cm ON cm.id=a.membership_id
    WHERE o.storage_key=? AND o.owner=cm.intern_user_id
      AND (
        EXISTS (SELECT 1 FROM drive_connections c WHERE c.user_id=o.owner AND c.subject=o.subject AND c.credential IS NOT NULL)
        OR EXISTS (SELECT 1 FROM drive_connection_history h WHERE h.user_id=o.owner AND h.subject=o.subject AND h.credential IS NOT NULL)
      )
      AND cm.status='ACTIVE' AND a.status='COMPLETE' AND a.time_out_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM weekly_accomplishment_reports w
        WHERE w.membership_id=cm.id AND a.attendance_date BETWEEN w.week_start AND w.week_end
        AND w.status IN ('SUBMITTED','APPROVED'))
  )` : "";
  const fileId = crypto.randomUUID();
  await environment.DB.batch([
    environment.DB.prepare(`
      INSERT INTO file_assets (id, owner_user_id, storage_key, parent_id, original_name, mime_type, size_bytes, checksum, category, scan_status, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NOT_SCANNED', ?
      WHERE EXISTS (SELECT 1 FROM file_upload_intents WHERE id = ? AND owner_user_id = ? AND status = 'UPLOADED' AND expires_at > ?)
      ${driveGuard}
      ON CONFLICT(storage_key) DO NOTHING
    `).bind(fileId, actor.userId, intent.objectKey, intent.parentId, intent.originalName, detected, bytes.byteLength, checksum, intent.purpose, now, id, actor.userId, new Date().toISOString(), ...(drive ? [intent.parentId, intent.objectKey] : [])),
    environment.DB.prepare(`
      UPDATE file_upload_intents SET status = 'COMPLETED', updated_at = ?
      WHERE id = ? AND owner_user_id = ? AND status = 'UPLOADED'
        AND EXISTS (SELECT 1 FROM file_assets WHERE storage_key = ?)
    `).bind(now, id, actor.userId, intent.objectKey),
  ]);

  const [asset] = await database.select().from(fileAssets).where(eq(fileAssets.storageKey, intent.objectKey)).limit(1);
  const [completed] = await database.select({ status: fileUploadIntents.status }).from(fileUploadIntents).where(eq(fileUploadIntents.id, id)).limit(1);
  if (!asset || completed?.status !== "COMPLETED") {
    throw new RequestError(409, "UPLOAD_STATE_INVALID", "The upload could not be confirmed. Please retry.");
  }
  return toMetadata(asset);
}

async function canReadFile(actor: AuthenticatedActor, environment: FileServiceEnvironment, asset: typeof fileAssets.$inferSelect): Promise<boolean> {
  if (isDriveKey(asset.storageKey)) {
    if (actor.role !== "INTERN" || asset.category !== "DAILY_REPORT_ATTACHMENT" || asset.ownerUserId !== actor.userId) return false;
    return Boolean(await environment.DB.prepare(`SELECT a.id FROM attendance_records a
      JOIN classroom_memberships cm ON cm.id=a.membership_id
      WHERE a.id=? AND cm.intern_user_id=? AND (cm.status='ACTIVE' OR EXISTS (
        SELECT 1 FROM classroom_archive_snapshots s
        INNER JOIN json_tree(s.accomplishments_json) jt ON jt.value=?
        WHERE s.membership_id=cm.id AND s.classroom_id=cm.classroom_id
      ))`).bind(asset.parentId, actor.userId, asset.id).first());
  }
  if (asset.ownerUserId === actor.userId) return true;
  const db = environment.DB;
  if (asset.category === "DOCUMENT_FORMAT_LOGO") {
    if (actor.role !== "INSTRUCTOR") return false;
    const row = await db.prepare(`
      SELECT f.id
      FROM document_format_assets a
      INNER JOIN document_format_versions v ON v.id = a.version_id
      INNER JOIN document_formats f ON f.id = v.format_id
      INNER JOIN classrooms c ON c.id = f.classroom_id
      WHERE a.file_asset_id = ?
        AND (c.instructor_user_id = ? OR EXISTS (
          SELECT 1 FROM classroom_instructors ci
          WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'
        ))
      LIMIT 1
    `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "CLASSROOM_IMAGE") {
    if (actor.role === "INSTRUCTOR") {
      const row = await db.prepare(`
        SELECT c.id
        FROM classrooms c
        WHERE c.image_file_id = ?
          AND (c.instructor_user_id = ? OR EXISTS (
            SELECT 1
            FROM classroom_instructors ci
            WHERE ci.classroom_id = c.id
              AND ci.instructor_user_id = ?
              AND ci.status = 'ACCEPTED'
          ))
        LIMIT 1
      `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`SELECT cm.id FROM classrooms c INNER JOIN classroom_memberships cm ON cm.classroom_id = c.id WHERE c.image_file_id = ? AND cm.intern_user_id = ? LIMIT 1`).bind(asset.id, actor.userId).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "PROFILE_IMAGE") {
    if (actor.role === "INSTRUCTOR") {
      const row = await db.prepare(`
        SELECT cm.id FROM intern_profiles p
        INNER JOIN classroom_memberships cm ON cm.intern_user_id = p.user_id AND cm.status = 'ACTIVE'
        INNER JOIN classrooms c ON c.id = cm.classroom_id
        WHERE p.profile_file_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) LIMIT 1
      `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`
      SELECT cm.id FROM instructor_profiles p
      INNER JOIN classrooms c ON c.instructor_user_id = p.user_id
      INNER JOIN classroom_memberships cm ON cm.classroom_id = c.id AND cm.intern_user_id = ? AND cm.status = 'ACTIVE'
      WHERE p.profile_file_id = ? LIMIT 1
    `).bind(actor.userId, asset.id).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "REQUIREMENT_TEMPLATE") {
    if (actor.role === "INSTRUCTOR") {
      const row = await db.prepare(`
        SELECT r.id
        FROM requirements r
        INNER JOIN classrooms c ON c.id = r.classroom_id
        WHERE r.template_file_id = ?
          AND (c.instructor_user_id = ? OR EXISTS (
            SELECT 1
            FROM classroom_instructors ci
            WHERE ci.classroom_id = c.id
              AND ci.instructor_user_id = ?
              AND ci.status = 'ACCEPTED'
          ))
        LIMIT 1
      `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`SELECT r.id FROM requirements r
      INNER JOIN classroom_memberships cm ON cm.classroom_id = r.classroom_id
      INNER JOIN classrooms c ON c.id=r.classroom_id
      WHERE r.template_file_id = ? AND cm.intern_user_id = ?
        AND ((cm.status='ACTIVE' AND c.status='ACTIVE') OR EXISTS (
          SELECT 1 FROM classroom_archive_snapshots s
          INNER JOIN json_tree(s.requirements_json) jt ON jt.value=?
          WHERE s.membership_id=cm.id AND s.classroom_id=c.id
        )) LIMIT 1`).bind(asset.id, actor.userId, asset.id).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "REQUIREMENT_SUBMISSION") {
    if (actor.role === "INTERN") {
      const row = await db.prepare(`
        SELECT rs.id
        FROM requirement_submission_files rsf
        INNER JOIN requirement_submissions rs ON rs.id = rsf.submission_id
        INNER JOIN classroom_memberships cm ON cm.id = rs.membership_id
        WHERE rsf.file_id = ? AND cm.intern_user_id = ?
        LIMIT 1
      `).bind(asset.id, actor.userId).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`
      SELECT rs.id
      FROM requirement_submission_files rsf
      INNER JOIN requirement_submissions rs ON rs.id = rsf.submission_id
      INNER JOIN classroom_memberships cm ON cm.id = rs.membership_id
      INNER JOIN classrooms c ON c.id = cm.classroom_id
      WHERE rsf.file_id = ?
        AND (c.instructor_user_id = ? OR EXISTS (
          SELECT 1
          FROM classroom_instructors ci
          WHERE ci.classroom_id = c.id
            AND ci.instructor_user_id = ?
            AND ci.status = 'ACCEPTED'
        ))
      LIMIT 1
    `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "DAILY_REPORT_ATTACHMENT") {
    if (actor.role !== "INTERN") return false;
    const row = await db.prepare(`
      SELECT d.id
      FROM daily_report_version_files f
      INNER JOIN daily_accomplishment_reports d ON d.id = f.daily_report_id
      INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
      WHERE f.file_id = ? AND cm.intern_user_id = ?
      LIMIT 1
    `).bind(asset.id, actor.userId).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "ANNOUNCEMENT_ATTACHMENT") {
    if (actor.role === "INSTRUCTOR") {
      const row = await db.prepare(`
        SELECT a.id
        FROM announcement_files af
        INNER JOIN announcements a ON a.id = af.announcement_id
        INNER JOIN classrooms c ON c.id = a.classroom_id
        WHERE af.file_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))
        LIMIT 1
      `).bind(asset.id, actor.userId, actor.userId).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`
      SELECT a.id
      FROM announcement_files af
      INNER JOIN announcements a ON a.id = af.announcement_id
      INNER JOIN classrooms c ON c.id = a.classroom_id
      INNER JOIN classroom_memberships cm ON cm.classroom_id = c.id
      WHERE af.file_id = ? AND cm.intern_user_id = ? AND a.published_at IS NOT NULL
        AND ((cm.status = 'ACTIVE' AND a.status = 'ACTIVE' AND a.archived_at IS NULL
          AND c.status = 'ACTIVE' AND c.archived_at IS NULL)
          OR EXISTS (SELECT 1 FROM classroom_archive_snapshots s
            INNER JOIN json_tree(s.announcements_json) jt ON jt.value=?
            WHERE s.membership_id=cm.id AND s.classroom_id=c.id))
      LIMIT 1
    `).bind(asset.id, actor.userId, asset.id).first<{ id: string }>();
    return Boolean(row);
  }
  if (asset.category === "GENERATED_PDF") {
    if (actor.role === "INTERN") {
      const row = await db.prepare(`
        SELECT w.id FROM weekly_accomplishment_reports w
        INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
        WHERE cm.intern_user_id = ? AND (
          w.generated_file_id = ? OR EXISTS (
            SELECT 1 FROM weekly_report_versions v WHERE v.weekly_report_id = w.id AND v.generated_file_id = ?
          )
        ) LIMIT 1
      `).bind(actor.userId, asset.id, asset.id).first<{ id: string }>();
      return Boolean(row);
    }
    const row = await db.prepare(`
      SELECT w.id FROM weekly_accomplishment_reports w
      INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
      INNER JOIN classrooms c ON c.id = cm.classroom_id
      WHERE (
        (w.generated_file_id = ? AND w.submitted_at IS NOT NULL)
        OR EXISTS (
          SELECT 1 FROM weekly_report_versions v
          WHERE v.weekly_report_id = w.id AND v.generated_file_id = ? AND v.submitted_at IS NOT NULL
        )
      ) AND (c.instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci
        WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      )) LIMIT 1
    `).bind(asset.id, asset.id, actor.userId, actor.userId).first<{ id: string }>();
    return Boolean(row);
  }
  return false;
}

function safeDisposition(name: string, inline: boolean): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_").slice(0, 150) || "download";
  const encoded = encodeURIComponent(name).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

async function weeklyReportPdfFileName(database: D1Database, fileId: string): Promise<string | null> {
  const dateRange = await database.prepare(`
    SELECT MIN(i.attendance_date) AS firstEntryDate, MAX(i.attendance_date) AS lastEntryDate
    FROM weekly_report_versions v
    INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
    WHERE v.generated_file_id = ?
  `).bind(fileId).first<{ firstEntryDate: string | null; lastEntryDate: string | null }>();
  if (!dateRange?.firstEntryDate || !dateRange.lastEntryDate) return null;
  return formatAccomplishmentPdfFileName(dateRange.firstEntryDate, dateRange.lastEntryDate);
}

export async function downloadFile(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  fileId: string,
  inline = false,
): Promise<Response> {
  const [asset] = await createDatabase(environment.DB).select().from(fileAssets).where(eq(fileAssets.id, fileId)).limit(1);
  if (
    !asset
    || asset.scanStatus === "DELETE_PENDING"
    || (asset.category === "CLASSROOM_IMAGE" && asset.scanStatus !== "CLEAN")
    || !(await canReadFile(actor, environment, asset))
  ) genericNotFound();
  if (inline && !asset.mimeType.startsWith("image/") && asset.mimeType !== "application/pdf") {
    throw new RequestError(415, "PREVIEW_UNSUPPORTED", "Preview is not available for this file type.");
  }
  const object = isDriveKey(asset.storageKey)
    ? await readDriveImage(environment, asset.storageKey, actor.userId, asset.mimeType, asset.sizeBytes, asset.checksum)
    : await environment.FILES.get(asset.storageKey);
  if (
    !object
    || object.size !== asset.sizeBytes
    || object.customMetadata?.ownerUserId !== asset.ownerUserId
    || object.customMetadata?.checksum !== asset.checksum
    || object.httpMetadata?.contentType !== asset.mimeType
  ) genericNotFound();
  const originalName = asset.category === "GENERATED_PDF"
    ? await weeklyReportPdfFileName(environment.DB, asset.id) ?? asset.originalName
    : asset.originalName;
  return new Response(object.body, {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(asset.sizeBytes),
      "Content-Disposition": safeDisposition(originalName, inline),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": inline && asset.mimeType === "application/pdf"
        ? "default-src 'none'; frame-ancestors 'self'"
        : "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    },
  });
}

async function hasReferences(environment: FileServiceEnvironment, fileId: string): Promise<boolean> {
  const result = await environment.DB.prepare(`
    SELECT (
      EXISTS (SELECT 1 FROM intern_profiles WHERE profile_file_id = ?)
      OR EXISTS (SELECT 1 FROM instructor_profiles WHERE profile_file_id = ?)
      OR EXISTS (SELECT 1 FROM classrooms WHERE image_file_id = ?)
      OR EXISTS (SELECT 1 FROM requirements WHERE template_file_id = ?)
      OR EXISTS (SELECT 1 FROM requirement_submission_files WHERE file_id = ?)
      OR EXISTS (SELECT 1 FROM daily_report_version_files WHERE file_id = ?)
      OR EXISTS (SELECT 1 FROM weekly_accomplishment_reports WHERE generated_file_id = ?)
      OR EXISTS (SELECT 1 FROM weekly_report_versions WHERE generated_file_id = ?)
      OR EXISTS (SELECT 1 FROM document_format_assets WHERE file_asset_id = ?)
      OR EXISTS (SELECT 1 FROM announcement_files WHERE file_id = ?)
    ) AS used
  `).bind(fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId).first<{ used: number }>();
  return result?.used === 1;
}

export async function deleteFile(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  fileId: string,
  options: { skipIfReferenced?: boolean } = {},
): Promise<void> {
  const db = createDatabase(environment.DB);
  const [asset] = await db.select().from(fileAssets).where(and(eq(fileAssets.id, fileId), eq(fileAssets.ownerUserId, actor.userId))).limit(1);
  if (!asset) genericNotFound();
  if (await hasReferences(environment, fileId)) {
    if (options.skipIfReferenced) return;
    throw new RequestError(409, "FILE_IN_USE", "This file is attached to a saved record and cannot be removed here.");
  }

  const now = new Date().toISOString();
  await environment.DB.batch([
    environment.DB.prepare(`
      INSERT OR IGNORE INTO file_deletion_jobs (id, file_id, object_key, attempts, created_at, updated_at)
      SELECT ?, id, storage_key, 0, ?, ? FROM file_assets
      WHERE id = ? AND owner_user_id = ?
        AND NOT EXISTS (SELECT 1 FROM intern_profiles WHERE profile_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM instructor_profiles WHERE profile_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM classrooms WHERE image_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM requirements WHERE template_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM requirement_submission_files WHERE file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM daily_report_version_files WHERE file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM weekly_accomplishment_reports WHERE generated_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM weekly_report_versions WHERE generated_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM document_format_assets WHERE file_asset_id = ?)
        AND NOT EXISTS (SELECT 1 FROM announcement_files WHERE file_id = ?)
    `).bind(crypto.randomUUID(), now, now, fileId, actor.userId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId),
    environment.DB.prepare(`
      DELETE FROM file_assets WHERE id = ? AND owner_user_id = ?
        AND NOT EXISTS (SELECT 1 FROM intern_profiles WHERE profile_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM instructor_profiles WHERE profile_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM classrooms WHERE image_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM requirements WHERE template_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM requirement_submission_files WHERE file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM daily_report_version_files WHERE file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM weekly_accomplishment_reports WHERE generated_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM weekly_report_versions WHERE generated_file_id = ?)
        AND NOT EXISTS (SELECT 1 FROM document_format_assets WHERE file_asset_id = ?)
        AND NOT EXISTS (SELECT 1 FROM announcement_files WHERE file_id = ?)
    `).bind(fileId, actor.userId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId, fileId),
  ]);

  const [job] = await db.select().from(fileDeletionJobs).where(eq(fileDeletionJobs.fileId, fileId)).limit(1);
  if (!job) {
    const [stillExists] = await db.select({ id: fileAssets.id }).from(fileAssets).where(eq(fileAssets.id, fileId)).limit(1);
    if (!stillExists) return;
    if (options.skipIfReferenced && await hasReferences(environment, fileId)) return;
    throw new RequestError(409, "FILE_IN_USE", "This file is attached to a saved record and cannot be removed here.");
  }
  await processDeletionJob(environment, job);
}

async function processDeletionJob(environment: FileServiceEnvironment, job: typeof fileDeletionJobs.$inferSelect): Promise<void> {
  try {
    await deleteStoredObject(environment, job.objectKey);
    await createDatabase(environment.DB).delete(fileDeletionJobs).where(eq(fileDeletionJobs.id, job.id));
  } catch {
    await environment.DB.prepare(`UPDATE file_deletion_jobs SET attempts = attempts + 1, last_failure_code = ?, updated_at = ? WHERE id = ?`)
      .bind(isDriveKey(job.objectKey) ? "DRIVE_DELETE_FAILED" : "R2_DELETE_FAILED", new Date().toISOString(), job.id).run().catch(() => undefined);
  }
}

export async function cancelUploadIntent(
  actor: AuthenticatedActor,
  environment: FileServiceEnvironment,
  id: string,
): Promise<void> {
  const intent = await intentById(environment, actor, id);
  const [asset] = await createDatabase(environment.DB).select({ id: fileAssets.id }).from(fileAssets).where(eq(fileAssets.storageKey, intent.objectKey)).limit(1);
  if (asset) throw new RequestError(409, "UPLOAD_ALREADY_COMPLETED", "Remove the uploaded file from the file list instead.");
  await environment.DB.prepare(`UPDATE file_upload_intents SET status = 'EXPIRED', updated_at = ? WHERE id = ? AND owner_user_id = ? AND status <> 'COMPLETED'`)
    .bind(new Date().toISOString(), id, actor.userId).run();
  // Let the expired-intent sweep reconcile any provider request still in flight.
  if (!isDriveKey(intent.objectKey)) await deleteStoredObject(environment, intent.objectKey);
}

export async function cleanupFileStorage(environment: FileServiceEnvironment): Promise<void> {
  const now = new Date().toISOString();
  const expired = await environment.DB.prepare(`
    SELECT id, object_key FROM file_upload_intents
    WHERE expires_at <= ? AND (object_key NOT LIKE 'drive/%' OR expires_at <= ?)
    ORDER BY expires_at LIMIT 100
  `).bind(now,new Date(Date.now()-60000).toISOString()).all<{ id: string; object_key: string }>();
  for (const intent of expired.results) {
    try {
      const [asset] = await createDatabase(environment.DB).select({ id: fileAssets.id }).from(fileAssets).where(eq(fileAssets.storageKey, intent.object_key)).limit(1);
      if (!asset) await deleteStoredObject(environment, intent.object_key);
      await environment.DB.prepare(`DELETE FROM file_upload_intents WHERE id = ?`)
        .bind(intent.id).run();
    } catch {
      // Give disconnected accounts time to reconnect without starving later intents.
      if (isDriveKey(intent.object_key)) await environment.DB.prepare("UPDATE file_upload_intents SET status='EXPIRED', expires_at=? WHERE id=?")
        .bind(new Date(Date.now()+3600000).toISOString(),intent.id).run();
    }
  }

  const jobs = await createDatabase(environment.DB).select().from(fileDeletionJobs).orderBy(fileDeletionJobs.updatedAt).limit(100);
  for (const job of jobs) await processDeletionJob(environment, job);
}
