import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { requireInstructorClassroomManager } from "@/server/dal/access";

export interface LocationEnvironment { DB: D1Database }

function id() { return crypto.randomUUID(); }
function requiredText(value: string, max: number, code: string, label: string): string {
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > max) throw new RequestError(422, code, `${label} must contain 1 to ${max} characters.`);
  return cleaned;
}
function validCoordinates(latitude: number, longitude: number) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new RequestError(422, "INVALID_LOCATION", "Choose a valid map position.");
  }
}
async function requireOwnedClass(db: D1Database, actor: AuthenticatedActor, classroomId: string) {
  await requireInstructorClassroomManager(db, actor, classroomId);
  const row = await db.prepare(`SELECT status FROM classrooms WHERE id = ? LIMIT 1`)
    .bind(classroomId).first<{ status: string }>();
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (row.status !== "ACTIVE") throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
}

export async function getInstructorLocationSettings(db: D1Database, actor: AuthenticatedActor, classroomId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const [policy, slots] = await Promise.all([
    db.prepare(`SELECT location_required, location_policy_version FROM classrooms WHERE id = ?`).bind(classroomId)
      .first<{ location_required: number; location_policy_version: number }>(),
    db.prepare(`SELECT s.id, s.label, s.radius_m, s.active, s.created_at, s.updated_at,
      (SELECT COUNT(*) FROM membership_location_pins p WHERE p.slot_id = s.id AND p.revoked_at IS NULL) AS locked_count
      FROM classroom_location_slots s WHERE s.classroom_id = ? ORDER BY s.created_at, s.id`).bind(classroomId)
      .all<{ id: string; label: string; radius_m: number; active: number; locked_count: number }>(),
  ]);
  return { locationRequired: policy?.location_required === 1, policyVersion: policy?.location_policy_version ?? 1,
    activeSlotCount: (slots.results ?? []).filter((slot) => Number(slot.active) === 1).length,
    slots: (slots.results ?? []).map((slot) => ({ id: slot.id, label: slot.label, radiusM: Number(slot.radius_m), active: Number(slot.active) === 1, lockedCount: Number(slot.locked_count) })) };
}

export async function setLocationPolicy(db: D1Database, actor: AuthenticatedActor, classroomId: string, enabled: boolean, requestId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare(`UPDATE classrooms SET location_required = ?, location_policy_version = location_policy_version + 1, updated_at = ?
      WHERE id = ? AND status = 'ACTIVE' AND (instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = classrooms.id
          AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      ))
      AND (? = 0 OR (SELECT COUNT(*) FROM classroom_location_slots s WHERE s.classroom_id = classrooms.id AND s.active = 1) > 0)`)
      .bind(enabled ? 1 : 0, now, classroomId, actor.userId, actor.userId, enabled ? 1 : 0),
    db.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_LOCATION_POLICY_UPDATED', 'CLASSROOM', ?, ?, NULL, ? WHERE changes() = 1`)
      .bind(id(), actor.userId, classroomId, JSON.stringify({ enabled, requestId }), now),
  ]);
  if (result[0].meta.changes !== 1) {
    const count = await db.prepare(`SELECT COUNT(*) AS total FROM classroom_location_slots WHERE classroom_id = ? AND active = 1`).bind(classroomId).first<{ total: number }>();
    if (enabled && Number(count?.total ?? 0) === 0) throw new RequestError(409, "LOCATION_SLOTS_REQUIRED", "Add an active location before enabling location checks.");
    throw new RequestError(409, "POLICY_CHANGED", "The classroom policy changed. Refresh and try again.");
  }
  return getInstructorLocationSettings(db, actor, classroomId);
}

export async function createLocationSlot(db: D1Database, actor: AuthenticatedActor, classroomId: string, label: string, radiusM: number, requestId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const cleanLabel = requiredText(label, 80, "INVALID_LOCATION_SLOT", "Location name");
  if (!Number.isInteger(radiusM) || radiusM < 10 || radiusM > 3000) throw new RequestError(422, "INVALID_LOCATION_SLOT", "Radius must be between 10 and 3,000 meters.");
  const now = new Date().toISOString(); const slotId = id();
  const result = await db.batch([
    db.prepare(`INSERT INTO classroom_location_slots (id, classroom_id, label, radius_m, active, created_at, updated_at, deactivated_at)
      SELECT ?, ?, ?, ?, 1, ?, ?, NULL WHERE (SELECT COUNT(*) FROM classroom_location_slots WHERE classroom_id = ? AND active = 1) < 2
        AND EXISTS (SELECT 1 FROM classrooms c WHERE c.id = ? AND c.status = 'ACTIVE' AND (c.instructor_user_id = ? OR EXISTS (
          SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
            AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
        )))`)
      .bind(slotId, classroomId, cleanLabel, radiusM, now, now, classroomId, classroomId, actor.userId, actor.userId),
    db.prepare(`UPDATE classrooms SET location_policy_version=location_policy_version+1, updated_at=? WHERE id=? AND EXISTS
      (SELECT 1 FROM classroom_location_slots WHERE id=? AND created_at=?)`).bind(now, classroomId, slotId, now),
    db.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_LOCATION_SLOT_CREATED', 'CLASSROOM_LOCATION_SLOT', ?, ?, NULL, ? WHERE changes() = 1`)
      .bind(id(), actor.userId, slotId, JSON.stringify({ classroomId, label: cleanLabel, radiusM, requestId }), now),
  ]);
  if (result[0].meta.changes !== 1) throw new RequestError(409, "LOCATION_SLOT_LIMIT", "A classroom can have at most two active location slots.");
  return getInstructorLocationSettings(db, actor, classroomId);
}

export async function updateLocationSlot(db: D1Database, actor: AuthenticatedActor, classroomId: string, slotId: string, input: { label?: string; radiusM?: number; active?: boolean }, requestId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const old = await db.prepare(`SELECT id, label, radius_m, active FROM classroom_location_slots WHERE id = ? AND classroom_id = ?`).bind(slotId, classroomId)
    .first<{ id: string; label: string; radius_m: number; active: number }>();
  if (!old) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const label = input.label === undefined ? old.label : requiredText(input.label, 80, "INVALID_LOCATION_SLOT", "Location name");
  const radius = input.radiusM ?? Number(old.radius_m);
  if (!Number.isInteger(radius) || radius < 10 || radius > 3000) throw new RequestError(422, "INVALID_LOCATION_SLOT", "Radius must be between 10 and 3,000 meters.");
  const active = input.active ?? (old.active === 1);
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare(`UPDATE classroom_location_slots SET label = ?, radius_m = ?, active = ?, updated_at = ?, deactivated_at = ?
      WHERE id = ? AND classroom_id = ? AND active = ?
      AND (? = 0 OR active = 1 OR (SELECT COUNT(*) FROM classroom_location_slots WHERE classroom_id = ? AND active = 1) < 2)
      AND (? = 1 OR NOT EXISTS (SELECT 1 FROM classrooms WHERE id = ? AND location_required = 1 AND
        (SELECT COUNT(*) FROM classroom_location_slots WHERE classroom_id = ? AND active = 1) <= 1))
      AND EXISTS (SELECT 1 FROM classrooms c WHERE c.id = classroom_location_slots.classroom_id AND c.status = 'ACTIVE'
        AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
          AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT')))`)
      .bind(label, radius, active ? 1 : 0, now, active ? null : now, slotId, classroomId, old.active, active ? 1 : 0, classroomId,
        active ? 1 : 0, classroomId, classroomId, actor.userId, actor.userId),
    db.prepare(`UPDATE classrooms SET location_policy_version=location_policy_version+1, updated_at=? WHERE id=? AND EXISTS
      (SELECT 1 FROM classroom_location_slots WHERE id=? AND updated_at=?)`).bind(now, classroomId, slotId, now),
    db.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'CLASSROOM_LOCATION_SLOT_UPDATED', 'CLASSROOM_LOCATION_SLOT', ?, ?, NULL, ? WHERE changes() = 1`)
      .bind(id(), actor.userId, slotId, JSON.stringify({ classroomId, before: { label: old.label, radiusM: old.radius_m, active: old.active === 1 }, after: { label, radiusM: radius, active }, requestId }), now),
  ]);
  if (result[0].meta.changes !== 1) throw new RequestError(409, "POLICY_CHANGED", "The location slot or policy changed. Refresh and try again.");
  return getInstructorLocationSettings(db, actor, classroomId);
}

export async function getInternLocations(db: D1Database, actor: AuthenticatedActor, classroomId: string) {
  requireRole(actor, "INTERN");
  const membership = await db.prepare(`SELECT m.id, m.status, c.status AS classroom_status, c.name AS classroom_name,
    c.location_required, c.location_policy_version
    FROM classroom_memberships m JOIN classrooms c ON c.id = m.classroom_id
    WHERE m.classroom_id = ? AND m.intern_user_id = ? LIMIT 1`).bind(classroomId, actor.userId)
    .first<{ id: string; status: string; classroom_status: string; classroom_name: string; location_required: number; location_policy_version: number }>();
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const rows = await db.prepare(`SELECT s.id AS slot_id, s.label, s.radius_m, s.active,
    p.id AS pin_id, p.company_name, p.map_address, p.latitude, p.longitude, p.created_at AS pin_created_at
    FROM classroom_location_slots s LEFT JOIN membership_location_pins p
      ON p.slot_id = s.id AND p.membership_id = ? AND p.revoked_at IS NULL
    WHERE s.classroom_id = ? ORDER BY s.created_at, s.id`).bind(membership.id, classroomId).all();
  return { classroomId, classroomName: membership.classroom_name, locationRequired: membership.location_required === 1,
    policyVersion: membership.location_policy_version, canConfigure: membership.status === "ACTIVE" && membership.classroom_status === "ACTIVE",
    remainingSlots: Math.max(0, (rows.results ?? []).filter((r) => Number(r.active) === 1).length - (rows.results ?? []).filter((r) => Boolean(r.pin_id) && Number(r.active) === 1).length),
    slots: (rows.results ?? []).map((r) => ({ id: r.slot_id, label: r.label, radiusM: Number(r.radius_m), active: Number(r.active) === 1,
      pin: r.pin_id ? { id: r.pin_id, companyName: r.company_name, mapAddress: r.map_address, latitude: Number(r.latitude), longitude: Number(r.longitude), createdAt: r.pin_created_at } : null })) };
}

export async function createInternLocationPin(db: D1Database, actor: AuthenticatedActor, classroomId: string, slotId: string, input: { companyName: string; mapAddress?: string | null; latitude: number; longitude: number }, requestId: string) {
  requireRole(actor, "INTERN");
  const companyName = requiredText(input.companyName, 120, "INVALID_LOCATION", "Company name");
  const mapAddress = input.mapAddress?.trim().slice(0, 240) || null;
  validCoordinates(input.latitude, input.longitude);
  const now = new Date().toISOString(); const pinId = id();
  const result = await db.batch([
    db.prepare(`INSERT INTO membership_location_pins (id, membership_id, slot_id, company_name, map_address, latitude, longitude, created_at)
      SELECT ?, m.id, s.id, ?, ?, ?, ?, ? FROM classroom_memberships m
      JOIN classrooms c ON c.id = m.classroom_id JOIN classroom_location_slots s ON s.classroom_id = c.id
      WHERE c.id = ? AND m.intern_user_id = ? AND m.status = 'ACTIVE' AND c.status = 'ACTIVE'
        AND s.id = ? AND s.active = 1 AND NOT EXISTS (SELECT 1 FROM membership_location_pins p WHERE p.membership_id = m.id AND p.slot_id = s.id AND p.revoked_at IS NULL)`)
      .bind(pinId, companyName, mapAddress, input.latitude, input.longitude, now, classroomId, actor.userId, slotId),
    db.prepare(`UPDATE classrooms SET location_policy_version=location_policy_version+1, updated_at=? WHERE id=? AND EXISTS
      (SELECT 1 FROM membership_location_pins p WHERE p.id=? AND p.created_at=?)`).bind(now, classroomId, pinId, now),
    db.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'MEMBERSHIP_LOCATION_PIN_CREATED', 'MEMBERSHIP_LOCATION_PIN', ?, ?, NULL, ? WHERE changes() = 1`)
      .bind(id(), actor.userId, pinId, JSON.stringify({ classroomId, slotId, requestId }), now),
  ]);
  if (result[0].meta.changes !== 1) {
    const owns = await db.prepare(`SELECT 1 FROM classroom_memberships m JOIN classrooms c ON c.id=m.classroom_id WHERE c.id=? AND m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE'`).bind(classroomId, actor.userId).first();
    if (!owns) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    throw new RequestError(409, "PIN_ALREADY_LOCKED", "This location is no longer available for setup. Refresh your locations.");
  }
  return getInternLocations(db, actor, classroomId);
}

export async function resetInternLocationPin(db: D1Database, actor: AuthenticatedActor, classroomId: string, membershipId: string, slotId: string, requestId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const pin = await db.prepare(`SELECT p.id FROM membership_location_pins p
    JOIN classroom_memberships m ON m.id=p.membership_id JOIN classroom_location_slots s ON s.id=p.slot_id
    WHERE p.membership_id=? AND p.slot_id=? AND p.revoked_at IS NULL AND m.classroom_id=? AND s.classroom_id=? LIMIT 1`)
    .bind(membershipId, slotId, classroomId, classroomId).first<{ id: string }>();
  if (!pin) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare(`UPDATE membership_location_pins SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL
      AND EXISTS (SELECT 1 FROM classroom_memberships m WHERE m.id = membership_location_pins.membership_id AND m.classroom_id = ?)
      AND EXISTS (SELECT 1 FROM classroom_location_slots s WHERE s.id = membership_location_pins.slot_id AND s.classroom_id = ?)
      AND EXISTS (SELECT 1 FROM classrooms c WHERE c.id = ? AND c.status = 'ACTIVE' AND (c.instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
          AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      )))`)
      .bind(now, actor.userId, pin.id, classroomId, classroomId, classroomId, actor.userId, actor.userId),
    db.prepare(`UPDATE classrooms SET location_policy_version=location_policy_version+1, updated_at=? WHERE id=? AND EXISTS (
      SELECT 1 FROM membership_location_pins p JOIN classroom_memberships m ON m.id=p.membership_id
      WHERE p.id=? AND p.revoked_at=? AND m.classroom_id=?)`).bind(now, classroomId, pin.id, now, classroomId),
    db.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'MEMBERSHIP_LOCATION_PIN_REVOKED', 'MEMBERSHIP_LOCATION_PIN', ?, ?, NULL, ? WHERE changes() = 1`)
      .bind(id(), actor.userId, pin.id, JSON.stringify({ classroomId, membershipId, slotId, requestId }), now),
  ]);
  if (result[0].meta.changes !== 1) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return { reset: true };
}

export async function getInstructorMembershipLocations(db: D1Database, actor: AuthenticatedActor, classroomId: string, membershipId: string) {
  requireRole(actor, "INSTRUCTOR"); await requireOwnedClass(db, actor, classroomId);
  const rows = await db.prepare(`SELECT s.id AS slot_id, s.label, s.radius_m, s.active, p.id AS pin_id,
    p.company_name, p.map_address, p.latitude, p.longitude, p.created_at AS pin_created_at
    FROM classroom_location_slots s LEFT JOIN membership_location_pins p ON p.slot_id=s.id AND p.membership_id=? AND p.revoked_at IS NULL
    JOIN classroom_memberships m ON m.id=? AND m.classroom_id=s.classroom_id
    WHERE s.classroom_id=? ORDER BY s.created_at, s.id`).bind(membershipId, membershipId, classroomId).all();
  return { slots: (rows.results ?? []).map((r) => ({ id: r.slot_id, label: r.label, radiusM: Number(r.radius_m), active: Number(r.active) === 1,
    pin: r.pin_id ? { id: r.pin_id, companyName: r.company_name, mapAddress: r.map_address, latitude: Number(r.latitude), longitude: Number(r.longitude), createdAt: r.pin_created_at } : null })) };
}
