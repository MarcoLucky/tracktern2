import { RequestError } from "@/server/http";
import { driveAccess, requireDriveEnabled, type DriveEnvironment, type DriveTokenCache } from "./connection";

const files = "https://www.googleapis.com/drive/v3/files";
const folderMime = "application/vnd.google-apps.folder";
const fields = "id,mimeType,size,trashed,ownedByMe,shared,parents,appProperties,sha256Checksum";
const validId = (value: string) => /^[A-Za-z0-9_-]{1,200}$/.test(value);
export const isDriveKey = (key: string) => key.startsWith("drive/");
type Mapping = { owner: string; subject: string; remote_id: string; parent_id: string | null; checksum: string | null };
type Metadata = { id: string; mimeType: string; size?: string; trashed: boolean; ownedByMe: boolean; shared: boolean; parents?: string[]; appProperties?: Record<string, string>; sha256Checksum?: string };

async function request(token: string, url: string, init: RequestInit = {}) {
  const operation = url.includes("/generateIds") ? "allocate_id"
    : url.includes("/upload/") ? "upload_image"
      : url.includes("?alt=media") ? "read_image"
        : init.method === "POST" ? "create_folder"
          : init.method === "PATCH" ? "update_file" : "read_metadata";
  const timeout = operation === "upload_image" ? 25_000 : 15_000;
  // Reads and preallocated-ID creates are safe to retry after an ambiguous response.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: "Bearer " + token }, redirect: "manual", signal: AbortSignal.timeout(timeout) });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive returned an unexpected redirect. Try again.");
      }
      if (attempt || ![502, 503, 504].includes(response.status)) return response;
      console.error(JSON.stringify({ event: "drive_provider_retry", operation, attempt: attempt + 1, status: response.status }));
      await response.body?.cancel();
    } catch (error) {
      if (error instanceof RequestError) throw error;
      const cause = error instanceof Error ? error.cause : undefined;
      const rawCode = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
      console.error(JSON.stringify({
        event: "drive_provider_transport_failure", operation, attempt: attempt + 1,
        errorType: error instanceof Error ? error.name : "unknown",
        ...(cause instanceof Error ? { causeType: cause.name } : {}),
        ...(typeof rawCode === "string" && /^[A-Z0-9_]{1,64}$/.test(rawCode) ? { networkCode: rawCode } : {}),
      }));
      if (attempt) break;
    }
    await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 300));
  }
  throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive could not be reached. Try again.");
}

async function check(response: Response) {
  if (response.ok) return;
  if (response.status === 404) throw unavailable();
  if (response.status === 401) throw new RequestError(409, "DRIVE_RECONNECT", "Reconnect your Google Drive in settings.");
  if (response.status === 403 || response.status === 429) {
    const body = await response.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null;
    const reasons = body?.error?.errors?.map(error => error.reason) ?? [];
    if (reasons.includes("storageQuotaExceeded")) throw new RequestError(409, "DRIVE_STORAGE_FULL", "Free space in your Google Drive and retry the upload.");
    if (response.status === 429 || reasons.some(reason => reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")) {
      throw new RequestError(429, "DRIVE_RATE_LIMITED", "Google Drive is receiving too many requests. Retry shortly.");
    }
    throw new RequestError(409, "DRIVE_ACCESS_DENIED", "Check access to your private Drive report folder and retry.");
  }
  throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is temporarily unavailable. Retry later.");
}
function unavailable() {
  return new RequestError(409, "DRIVE_SOURCE_UNAVAILABLE", "Restore the original private image in Google Drive, or replace it in the daily report and generate a new weekly PDF.");
}
async function allocate(token: string, count: number) {
  const response = await request(token, files + "/generateIds?count=" + count + "&space=drive");
  await check(response);
  const { ids } = await response.json() as { ids: string[] };
  if (ids.length !== count || !ids.every(validId)) throw unavailable();
  return ids;
}

export async function reserveDriveObject(env: DriveEnvironment, key: string, owner: string) {
  const { subject, token } = await driveAccess(env, owner);
  const [id] = await allocate(token, 1);
  await env.DB.prepare("INSERT INTO drive_objects(storage_key,owner,subject,remote_id) VALUES(?,?,?,?)").bind(key, owner, subject, id).run();
}

async function mapping(env: DriveEnvironment, key: string) {
  const row = await env.DB.prepare("SELECT owner,subject,remote_id,parent_id,checksum FROM drive_objects WHERE storage_key=?").bind(key).first<Mapping>();
  if (!row || !validId(row.remote_id)) throw unavailable();
  return row;
}

async function metadata(token: string, id: string) {
  const response = await request(token, files + "/" + id + "?fields=" + fields);
  await check(response);
  return await response.json() as Metadata;
}
function privateObject(meta: Metadata) {
  return meta.ownedByMe === true && meta.shared === false && meta.trashed === false;
}

async function destination(env: DriveEnvironment, row: Mapping, token: string, attendance: string) {
  const info = await env.DB.prepare(`SELECT cm.id AS membership,c.name AS classroom,a.attendance_date AS date FROM attendance_records a
    JOIN classroom_memberships cm ON cm.id=a.membership_id JOIN classrooms c ON c.id=cm.classroom_id
    WHERE a.id=? AND cm.intern_user_id=? AND cm.status='ACTIVE' AND a.status='COMPLETE'`).bind(attendance, row.owner).first<{ membership: string; classroom: string; date: string }>();
  if (!info) throw unavailable();
  const segments = [["root", "TernSkool"], [info.membership, info.classroom], ["daily", "Daily Accomplishments"], [info.date.slice(0, 7), info.date.slice(0, 7)], [info.date, info.date]];
  let parent: string | undefined;
  let path = "";
  const spare = await allocate(token, segments.length);
  for (const [logical, name] of segments) {
    // Descendants of a recreated folder get a new logical destination.
    path += "/" + (parent ?? "my-drive") + "/" + logical;
    const proposed = spare.pop()!;
    await env.DB.prepare("INSERT OR IGNORE INTO drive_folders(owner,subject,path,remote_id) VALUES(?,?,?,?)").bind(row.owner, row.subject, path, proposed).run();
    const folder = await env.DB.prepare("SELECT remote_id,ready FROM drive_folders WHERE owner=? AND subject=? AND path=?")
      .bind(row.owner, row.subject, path).first<{ remote_id: string; ready: number }>();
    if (!folder || !validId(folder.remote_id)) throw unavailable();
    let id = folder.remote_id;
    let response = await request(token, files + "/" + id + "?fields=" + fields);
    if (folder.ready && (response.status === 404 || (response.ok && (await response.clone().json() as Metadata).trashed))) {
      await env.DB.prepare("UPDATE drive_folders SET remote_id=?,ready=0 WHERE owner=? AND subject=? AND path=? AND remote_id=?")
        .bind(proposed, row.owner, row.subject, path, id).run();
      id = (await env.DB.prepare("SELECT remote_id FROM drive_folders WHERE owner=? AND subject=? AND path=?")
        .bind(row.owner, row.subject, path).first<string>("remote_id"))!;
      if (!id || !validId(id)) throw unavailable();
      response = await request(token, files + "/" + id + "?fields=" + fields);
    }
    if (response.status === 404) {
      response = await request(token, files + "?fields=" + fields, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name, mimeType: folderMime, parents: [parent ?? "root"], appProperties: { ternskoolFolder: id } })
      });
      if (response.status === 409) response = await request(token, files + "/" + id + "?fields=" + fields);
    }
    await check(response);
    const meta = await response.json() as Metadata;
    if (!privateObject(meta) || meta.mimeType !== folderMime || meta.appProperties?.ternskoolFolder !== id || (parent && !meta.parents?.includes(parent))) throw unavailable();
    if (!folder.ready || folder.remote_id !== id) {
      await env.DB.prepare("UPDATE drive_folders SET ready=1 WHERE owner=? AND subject=? AND path=? AND remote_id=?")
        .bind(row.owner, row.subject, path, id).run();
    }
    parent = id;
  }
  return parent!;
}

export async function putDriveImage(env: DriveEnvironment, key: string, owner: string, attendance: string, name: string, mime: string, bytes: Uint8Array, checksum: string) {
  requireDriveEnabled(env);
  const row = await mapping(env, key);
  if (row.owner !== owner) throw unavailable();
  const { token } = await driveAccess(env, owner, row.subject);
  const parent = await destination(env, row, token, attendance);
  const saved = await env.DB.prepare("UPDATE drive_objects SET parent_id=?,checksum=? WHERE storage_key=? AND (checksum IS NULL OR checksum=?)").bind(parent, checksum, key, checksum).run();
  if (!saved.meta.changes) throw unavailable();
  const boundary = "ternskool" + crypto.randomUUID();
  const meta = { id: row.remote_id, name, mimeType: mime, parents: [parent], appProperties: { ternskoolUpload: key.slice(6) } };
  const body = new Blob(["--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n", JSON.stringify(meta),
  "\r\n--" + boundary + "\r\nContent-Type: " + mime + "\r\n\r\n", Uint8Array.from(bytes), "\r\n--" + boundary + "--\r\n"]);
  const response = await request(token, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body });
  if (response.status !== 409) await check(response);
  await verifiedMetadata(token, { ...row, parent_id: parent, checksum }, key, mime, bytes.length);
}

async function verifiedMetadata(token: string, row: Mapping, key: string, mime: string, size: number) {
  const meta = await metadata(token, row.remote_id);
  if (meta.trashed) throw unavailable();
  if (row.checksum && meta.sha256Checksum?.toLowerCase() !== row.checksum) {
    throw new RequestError(409, "DRIVE_SOURCE_MODIFIED", "The Drive image has changed. Restore the original or replace it in the daily report and generate a new PDF.");
  }
  if (!privateObject(meta) || meta.appProperties?.ternskoolUpload !== key.slice(6) || !meta.parents?.includes(row.parent_id ?? "")
    || meta.mimeType !== mime || Number(meta.size) !== size || !row.checksum || meta.sha256Checksum?.toLowerCase() !== row.checksum) throw unavailable();
}

export async function readDriveImage(env: DriveEnvironment, key: string, owner: string, mime: string, size: number, expected?: string, cache?: DriveTokenCache) {
  const row = await mapping(env, key);
  if (owner !== row.owner || !row.checksum || (expected && expected !== row.checksum) || size > 5 * 1024 * 1024 || size < 1) throw unavailable();
  const { token } = await driveAccess(env, owner, row.subject, cache);
  await verifiedMetadata(token, row, key, mime, size);
  const response = await request(token, files + "/" + row.remote_id + "?alt=media", { headers: { Range: "bytes=0-" + size } });
  await check(response);
  const reader = response.body?.getReader();
  if (!reader) throw unavailable();
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) { await reader.cancel(); throw unavailable(); }
    bytes.set(value, offset);
    offset += value.length;
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const checksum = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  if (offset !== size || checksum !== row.checksum) throw unavailable();
  return { size, body: bytes, arrayBuffer: async () => bytes.buffer, httpMetadata: { contentType: mime }, customMetadata: { ownerUserId: owner, uploadIntentId: key.slice(6), checksum } };
}

export async function deleteStoredObject(env: DriveEnvironment & { FILES: R2Bucket }, key: string) {
  if (!isDriveKey(key)) { await env.FILES.delete(key); return; }
  const row = await env.DB.prepare("SELECT * FROM drive_objects WHERE storage_key=?").bind(key).first<Mapping>();
  if (!row) return;
  if (row.checksum) {
    const { token, active } = await driveAccess(env, row.owner, row.subject);
    if (active) {
      const response = await request(token, files + "/" + row.remote_id + "?fields=" + fields);
      if (response.status !== 404) {
        await check(response);
        const meta = await response.json() as Metadata;
        if (!meta.ownedByMe || meta.appProperties?.ternskoolUpload !== key.slice(6)) throw unavailable();
        if (!meta.trashed) await check(await request(token, files + "/" + row.remote_id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) }));
      }
    }
  }
  await env.DB.prepare("DELETE FROM drive_objects WHERE storage_key=?").bind(key).run();
}
