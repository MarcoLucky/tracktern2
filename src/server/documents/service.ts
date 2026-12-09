import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import {
  blankDocumentLayout,
  collectDocumentAssetIds,
  DOCUMENT_FORMAT_TYPES,
  type DocumentFormatType,
  validateDocumentLayout,
} from "./layout";
import { renderDocumentPdf, type DocumentRenderData } from "./render";
import { DOCUMENT_FORMAT_LABELS } from "@/shared/document-formats";

export interface DocumentFormatEnvironment {
  DB: D1Database;
  FILES: R2Bucket;
}

type FormatVersionRow = {
  id: string;
  versionNo: number;
  state: string;
  layoutJson: string;
  createdAt: string;
  publishedAt: string | null;
};

type LogoRow = {
  id: string;
  ownerUserId: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
};

function makeId(): string {
  return crypto.randomUUID();
}

function emptySummary(classroomId: string, type: DocumentFormatType) {
  return {
    classroomId,
    type,
    formatId: null,
    draft: null,
    published: null,
    history: [],
    blankLayout: blankDocumentLayout(),
  };
}

async function requireWritableClassroom(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  await requireInstructorClassroomAccess(database, actor, classroomId, "REVIEW");
  const classroom = await database.prepare(`
    SELECT id, status FROM classrooms WHERE id = ? LIMIT 1
  `).bind(classroomId).first<{ id: string; status: string }>();
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (classroom.status !== "ACTIVE") {
    throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  }
}

async function formatRow(
  database: D1Database,
  classroomId: string,
  type: DocumentFormatType,
) {
  return database.prepare(`
    SELECT id, published_version_id AS publishedVersionId
    FROM document_formats WHERE classroom_id = ? AND type = ? LIMIT 1
  `).bind(classroomId, type).first<{ id: string; publishedVersionId: string | null }>();
}

function layoutFrom(row: FormatVersionRow) {
  return {
    id: row.id,
    versionNo: row.versionNo,
    state: row.state,
    layout: JSON.parse(row.layoutJson) as ReturnType<typeof blankDocumentLayout>,
    createdAt: row.createdAt,
    publishedAt: row.publishedAt,
  };
}

export async function listClassroomDocumentFormats(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  await requireInstructorClassroomAccess(database, actor, classroomId);
  const rows = await database.prepare(`
    SELECT f.type, f.id AS formatId, f.published_version_id AS publishedVersionId,
      d.id AS draftId, d.version_no AS draftVersionNo,
      p.version_no AS publishedVersionNo, p.published_at AS publishedAt
    FROM document_formats f
    LEFT JOIN document_format_versions d ON d.format_id = f.id AND d.state = 'DRAFT'
    LEFT JOIN document_format_versions p ON p.id = f.published_version_id
    WHERE f.classroom_id = ?
  `).bind(classroomId).all<{
    type: DocumentFormatType;
    formatId: string;
    publishedVersionId: string | null;
    draftId: string | null;
    draftVersionNo: number | null;
    publishedVersionNo: number | null;
    publishedAt: string | null;
  }>();
  const byType = new Map(rows.results.map((row) => [row.type, row]));
  return {
    classroomId,
    formats: DOCUMENT_FORMAT_TYPES.map((type) => {
      const row = byType.get(type);
      return {
        type,
        formatId: row?.formatId ?? null,
        draft: row?.draftId ? { id: row.draftId, versionNo: row.draftVersionNo } : null,
        published: row?.publishedVersionId
          ? { id: row.publishedVersionId, versionNo: row.publishedVersionNo, publishedAt: row.publishedAt }
          : null,
      };
    }),
  };
}

export async function listMissingPublishedClassroomDocumentFormats(
  database: D1Database,
  classroomId: string,
  requiredTypes: readonly DocumentFormatType[] = DOCUMENT_FORMAT_TYPES,
): Promise<DocumentFormatType[]> {
  if (requiredTypes.length === 0) return [];
  const rows = await database.prepare(`
    SELECT f.type
    FROM document_formats f
    INNER JOIN document_format_versions v
      ON v.id = f.published_version_id AND v.format_id = f.id AND v.state = 'PUBLISHED'
    WHERE f.classroom_id = ? AND f.type IN (${requiredTypes.map(() => "?").join(", ")})
  `).bind(classroomId, ...requiredTypes).all<{ type: DocumentFormatType }>();
  const publishedTypes = new Set(rows.results.map((row) => row.type));
  return requiredTypes.filter((type) => !publishedTypes.has(type));
}

export async function requirePublishedClassroomDocumentFormats(
  database: D1Database,
  classroomId: string,
  requiredTypes: readonly DocumentFormatType[],
): Promise<void> {
  const missingTypes = await listMissingPublishedClassroomDocumentFormats(database, classroomId, requiredTypes);
  if (missingTypes.length === 0) return;
  const labels = missingTypes.map((type) => DOCUMENT_FORMAT_LABELS[type]);
  const formatNames = labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`
    : labels[0];
  const action = requiredTypes.includes("MONTHLY_DTR") && !requiredTypes.includes("WEEKLY_ACCOMPLISHMENT")
    ? "download a Monthly DTR"
    : "generate or submit a weekly report";
  throw new RequestError(
    409,
    "DOCUMENT_FORMATS_NOT_PUBLISHED",
    `Your instructor must publish the ${formatNames} format${labels.length > 1 ? "s" : ""} in Classroom Settings before you can ${action}.`,
  );
}

export async function getClassroomDocumentFormat(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  type: DocumentFormatType,
) {
  await requireInstructorClassroomAccess(database, actor, classroomId);
  const format = await formatRow(database, classroomId, type);
  if (!format) return emptySummary(classroomId, type);
  const versions = await database.prepare(`
    SELECT id, version_no AS versionNo, state, layout_json AS layoutJson,
      created_at AS createdAt, published_at AS publishedAt
    FROM document_format_versions
    WHERE format_id = ?
    ORDER BY version_no DESC
  `).bind(format.id).all<FormatVersionRow>();
  const draft = versions.results.find((version) => version.state === "DRAFT");
  const published = format.publishedVersionId
    ? versions.results.find((version) => version.id === format.publishedVersionId)
    : undefined;
  return {
    classroomId,
    type,
    formatId: format.id,
    draft: draft ? layoutFrom(draft) : null,
    published: published ? layoutFrom(published) : null,
    history: versions.results.filter((version) => version.state === "SUPERSEDED").map((version) => ({
      id: version.id,
      versionNo: version.versionNo,
      publishedAt: version.publishedAt,
    })),
    blankLayout: blankDocumentLayout(),
  };
}

async function validateClassroomAssets(
  database: D1Database,
  classroomId: string,
  assetIds: string[],
): Promise<void> {
  if (assetIds.length === 0) return;
  const rows = await database.prepare(`
    SELECT COUNT(*) AS total FROM file_assets
    WHERE id IN (${assetIds.map(() => "?").join(",")})
      AND parent_id = ? AND category = 'DOCUMENT_FORMAT_LOGO'
      AND scan_status <> 'DELETE_PENDING'
  `).bind(...assetIds, classroomId).first<{ total: number }>();
  if (rows?.total !== assetIds.length) {
    throw new RequestError(422, "INVALID_DOCUMENT_ASSET", "One or more logos are not available to this classroom.");
  }
}

export async function saveClassroomDocumentFormat(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  type: DocumentFormatType,
  rawLayout: unknown,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireWritableClassroom(database, actor, classroomId);
  const layout = validateDocumentLayout(type, rawLayout);
  const assetIds = collectDocumentAssetIds(layout);
  await validateClassroomAssets(database, classroomId, assetIds);

  const timestamp = new Date().toISOString();
  await database.prepare(`
    INSERT INTO document_formats (id, classroom_id, type, created_at, updated_at)
    SELECT ?, id, ?, ?, ? FROM classrooms
    WHERE id = ? AND status = 'ACTIVE' AND archived_at IS NULL
    ON CONFLICT(classroom_id, type) DO NOTHING
  `).bind(makeId(), type, timestamp, timestamp, classroomId).run();
  const format = await formatRow(database, classroomId, type);
  if (!format) throw new RequestError(409, "CLASSROOM_ARCHIVED", "The document format could not be saved.");
  const currentDraft = await database.prepare(`
    SELECT id, version_no AS versionNo FROM document_format_versions
    WHERE format_id = ? AND state = 'DRAFT' LIMIT 1
  `).bind(format.id).first<{ id: string; versionNo: number }>();

  if (currentDraft) {
    const statements = [
      database.prepare(`
        UPDATE document_format_versions SET layout_json = ?, created_by = ?, created_at = ?
        WHERE id = ? AND format_id = ? AND state = 'DRAFT'
      `).bind(JSON.stringify(layout), actor.userId, timestamp, currentDraft.id, format.id),
      database.prepare(`
        DELETE FROM document_format_assets WHERE version_id = ?
          AND EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
      `).bind(currentDraft.id, currentDraft.id),
      ...assetIds.map((assetId) => database.prepare(`
        INSERT INTO document_format_assets (version_id, file_asset_id)
        SELECT ?, id FROM file_assets
        WHERE id = ? AND parent_id = ? AND category = 'DOCUMENT_FORMAT_LOGO'
          AND EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
      `).bind(currentDraft.id, assetId, classroomId, currentDraft.id)),
      database.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'DOCUMENT_FORMAT_DRAFT_SAVED', 'DOCUMENT_FORMAT', ?, ?, NULL, ?
        WHERE EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
      `).bind(makeId(), actor.userId, format.id, JSON.stringify({ type, versionNo: currentDraft.versionNo, requestId: requestId ?? null }), timestamp, currentDraft.id),
    ];
    const results = await database.batch(statements);
    if (results[0]?.meta.changes !== 1) {
      throw new RequestError(409, "DOCUMENT_DRAFT_CONFLICT", "The document draft changed. Reload it before saving again.");
    }
  } else {
    const versionNo = await database.prepare(`
      SELECT COALESCE(MAX(version_no), 0) + 1 AS nextVersion
      FROM document_format_versions WHERE format_id = ?
    `).bind(format.id).first<{ nextVersion: number }>();
    const draftId = makeId();
    const statements = [
      database.prepare(`
        INSERT INTO document_format_versions (id, format_id, version_no, state, layout_json, created_by, created_at, published_at)
        SELECT ?, ?, ?, 'DRAFT', ?, ?, ?, NULL
        WHERE EXISTS (SELECT 1 FROM document_formats WHERE id = ? AND classroom_id = ?)
          AND NOT EXISTS (SELECT 1 FROM document_format_versions WHERE format_id = ? AND state = 'DRAFT')
      `).bind(draftId, format.id, versionNo?.nextVersion ?? 1, JSON.stringify(layout), actor.userId, timestamp, format.id, classroomId, format.id),
      ...assetIds.map((assetId) => database.prepare(`
        INSERT INTO document_format_assets (version_id, file_asset_id)
        SELECT ?, id FROM file_assets
        WHERE id = ? AND parent_id = ? AND category = 'DOCUMENT_FORMAT_LOGO'
          AND EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
      `).bind(draftId, assetId, classroomId, draftId)),
      database.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'DOCUMENT_FORMAT_DRAFT_SAVED', 'DOCUMENT_FORMAT', ?, ?, NULL, ?
        WHERE EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
      `).bind(makeId(), actor.userId, format.id, JSON.stringify({ type, versionNo: versionNo?.nextVersion ?? 1, requestId: requestId ?? null }), timestamp, draftId),
    ];
    const results = await database.batch(statements);
    if (results[0]?.meta.changes !== 1) {
      throw new RequestError(409, "DOCUMENT_DRAFT_CONFLICT", "The document draft changed. Reload it before saving again.");
    }
  }
  return getClassroomDocumentFormat(database, actor, classroomId, type);
}

export async function publishClassroomDocumentFormat(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  type: DocumentFormatType,
  draftId: string,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireWritableClassroom(database, actor, classroomId);
  const format = await formatRow(database, classroomId, type);
  if (!format) throw new RequestError(409, "NO_DOCUMENT_DRAFT", "Save a document draft before publishing.");
  const draft = await database.prepare(`
    SELECT id, version_no AS versionNo, layout_json AS layoutJson
    FROM document_format_versions
    WHERE id = ? AND format_id = ? AND state = 'DRAFT' LIMIT 1
  `).bind(draftId, format.id).first<{ id: string; versionNo: number; layoutJson: string }>();
  if (!draft) throw new RequestError(409, "DOCUMENT_DRAFT_CONFLICT", "The document draft changed. Reload it before publishing.");
  const layout = validateDocumentLayout(type, JSON.parse(draft.layoutJson));
  if (layout.blocks.length === 0) {
    throw new RequestError(422, "EMPTY_DOCUMENT_LAYOUT", "Add content to the format before publishing.");
  }
  await validateClassroomAssets(database, classroomId, collectDocumentAssetIds(layout));
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE document_format_versions SET state = 'SUPERSEDED'
      WHERE format_id = ? AND state = 'PUBLISHED'
        AND EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'DRAFT')
    `).bind(format.id, draft.id),
    database.prepare(`
      UPDATE document_format_versions SET state = 'PUBLISHED', published_at = ?
      WHERE id = ? AND format_id = ? AND state = 'DRAFT'
    `).bind(timestamp, draft.id, format.id),
    database.prepare(`
      UPDATE document_formats SET published_version_id = ?, updated_at = ?
      WHERE id = ? AND classroom_id = ?
        AND published_version_id IS NOT ?
        AND EXISTS (SELECT 1 FROM document_format_versions WHERE id = ? AND state = 'PUBLISHED')
    `).bind(draft.id, timestamp, format.id, classroomId, draft.id, draft.id),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DOCUMENT_FORMAT_PUBLISHED', 'DOCUMENT_FORMAT', ?, ?, NULL, ?
      WHERE changes() = 1
        AND EXISTS (SELECT 1 FROM document_formats WHERE id = ? AND published_version_id = ?)
    `).bind(makeId(), actor.userId, format.id, JSON.stringify({ type, versionNo: draft.versionNo, requestId: requestId ?? null }), timestamp, format.id, draft.id),
  ]);
  if (results[1]?.meta.changes !== 1 || results[2]?.meta.changes !== 1) {
    throw new RequestError(409, "DOCUMENT_DRAFT_CONFLICT", "The document draft changed before it could be published.");
  }
  return getClassroomDocumentFormat(database, actor, classroomId, type);
}

async function checksumHex(bytes: Uint8Array): Promise<string> {
  const copy = Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function loadClassroomLogo(
  environment: DocumentFormatEnvironment,
  classroomId: string,
  assetId: string,
) {
  const asset = await environment.DB.prepare(`
    SELECT id, owner_user_id AS ownerUserId, storage_key AS storageKey,
      mime_type AS mimeType, size_bytes AS sizeBytes, checksum
    FROM file_assets
    WHERE id = ? AND parent_id = ? AND category = 'DOCUMENT_FORMAT_LOGO'
      AND scan_status <> 'DELETE_PENDING'
    LIMIT 1
  `).bind(assetId, classroomId).first<LogoRow>();
  if (!asset) throw new RequestError(422, "INVALID_DOCUMENT_ASSET", "One or more logos are not available to this classroom.");
  const object = await environment.FILES.get(asset.storageKey);
  if (
    !object
    || object.size !== asset.sizeBytes
    || object.customMetadata?.ownerUserId !== asset.ownerUserId
    || object.customMetadata?.checksum !== asset.checksum
    || object.httpMetadata?.contentType !== asset.mimeType
  ) {
    throw new RequestError(503, "DOCUMENT_ASSET_UNAVAILABLE", "A document logo could not be loaded. Please try again.");
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (await checksumHex(bytes) !== asset.checksum) {
    throw new RequestError(503, "DOCUMENT_ASSET_UNAVAILABLE", "A document logo could not be verified. Please try again.");
  }
  return { mimeType: asset.mimeType, bytes };
}

function sampleData(type: DocumentFormatType): DocumentRenderData {
  const common = {
    "intern.fullName": "Alex Rivera",
    "intern.internCode": "12345",
    "intern.companyName": "Sample Company",
    "instructor.fullName": "Jordan Lee",
    "classroom.name": "Sample Classroom",
    "totals.hours": "16.00",
    "totals.minutes": "960",
    "signature.internLabel": "Intern signature",
    "signature.instructorLabel": "Instructor signature",
  };
  if (type === "WEEKLY_ACCOMPLISHMENT") {
    return {
      fields: {
        ...common,
        "week.start": "2026-11-16",
        "week.end": "2026-11-22",
        "week.label": "November 16–22, 2026",
      },
      repeats: {
        "weekly.days": [
          { "day.date": "2026-11-16", "day.title": "Project planning", "day.activities": "Prepared the weekly schedule and reviewed project requirements.", "day.hours": "8.00", "day.attachmentNames": "planning.pdf" },
          { "day.date": "2026-11-17", "day.title": "Implementation", "day.activities": "Completed the assigned tasks and documented the results.", "day.hours": "8.00", "day.attachmentNames": "" },
        ],
      },
    };
  }
  return {
    fields: {
      ...common,
      "month.label": "November 2026",
      "month.year": "2026",
      "month.number": "11",
    },
    repeats: {
      "monthly.attendance": [
        { "attendance.date": "2026-11-16", "attendance.timeIn": "08:00", "attendance.timeOut": "17:00", "attendance.hours": "8.00", "attendance.status": "Complete" },
        { "attendance.date": "2026-11-17", "attendance.timeIn": "08:00", "attendance.timeOut": "17:00", "attendance.hours": "8.00", "attendance.status": "Complete" },
      ],
    },
  };
}

export async function previewClassroomDocumentFormat(
  environment: DocumentFormatEnvironment,
  actor: AuthenticatedActor,
  classroomId: string,
  type: DocumentFormatType,
  rawLayout: unknown,
) {
  requireRole(actor, "INSTRUCTOR");
  await requireWritableClassroom(environment.DB, actor, classroomId);
  const layout = validateDocumentLayout(type, rawLayout);
  await validateClassroomAssets(environment.DB, classroomId, collectDocumentAssetIds(layout));
  return renderDocumentPdf(layout, sampleData(type), (assetId) => loadClassroomLogo(environment, classroomId, assetId));
}
