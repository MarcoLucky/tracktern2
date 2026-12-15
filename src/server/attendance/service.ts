import type {
  AttendanceAction,
  AttendanceCorrectionStatus,
  AttendanceLocationCapture,
  AttendanceRecordDto,
  AttendanceStatus,
  InstructorAttendanceRecordDto,
  InstructorAttendanceSummaryDto,
  InternAttendanceDto,
  PaginationMeta,
  PermittedAttendanceAction,
} from "@/shared/api";
import { MAX_ATTENDANCE_LOCATION_ACCURACY_METERS } from "@/shared/api";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess } from "@/server/dal/access";
import { getMembershipProgress } from "@/server/attendance/progress";
import { getInternArchiveSnapshot } from "@/server/classrooms/archive-snapshot";

const MAX_ATTENDANCE_MILLISECONDS = 8 * 60 * 60 * 1000;
const MAX_LOCATION_AGE_MILLISECONDS = 60_000;
const MAX_LOCATION_FUTURE_SKEW_MILLISECONDS = 5_000;
const EARTH_RADIUS_METERS = 6_371_000;

interface AttendanceLocationCheck {
  pinId: string;
  recordedLatitude: number;
  recordedLongitude: number;
  distanceM: number;
  accuracyM: number;
  radiusM: number;
  policyVersion: number;
  checkedAt: string;
}

interface EligibleLocationPin {
  id: string;
  latitude: number;
  longitude: number;
  radius_m: number;
}

export interface AttendanceEnvironment {
  DB: D1Database;
  APP_TIMEZONE?: string;
}

interface MembershipRow {
  id: string;
  classroom_id: string;
  classroom_name: string;
  weekend_attendance_enabled: number;
  location_required: number;
  location_policy_version: number;
  registered_slot_count: number;
  active_pin_count: number;
}

interface AttendanceRow {
  id: string;
  membership_id: string;
  intern_user_id: string;
  attendance_date: string;
  time_in_at: string;
  time_out_at: string | null;
  duration_minutes: number | null;
  timezone: string;
  status: string;
  classroom_id: string;
  classroom_name: string;
  correction_status: string | null;
  correction_id: string | null;
  correction_requested_time_in: string | null;
  correction_requested_time_out: string | null;
  correction_reason: string | null;
  correction_created_at: string | null;
}

interface InstructorAttendanceRow extends AttendanceRow {
  intern_first_name: string;
  intern_last_name: string;
  intern_code: string;
  intern_profile_image_id: string | null;
}

interface LocalClock {
  date: string;
  weekday: number;
}

interface AttendanceState {
  membership: MembershipRow | null;
  localClock: LocalClock;
  isWeekday: boolean;
  actionBlockedReason: "WEEKEND_ATTENDANCE_DISABLED" | "LOCATION_SETUP_REQUIRED" | null;
  permittedAction: PermittedAttendanceAction;
  incompleteAttendance: AttendanceRow | null;
  todayAttendance: AttendanceRow | null;
  currentAttendance: AttendanceRow | null;
}

function timezoneFor(environment: AttendanceEnvironment): string {
  if (!environment.APP_TIMEZONE) throw new Error("The campus timezone is not configured.");
  return environment.APP_TIMEZONE;
}

function localClock(date: Date, timezone: string): LocalClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find((item) => item.type === type);
    if (!part) throw new Error(`The campus clock did not provide ${type}.`);
    return part.value;
  };
  const year = value("year");
  const month = value("month");
  const day = value("day");
  return {
    date: `${year}-${month}-${day}`,
    weekday: new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).getUTCDay(),
  };
}

function isWeekday(clock: LocalClock): boolean {
  return clock.weekday >= 1 && clock.weekday <= 5;
}

function attendanceDayAllowed(clock: LocalClock, membership: MembershipRow): boolean {
  return isWeekday(clock) || membership.weekend_attendance_enabled === 1;
}

function nextLocalDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function addLocalDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function mondayOfWeek(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addLocalDays(date, -((weekday + 6) % 7));
}

function attendanceStatus(value: string): AttendanceStatus {
  if (value === "OPEN" || value === "COMPLETE" || value === "FLAGGED") return value;
  throw new Error("The attendance record has an invalid status.");
}

function correctionStatus(value: string | null): AttendanceCorrectionStatus {
  if (value === null) return "NONE";
  if (value === "PENDING" || value === "APPROVED" || value === "REJECTED") return value;
  throw new Error("The correction request has an invalid status.");
}

function renderedHours(minutes: number | null): string | null {
  return minutes === null ? null : (minutes / 60).toFixed(2);
}

function renderedHoursLabel(minutes: number): string {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(2);
}

function renderedDurationLabel(minutes: number): string {
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} m`;
}

function elapsedDurationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours} h ${String(remainingMinutes).padStart(2, "0")} m`;
}

function toAttendanceDto(row: AttendanceRow): AttendanceRecordDto {
  const requestStatus = correctionStatus(row.correction_status);
  return {
    id: row.id,
    attendanceDate: row.attendance_date,
    timeInAt: row.time_in_at,
    timeOutAt: row.time_out_at,
    renderedMinutes: row.duration_minutes,
    renderedHours: renderedHours(row.duration_minutes),
    renderedDuration: row.duration_minutes === null ? null : renderedDurationLabel(row.duration_minutes),
    timezone: row.timezone,
    status: attendanceStatus(row.status),
    correctionStatus: requestStatus,
    correctionRequest: row.correction_id
      && row.correction_requested_time_in
      && row.correction_requested_time_out
      && row.correction_created_at
      && requestStatus !== "NONE"
      ? {
        id: row.correction_id,
        status: requestStatus,
        requestedTimeInAt: row.correction_requested_time_in,
        requestedTimeOutAt: row.correction_requested_time_out,
        reason: row.correction_reason ?? "",
        createdAt: row.correction_created_at,
      }
      : null,
    classroom: { id: row.classroom_id, name: row.classroom_name },
  };
}

function toInstructorDto(row: InstructorAttendanceRow): InstructorAttendanceRecordDto {
  const requestStatus = correctionStatus(row.correction_status);
  return {
    id: row.id,
    attendanceDate: row.attendance_date,
    timeInAt: row.time_in_at,
    timeOutAt: row.time_out_at,
    renderedMinutes: row.duration_minutes,
    renderedHours: renderedHours(row.duration_minutes),
    renderedDuration: row.duration_minutes === null ? null : renderedDurationLabel(row.duration_minutes),
    timezone: row.timezone,
    status: attendanceStatus(row.status),
    correctionRequest: row.correction_id
      && row.correction_requested_time_in
      && row.correction_requested_time_out
      && row.correction_created_at
      && requestStatus !== "NONE"
      ? {
        id: row.correction_id,
        status: requestStatus,
        requestedTimeInAt: row.correction_requested_time_in,
        requestedTimeOutAt: row.correction_requested_time_out,
        reason: row.correction_reason ?? "",
        createdAt: row.correction_created_at,
      }
      : null,
    intern: {
      id: row.intern_user_id,
      firstName: row.intern_first_name,
      lastName: row.intern_last_name,
      internCode: row.intern_code,
      profileImageId: row.intern_profile_image_id,
    },
  };
}

async function findActiveMembership(database: D1Database, internUserId: string): Promise<MembershipRow | null> {
  return database.prepare(`
    SELECT m.id, m.classroom_id, c.name AS classroom_name, m.weekend_attendance_enabled,
      c.location_required, c.location_policy_version,
      (SELECT COUNT(*) FROM classroom_location_slots s WHERE s.classroom_id=c.id AND s.active=1) AS registered_slot_count,
      (SELECT COUNT(*) FROM membership_location_pins p JOIN classroom_location_slots s ON s.id=p.slot_id AND s.active=1
        WHERE p.membership_id=m.id AND p.revoked_at IS NULL AND s.classroom_id=c.id) AS active_pin_count
    FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id = m.classroom_id
    WHERE m.intern_user_id = ? AND m.status = 'ACTIVE' AND c.status = 'ACTIVE'
    LIMIT 1
  `).bind(internUserId).first<MembershipRow>();
}

async function findAttendance(
  database: D1Database,
  where: string,
  values: (string | number)[],
): Promise<AttendanceRow | null> {
  return database.prepare(`
    SELECT a.id, a.membership_id, a.intern_user_id, a.attendance_date, a.time_in_at,
      a.time_out_at, a.duration_minutes, a.timezone, a.status,
      c.id AS classroom_id, c.name AS classroom_name,
      r.status AS correction_status, r.id AS correction_id,
      r.requested_time_in AS correction_requested_time_in,
      r.requested_time_out AS correction_requested_time_out, r.reason AS correction_reason,
      r.created_at AS correction_created_at
    FROM attendance_records a
    INNER JOIN classroom_memberships m ON m.id = a.membership_id AND m.intern_user_id = a.intern_user_id
    INNER JOIN classrooms c ON c.id = m.classroom_id
    LEFT JOIN dtr_correction_requests r ON r.id = (
      SELECT r2.id FROM dtr_correction_requests r2
      WHERE r2.attendance_id = a.id ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1
    )
    WHERE ${where}
    LIMIT 1
  `).bind(...values).first<AttendanceRow>();
}

async function readAttendanceState(
  environment: AttendanceEnvironment,
  internUserId: string,
  now: Date,
): Promise<AttendanceState> {
  await flagOverdueAttendance(environment.DB, now, internUserId);
  const timezone = timezoneFor(environment);
  const clock = localClock(now, timezone);
  const [membership, incompleteAttendance, todayAttendance] = await Promise.all([
    findActiveMembership(environment.DB, internUserId),
    findAttendance(environment.DB, "a.intern_user_id = ? AND a.status = 'OPEN' AND a.time_out_at IS NULL", [internUserId]),
    findAttendance(environment.DB, "a.intern_user_id = ? AND a.attendance_date = ?", [internUserId, clock.date]),
  ]);
  const isStale = incompleteAttendance
    ? now.getTime() - Date.parse(incompleteAttendance.time_in_at) > MAX_ATTENDANCE_MILLISECONDS
    : false;
  const currentAttendance = todayAttendance
    ?? (incompleteAttendance && !(isStale && incompleteAttendance.attendance_date < clock.date)
      ? incompleteAttendance
      : null);
  const actionClock = incompleteAttendance
    ? localClock(now, incompleteAttendance.timezone)
    : clock;
  let permittedAction: PermittedAttendanceAction = "NONE";
  let actionBlockedReason: AttendanceState["actionBlockedReason"] = null;
  const canTimeIn = membership ? attendanceDayAllowed(clock, membership) : false;
  const canTimeOut = membership ? attendanceDayAllowed(actionClock, membership) : false;

  if (membership) {
    if (todayAttendance?.status === "FLAGGED" && todayAttendance.time_out_at === null) {
      permittedAction = "REQUEST_TIMEOUT_REVIEW";
    } else if (
      incompleteAttendance
      && incompleteAttendance.membership_id === membership.id
      && incompleteAttendance.status === "OPEN"
      && !isStale
      && (
        actionClock.date === incompleteAttendance.attendance_date
        || actionClock.date === nextLocalDate(incompleteAttendance.attendance_date)
      )
    ) {
      if (canTimeOut) permittedAction = "TIME_OUT";
      else actionBlockedReason = "WEEKEND_ATTENDANCE_DISABLED";
    } else if (
      incompleteAttendance
      && incompleteAttendance.membership_id === membership.id
      && incompleteAttendance.status === "OPEN"
      && isStale
      && actionClock.date === incompleteAttendance.attendance_date
    ) {
      permittedAction = "REQUEST_TIMEOUT_REVIEW";
    } else if (
      incompleteAttendance
      && isStale
      && incompleteAttendance.attendance_date < clock.date
      && !todayAttendance
    ) {
      if (canTimeIn) permittedAction = "TIME_IN";
      else actionBlockedReason = "WEEKEND_ATTENDANCE_DISABLED";
    } else if (!incompleteAttendance && !todayAttendance) {
      if (canTimeIn) permittedAction = "TIME_IN";
      else actionBlockedReason = "WEEKEND_ATTENDANCE_DISABLED";
    }
  }

  if (membership?.location_required === 1 && membership.active_pin_count === 0
    && (permittedAction === "TIME_IN" || permittedAction === "TIME_OUT")) {
    actionBlockedReason = "LOCATION_SETUP_REQUIRED";
  }

  return {
    membership,
    localClock: clock,
    isWeekday: isWeekday(clock),
    actionBlockedReason,
    permittedAction,
    incompleteAttendance,
    todayAttendance,
    currentAttendance,
  };
}

export async function flagOverdueAttendance(database: D1Database, now = new Date(), internUserId?: string): Promise<void> {
  await database.prepare(`UPDATE attendance_records SET status='FLAGGED', updated_at=?
    WHERE status='OPEN' AND time_out_at IS NULL AND time_in_at < ?
      ${internUserId ? "AND intern_user_id=?" : ""}`)
    .bind(now.toISOString(), new Date(now.getTime() - MAX_ATTENDANCE_MILLISECONDS).toISOString(), ...(internUserId ? [internUserId] : []))
    .run();
}

function requirePermittedAction(state: AttendanceState, action: AttendanceAction): MembershipRow {
  if (!state.membership) {
    throw new RequestError(409, "ACTIVE_MEMBERSHIP_REQUIRED", "An active classroom membership is required.");
  }
  if (state.actionBlockedReason) {
    if (state.actionBlockedReason === "LOCATION_SETUP_REQUIRED") {
      throw new RequestError(400, "LOCATION_SETUP_REQUIRED", "Set up at least one active classroom location before recording attendance.");
    }
    throw new RequestError(
      409,
      "ATTENDANCE_WEEKEND",
      "Weekend attendance is disabled for this classroom membership.",
    );
  }
  if (state.permittedAction !== action) {
    if (action === "TIME_OUT" && state.permittedAction === "REQUEST_TIMEOUT_REVIEW") {
      throw new RequestError(
        409,
        "ATTENDANCE_REQUIRES_TIMEOUT_REVIEW",
        "This time-out is overdue and must be submitted for Instructor approval.",
      );
    }
    throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "That attendance action is not available in the current state.");
  }
  return state.membership;
}

async function throwIfLocationPolicyChanged(database: D1Database, membership: MembershipRow, pinId?: string): Promise<void> {
  const current = await database.prepare(`SELECT c.location_required, c.location_policy_version,
      EXISTS (SELECT 1 FROM membership_location_pins p JOIN classroom_location_slots s ON s.id=p.slot_id
        WHERE p.membership_id=? AND p.revoked_at IS NULL AND s.active=1 AND s.classroom_id=c.id AND (? IS NULL OR p.id=?)) AS has_pin
    FROM classrooms c WHERE c.id=?`).bind(membership.id, pinId ?? null, pinId ?? null, membership.classroom_id)
    .first<{ location_required: number; location_policy_version: number; has_pin: number }>();
  if (current && (current.location_required !== membership.location_required
    || current.location_policy_version !== membership.location_policy_version
    || (membership.location_required === 1 && current.has_pin === 0))) {
    throw new RequestError(409, "POLICY_CHANGED", "The classroom location policy changed. Refresh your attendance and try again.");
  }
}

function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

async function validateLocationForAttendance(
  database: D1Database,
  membership: MembershipRow,
  location: AttendanceLocationCapture | undefined,
  now: Date,
): Promise<AttendanceLocationCheck> {
  const pins = await database.prepare(`SELECT p.id, p.latitude, p.longitude, s.radius_m
    FROM membership_location_pins p JOIN classroom_location_slots s ON s.id=p.slot_id
    WHERE p.membership_id=? AND s.classroom_id=? AND p.revoked_at IS NULL AND s.active=1
    ORDER BY p.created_at, p.id`).bind(membership.id, membership.classroom_id).all<EligibleLocationPin>();
  if (!(pins.results?.length)) {
    throw new RequestError(400, "LOCATION_SETUP_REQUIRED", "Set up at least one active classroom location before recording attendance.");
  }
  if (!location) {
    throw new RequestError(400, "LOCATION_REQUIRED", "Allow location access and retry this attendance action.");
  }
  if (!Number.isFinite(location.latitude) || location.latitude < -90 || location.latitude > 90
    || !Number.isFinite(location.longitude) || location.longitude < -180 || location.longitude > 180
    || !Number.isFinite(location.accuracyM) || location.accuracyM < 0) {
    throw new RequestError(400, "LOCATION_REQUIRED", "A valid current location is required for attendance.");
  }
  const capturedAt = Date.parse(location.capturedAt);
  const age = now.getTime() - capturedAt;
  if (!Number.isFinite(capturedAt) || age > MAX_LOCATION_AGE_MILLISECONDS || age < -MAX_LOCATION_FUTURE_SKEW_MILLISECONDS) {
    throw new RequestError(400, "LOCATION_REQUIRED", "Your location is no longer current. Retry the attendance action.");
  }
  if (location.accuracyM > MAX_ATTENDANCE_LOCATION_ACCURACY_METERS) {
    throw new RequestError(400, "LOCATION_ACCURACY_LOW", `Your device reports location accuracy of ${Math.ceil(location.accuracyM).toLocaleString()} m. Attendance requires a fresh reading with reported accuracy at or below ${MAX_ATTENDANCE_LOCATION_ACCURACY_METERS.toLocaleString()} m.`);
  }

  const distances = pins.results.map((pin) => ({
    pin,
    distanceM: distanceMeters(location.latitude, location.longitude, Number(pin.latitude), Number(pin.longitude)),
  }));
  const candidates = distances.filter(({ pin, distanceM }) => distanceM + location.accuracyM <= Number(pin.radius_m))
    .sort((left, right) => left.distanceM - right.distanceM);
  const match = candidates[0];
  if (!match) {
    const nearest = distances.sort((left, right) => left.distanceM - right.distanceM)[0];
    throw new RequestError(403, "OUTSIDE_ALLOWED_LOCATION", `Outside work radius: you are ${Math.ceil(nearest.distanceM).toLocaleString()}m away (allowed: ${Number(nearest.pin.radius_m).toLocaleString()}m). GPS accuracy: ${Math.ceil(location.accuracyM).toLocaleString()}m; the full accuracy range must fit inside the radius.`);
  }
  return {
    pinId: match.pin.id,
    recordedLatitude: location.latitude,
    recordedLongitude: location.longitude,
    distanceM: Math.ceil(match.distanceM),
    accuracyM: Math.ceil(location.accuracyM),
    radiusM: Number(match.pin.radius_m),
    policyVersion: membership.location_policy_version,
    checkedAt: now.toISOString(),
  };
}

function localDateTimeValue(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find((item) => item.type === type);
    if (!part) throw new Error(`The campus clock did not provide ${type}.`);
    return part.value;
  };
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`;
}

function localDateTimeToIso(value: string, timezone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new RequestError(400, "INVALID_CORRECTION_TIME", "Enter a valid campus-local date and time.");
  }
  const wallClock = Date.parse(`${value}:00.000Z`);
  if (!Number.isFinite(wallClock) || new Date(wallClock).toISOString().slice(0, 16) !== value) {
    throw new RequestError(400, "INVALID_CORRECTION_TIME", "Enter a valid campus-local date and time.");
  }

  let timestamp = wallClock;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(timestamp));
    const part = (type: Intl.DateTimeFormatPartTypes) => {
      const selected = parts.find((item) => item.type === type);
      if (!selected) throw new Error(`The campus clock did not provide ${type}.`);
      return Number(selected.value);
    };
    const representedAsUtc = Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute"),
    );
    const corrected = wallClock - (representedAsUtc - timestamp);
    if (corrected === timestamp) break;
    timestamp = corrected;
  }

  const result = new Date(timestamp);
  if (!Number.isFinite(result.getTime()) || localDateTimeValue(result, timezone) !== value) {
    throw new RequestError(400, "INVALID_CORRECTION_TIME", "That local time does not exist in the campus timezone.");
  }
  return result.toISOString();
}

function validateTimeout(
  timeInAt: string,
  timeOutAt: string,
  timezone: string,
  allowWeekend = false,
): number {
  const timeInMilliseconds = Date.parse(timeInAt);
  const timeOutMilliseconds = Date.parse(timeOutAt);
  const elapsedMilliseconds = timeOutMilliseconds - timeInMilliseconds;
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds <= 0) {
    throw new RequestError(400, "ATTENDANCE_INVALID_TIME_ORDER", "Time out must be later than time in.");
  }
  if (elapsedMilliseconds > MAX_ATTENDANCE_MILLISECONDS) {
    throw new RequestError(409, "ATTENDANCE_MAX_DURATION_EXCEEDED", "A DTR entry cannot exceed eight hours.");
  }
  const startDate = localClock(new Date(timeInMilliseconds), timezone).date;
  const startClock = localClock(new Date(timeInMilliseconds), timezone);
  const endClock = localClock(new Date(timeOutMilliseconds), timezone);
  if (endClock.date !== startDate && endClock.date !== nextLocalDate(startDate)) {
    throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "The requested time-out must be on the same or following campus-local date.");
  }
  if (!allowWeekend && (!isWeekday(startClock) || !isWeekday(endClock))) {
    throw new RequestError(409, "ATTENDANCE_WEEKEND", "Weekend attendance is disabled for this classroom membership.");
  }
  return Math.floor(elapsedMilliseconds / 60_000);
}

async function readAttendanceById(database: D1Database, id: string): Promise<AttendanceRecordDto> {
  const row = await findAttendance(database, "a.id = ?", [id]);
  if (!row) throw new Error("The attendance record could not be read after it was written.");
  return toAttendanceDto(row);
}

async function recordAttendanceAction(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  action: AttendanceAction,
  requestId: string,
  location?: AttendanceLocationCapture,
): Promise<AttendanceRecordDto> {
  const now = new Date();
  const nowIso = now.toISOString();
  const state = await readAttendanceState(environment, actor.userId, now);
  const membership = requirePermittedAction(state, action);
  const locationCheck = membership.location_required === 1
    ? await validateLocationForAttendance(environment.DB, membership, location, now)
    : null;
  const attendanceId = action === "TIME_IN" ? crypto.randomUUID() : state.incompleteAttendance?.id;
  if (!attendanceId) throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "There is no open attendance record to close.");

  if (action === "TIME_IN") {
    const staleAttendance = state.incompleteAttendance
      && state.incompleteAttendance.attendance_date < state.localClock.date
      && now.getTime() - Date.parse(state.incompleteAttendance.time_in_at) > MAX_ATTENDANCE_MILLISECONDS
      ? state.incompleteAttendance
      : null;
    const statements = staleAttendance
      ? [
        environment.DB.prepare(`
          UPDATE attendance_records SET status = 'FLAGGED', updated_at = ?
          WHERE id = ? AND intern_user_id = ? AND status = 'OPEN' AND time_out_at IS NULL
            AND attendance_date < ? AND julianday(?) > julianday(time_in_at, '+8 hours')
        `).bind(nowIso, staleAttendance.id, actor.userId, state.localClock.date, nowIso),
        environment.DB.prepare(`
          INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
          SELECT ?, ?, 'ATTENDANCE_TIMEOUT_MISSED', 'ATTENDANCE', ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM attendance_records
            WHERE id = ? AND status = 'FLAGGED' AND updated_at = ?
          )
        `).bind(
          crypto.randomUUID(),
          actor.userId,
          staleAttendance.id,
          JSON.stringify({ attendanceDate: staleAttendance.attendance_date, requestId }),
          nowIso,
          staleAttendance.id,
          nowIso,
        ),
      ]
      : [];
    statements.push(
      environment.DB.prepare(`
        INSERT INTO attendance_records (
          id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
          duration_minutes, timezone, status, source, created_at, updated_at
        )
        SELECT ?, m.id, m.intern_user_id, ?, ?, NULL, NULL, ?, 'OPEN', 'INTERN_PORTAL', ?, ?
        FROM classroom_memberships m
        INNER JOIN classrooms c ON c.id = m.classroom_id
        WHERE m.id = ? AND m.intern_user_id = ? AND m.status = 'ACTIVE' AND c.status = 'ACTIVE'
          AND (? = 1 OR m.weekend_attendance_enabled = 1)
          AND EXISTS (SELECT 1 FROM classrooms c WHERE c.id = m.classroom_id AND c.location_required = ? AND c.location_policy_version = ?)
          AND (? = 0 OR EXISTS (
            SELECT 1 FROM membership_location_pins p JOIN classroom_location_slots s ON s.id=p.slot_id
            WHERE p.id=? AND p.membership_id=m.id AND p.revoked_at IS NULL AND s.active=1
              AND s.classroom_id=c.id AND s.radius_m=?
          ))
          AND NOT EXISTS (
            SELECT 1 FROM attendance_records WHERE intern_user_id = ? AND attendance_date = ?
          )
          AND NOT EXISTS (
            SELECT 1 FROM attendance_records
            WHERE intern_user_id = ? AND status = 'OPEN' AND time_out_at IS NULL
          )
        ON CONFLICT DO NOTHING
      `).bind(
        attendanceId,
        state.localClock.date,
        nowIso,
        timezoneFor(environment),
        nowIso,
        nowIso,
        membership.id,
        actor.userId,
        isWeekday(state.localClock) ? 1 : 0,
        membership.location_required,
        membership.location_policy_version,
        locationCheck ? 1 : 0,
        locationCheck?.pinId ?? "",
        locationCheck?.radiusM ?? 1000,
        actor.userId,
        state.localClock.date,
        actor.userId,
      ),
      ...(locationCheck ? [environment.DB.prepare(`
        INSERT INTO attendance_location_checks (
          id, attendance_id, action, matched_pin_id, recorded_latitude, recorded_longitude, distance_m, accuracy_m, radius_m, policy_version, checked_at
        )
        SELECT ?, ?, 'TIME_IN', ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM attendance_records WHERE id=? AND created_at=?)
          AND EXISTS (
            SELECT 1 FROM membership_location_pins p
            JOIN classroom_location_slots s ON s.id=p.slot_id
            JOIN classroom_memberships m ON m.id=p.membership_id
            JOIN classrooms c ON c.id=m.classroom_id
            WHERE p.id=? AND p.membership_id=? AND p.revoked_at IS NULL AND s.active=1
              AND s.radius_m=? AND c.location_required=1 AND c.location_policy_version=?
          )
      `).bind(
        crypto.randomUUID(), attendanceId, locationCheck.pinId, locationCheck.recordedLatitude, locationCheck.recordedLongitude, locationCheck.distanceM,
        locationCheck.accuracyM, locationCheck.radiusM, locationCheck.policyVersion, locationCheck.checkedAt,
        attendanceId, nowIso, locationCheck.pinId, membership.id, locationCheck.radiusM, locationCheck.policyVersion,
      )] : []),
      environment.DB.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
        SELECT ?, ?, 'ATTENDANCE_TIME_IN', 'ATTENDANCE', ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM attendance_records WHERE id = ? AND created_at = ?)
      `).bind(
        crypto.randomUUID(),
        actor.userId,
        attendanceId,
        JSON.stringify({ source: "INTERN_PORTAL", attendanceDate: state.localClock.date, timezone: timezoneFor(environment), requestId }),
        nowIso,
        attendanceId,
        nowIso,
      ),
    );
    const result = await environment.DB.batch(statements);
    const insertIndex = staleAttendance ? 2 : 0;
    if (staleAttendance && result[0].meta.changes !== 1) {
      throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "The prior open record changed. Refresh and try again.");
    }
    if (result[insertIndex].meta.changes !== 1) {
      await throwIfLocationPolicyChanged(environment.DB, membership, locationCheck?.pinId);
      throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "That attendance action is not available in the current state.");
    }
    return readAttendanceById(environment.DB, attendanceId);
  }

  const open = state.incompleteAttendance;
  if (!open || open.status !== "OPEN" || open.time_out_at !== null) {
    throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "There is no open attendance record to close.");
  }
  const timeoutClock = localClock(now, open.timezone);
  if (
    timeoutClock.date !== open.attendance_date
    && timeoutClock.date !== nextLocalDate(open.attendance_date)
  ) {
    throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "The open attendance record is outside its permitted time-out window.");
  }
  const durationMinutes = validateTimeout(
    open.time_in_at,
    nowIso,
    open.timezone,
    membership.weekend_attendance_enabled === 1,
  );
  const timeoutStatements = [
    environment.DB.prepare(`
      UPDATE attendance_records
      SET time_out_at = ?, duration_minutes = ?, status = 'COMPLETE', updated_at = ?
      WHERE id = ? AND membership_id = ? AND intern_user_id = ? AND status = 'OPEN'
        AND time_out_at IS NULL AND julianday(?) > julianday(time_in_at)
        AND julianday(?) <= julianday(time_in_at, '+8 hours')
        AND EXISTS (
          SELECT 1 FROM classroom_memberships m
          INNER JOIN classrooms c ON c.id = m.classroom_id
          WHERE m.id = attendance_records.membership_id AND m.intern_user_id = ?
            AND m.status = 'ACTIVE' AND c.status = 'ACTIVE'
            AND (? = 1 OR m.weekend_attendance_enabled = 1)
            AND c.location_required = ? AND c.location_policy_version = ?
            AND (? = 0 OR EXISTS (
              SELECT 1 FROM membership_location_pins p JOIN classroom_location_slots s ON s.id=p.slot_id
              WHERE p.id=? AND p.membership_id=m.id AND p.revoked_at IS NULL AND s.active=1
                AND s.classroom_id=c.id AND s.radius_m=?
            ))
        )
    `).bind(
      nowIso,
      durationMinutes,
      nowIso,
      attendanceId,
      membership.id,
      actor.userId,
      nowIso,
      nowIso,
      actor.userId,
      isWeekday(timeoutClock) ? 1 : 0,
      membership.location_required,
      membership.location_policy_version,
      locationCheck ? 1 : 0,
      locationCheck?.pinId ?? "",
      locationCheck?.radiusM ?? 1000,
    ),
    ...(locationCheck ? [environment.DB.prepare(`
      INSERT INTO attendance_location_checks (
        id, attendance_id, action, matched_pin_id, recorded_latitude, recorded_longitude, distance_m, accuracy_m, radius_m, policy_version, checked_at
      )
      SELECT ?, ?, 'TIME_OUT', ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM attendance_records
        WHERE id=? AND status='COMPLETE' AND time_out_at=? AND updated_at=?
      )
        AND EXISTS (
          SELECT 1 FROM membership_location_pins p
          JOIN classroom_location_slots s ON s.id=p.slot_id
          JOIN classroom_memberships m ON m.id=p.membership_id
          JOIN classrooms c ON c.id=m.classroom_id
          WHERE p.id=? AND p.membership_id=? AND p.revoked_at IS NULL AND s.active=1
            AND s.radius_m=? AND c.location_required=1 AND c.location_policy_version=?
        )
    `).bind(
      crypto.randomUUID(), attendanceId, locationCheck.pinId, locationCheck.recordedLatitude, locationCheck.recordedLongitude, locationCheck.distanceM,
      locationCheck.accuracyM, locationCheck.radiusM, locationCheck.policyVersion, locationCheck.checkedAt,
      attendanceId, nowIso, nowIso, locationCheck.pinId, membership.id, locationCheck.radiusM, locationCheck.policyVersion,
    )] : []),
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'ATTENDANCE_TIME_OUT', 'ATTENDANCE', ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM attendance_records
        WHERE id = ? AND status = 'COMPLETE' AND time_out_at = ? AND updated_at = ?
      )
    `).bind(
      crypto.randomUUID(),
      actor.userId,
      attendanceId,
      JSON.stringify({ source: "INTERN_PORTAL", attendanceDate: open.attendance_date, timezone: open.timezone, durationMinutes, requestId }),
      nowIso,
      attendanceId,
      nowIso,
      nowIso,
    ),
  ];
  const result = await environment.DB.batch(timeoutStatements);
  if (result[0].meta.changes !== 1) {
    await throwIfLocationPolicyChanged(environment.DB, membership, locationCheck?.pinId);
    throw new RequestError(409, "ATTENDANCE_ACTION_NOT_ALLOWED", "That attendance action is not available in the current state.");
  }
  return readAttendanceById(environment.DB, attendanceId);
}

export async function recordInternAttendanceAction(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  action: AttendanceAction,
  requestId: string,
  location?: AttendanceLocationCapture,
): Promise<AttendanceRecordDto> {
  requireRole(actor, "INTERN");
  return recordAttendanceAction(environment, actor, action, requestId, location);
}

export async function undoInternAttendanceTimeIn(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  requestId: string,
): Promise<void> {
  requireRole(actor, "INTERN");
  const nowIso = new Date().toISOString();
  const open = await environment.DB.prepare(`
    SELECT id, created_at
    FROM attendance_records
    WHERE intern_user_id = ? AND status = 'OPEN' AND time_out_at IS NULL
      AND source = 'INTERN_PORTAL'
    LIMIT 1
  `).bind(actor.userId).first<{ id: string; created_at: string }>();
  if (!open) {
    throw new RequestError(409, "ATTENDANCE_UNDO_NOT_ALLOWED", "There is no open time-in to undo.");
  }
  const elapsedMilliseconds = Date.parse(nowIso) - Date.parse(open.created_at);
  if (!Number.isFinite(elapsedMilliseconds) || elapsedMilliseconds < 0 || elapsedMilliseconds > 30_000) {
    throw new RequestError(409, "ATTENDANCE_UNDO_EXPIRED", "A time-in can only be undone within 30 seconds.");
  }

  const auditResult = await environment.DB.batch([
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'ATTENDANCE_TIME_IN_UNDONE', 'ATTENDANCE', id, ?, ?
      FROM attendance_records
      WHERE id = ? AND intern_user_id = ? AND source = 'INTERN_PORTAL'
        AND status = 'OPEN' AND time_out_at IS NULL AND duration_minutes IS NULL
        AND created_at = time_in_at
        AND julianday(?) >= julianday(created_at)
        AND julianday(?) <= julianday(created_at, '+30 seconds')
        AND NOT EXISTS (
          SELECT 1 FROM dtr_correction_requests
          WHERE attendance_id = attendance_records.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM daily_accomplishment_reports
          WHERE attendance_id = attendance_records.id
        )
    `).bind(
      crypto.randomUUID(),
      actor.userId,
      JSON.stringify({ requestId, undoneAt: nowIso }),
      nowIso,
      open.id,
      actor.userId,
      nowIso,
      nowIso,
    ),
    environment.DB.prepare(`
      DELETE FROM attendance_records
      WHERE id = ? AND intern_user_id = ? AND source = 'INTERN_PORTAL'
        AND status = 'OPEN' AND time_out_at IS NULL AND duration_minutes IS NULL
        AND created_at = time_in_at
        AND julianday(?) >= julianday(created_at)
        AND julianday(?) <= julianday(created_at, '+30 seconds')
        AND NOT EXISTS (
          SELECT 1 FROM dtr_correction_requests
          WHERE attendance_id = attendance_records.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM daily_accomplishment_reports
          WHERE attendance_id = attendance_records.id
        )
    `).bind(open.id, actor.userId, nowIso, nowIso),
  ]);
  if (auditResult[0].meta.changes !== 1 || auditResult[1].meta.changes !== 1) {
    throw new RequestError(409, "ATTENDANCE_UNDO_NOT_ALLOWED", "That time-in can no longer be undone.");
  }
}

export async function requestInternAttendanceCorrection(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  attendanceId: string,
  requestedTimeOutLocal: string,
  reason: string,
  requestId: string,
): Promise<AttendanceRecordDto> {
  requireRole(actor, "INTERN");
  const normalizedReason = reason.trim();
  if (normalizedReason.length < 5 || normalizedReason.length > 1_000) {
    throw new RequestError(400, "INVALID_CORRECTION_REASON", "Enter a reason between 5 and 1,000 characters.");
  }
  const now = new Date();
  const nowIso = now.toISOString();
  const row = await findAttendance(environment.DB, "a.id = ? AND a.intern_user_id = ?", [attendanceId, actor.userId]);
  if (!row || !["FLAGGED", "COMPLETE"].includes(row.status)) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
  const activeClassroom = await environment.DB.prepare(`SELECT 1 AS allowed FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id=m.classroom_id
    WHERE m.id=? AND m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' AND c.archived_at IS NULL`)
    .bind(row.membership_id, actor.userId).first<{ allowed: number }>();
  if (!activeClassroom) throw new RequestError(409, "CLASSROOM_ARCHIVED", "Archived classroom attendance is read-only.");
  if (row.correction_status === "PENDING") {
    throw new RequestError(409, "ATTENDANCE_REVIEW_PENDING", "This attendance record already has a pending correction.");
  }
  const requestedTimeInAt = row.time_in_at;
  const requestedTimeOutAt = localDateTimeToIso(requestedTimeOutLocal, row.timezone);
  if (localClock(new Date(requestedTimeInAt), row.timezone).date !== row.attendance_date) {
    throw new RequestError(409, "ATTENDANCE_DATE_CHANGE_NOT_ALLOWED", "A correction must keep the original attendance date.");
  }
  if (Date.parse(requestedTimeInAt) > now.getTime() || Date.parse(requestedTimeOutAt) > now.getTime()) {
    throw new RequestError(400, "INVALID_CORRECTION_TIME", "Corrected attendance times cannot be in the future.");
  }
  validateTimeout(requestedTimeInAt, requestedTimeOutAt, row.timezone, true);

  const correctionId = crypto.randomUUID();
  const result = await environment.DB.batch([
    environment.DB.prepare(`
      UPDATE attendance_records
      SET updated_at = ?
      WHERE id = ? AND intern_user_id = ? AND status IN ('FLAGGED', 'COMPLETE')
        AND EXISTS (SELECT 1 FROM classroom_memberships m INNER JOIN classrooms c ON c.id=m.classroom_id
          WHERE m.id=attendance_records.membership_id AND m.status='ACTIVE' AND c.status='ACTIVE' AND c.archived_at IS NULL)
        AND NOT EXISTS (
          SELECT 1 FROM dtr_correction_requests
          WHERE attendance_id = attendance_records.id AND status = 'PENDING'
        )
    `).bind(nowIso, attendanceId, actor.userId),
    environment.DB.prepare(`
      INSERT INTO dtr_correction_requests (
        id, attendance_id, requested_time_in, requested_time_out, reason, status,
        instructor_feedback, reviewed_by, reviewed_at, original_time_in_snapshot,
        original_time_out_snapshot, created_at
      ) SELECT ?, a.id, ?, ?, ?, 'PENDING', NULL, NULL, NULL,
        a.time_in_at, a.time_out_at, ?
      FROM attendance_records a
      WHERE a.id = ? AND a.intern_user_id = ? AND a.status IN ('FLAGGED', 'COMPLETE')
        AND EXISTS (SELECT 1 FROM classroom_memberships m INNER JOIN classrooms c ON c.id=m.classroom_id
          WHERE m.id=a.membership_id AND m.status='ACTIVE' AND c.status='ACTIVE' AND c.archived_at IS NULL)
        AND NOT EXISTS (
          SELECT 1 FROM dtr_correction_requests r
          WHERE r.attendance_id = a.id AND r.status = 'PENDING'
        )
      ON CONFLICT DO NOTHING
    `).bind(
      correctionId,
      requestedTimeInAt,
      requestedTimeOutAt,
      normalizedReason,
      nowIso,
      attendanceId,
      actor.userId,
    ),
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'ATTENDANCE_CORRECTION_REQUESTED', 'ATTENDANCE_CORRECTION', ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM dtr_correction_requests WHERE id = ? AND status = 'PENDING'
      )
    `).bind(
      crypto.randomUUID(),
      actor.userId,
      correctionId,
      JSON.stringify({ attendanceId, requestedTimeOutAt, requestId }),
      nowIso,
      correctionId,
    ),
  ]);
  if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1) {
    throw new RequestError(409, "ATTENDANCE_REVIEW_PENDING", "This attendance record changed or already has a pending correction.");
  }
  return readAttendanceById(environment.DB, attendanceId);
}

export async function reviewInstructorAttendanceCorrection(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  classroomId: string,
  attendanceId: string,
  decision: "APPROVE" | "REJECT",
  feedback: string,
  requestId: string,
): Promise<AttendanceRecordDto> {
  await requireInstructorClassroomAccess(environment.DB, actor, classroomId, "REVIEW");
  const review = await environment.DB.prepare(`
    SELECT a.id, a.intern_user_id, a.attendance_date, a.timezone,
      r.id AS correction_id, r.original_time_in_snapshot, r.original_time_out_snapshot,
      r.requested_time_out
    FROM attendance_records a
    INNER JOIN classroom_memberships m ON m.id = a.membership_id
    INNER JOIN classrooms c ON c.id = m.classroom_id
    INNER JOIN dtr_correction_requests r ON r.attendance_id = a.id
    WHERE a.id = ? AND c.id = ? AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
        AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
    ))
      AND r.status = 'PENDING'
    ORDER BY r.created_at DESC, r.rowid DESC
    LIMIT 1
  `).bind(attendanceId, classroomId, actor.userId, actor.userId).first<{
    id: string;
    intern_user_id: string;
    attendance_date: string;
    timezone: string;
    correction_id: string;
    original_time_in_snapshot: string;
    original_time_out_snapshot: string | null;
    requested_time_out: string;
  }>();
  if (!review) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const nowIso = new Date().toISOString();
  const normalizedFeedback = feedback.trim();
  if (normalizedFeedback.length > 1_000) {
    throw new RequestError(400, "INVALID_FEEDBACK", "Instructor feedback cannot exceed 1,000 characters.");
  }
  if (decision === "REJECT") {
    const result = await environment.DB.batch([
      environment.DB.prepare(`
        UPDATE dtr_correction_requests SET status = 'REJECTED', instructor_feedback = ?,
          reviewed_by = ?, reviewed_at = ?
        WHERE id = ? AND attendance_id = ? AND status = 'PENDING'
          AND EXISTS (
            SELECT 1 FROM attendance_records a
            INNER JOIN classroom_memberships m ON m.id = a.membership_id
            INNER JOIN classrooms c ON c.id = m.classroom_id
            WHERE a.id = ? AND a.intern_user_id = ? AND c.status='ACTIVE' AND c.archived_at IS NULL
              AND a.time_in_at = ? AND a.time_out_at IS ?
              AND (c.instructor_user_id = ? OR EXISTS (
                SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
                  AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
              ))
          )
      `).bind(
        normalizedFeedback || null,
        actor.userId,
        nowIso,
        review.correction_id,
        attendanceId,
        attendanceId,
        review.intern_user_id,
        review.original_time_in_snapshot,
        review.original_time_out_snapshot,
        actor.userId,
        actor.userId,
      ),
      environment.DB.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
        SELECT ?, ?, 'ATTENDANCE_CORRECTION_REJECTED', 'ATTENDANCE_CORRECTION', ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM dtr_correction_requests WHERE id = ? AND status = 'REJECTED' AND reviewed_at = ?
        )
      `).bind(
        crypto.randomUUID(),
        actor.userId,
        review.correction_id,
        JSON.stringify({ attendanceId, requestId }),
        nowIso,
        review.correction_id,
        nowIso,
      ),
    ]);
    if (result[0].meta.changes !== 1) {
      throw new RequestError(409, "ATTENDANCE_REVIEW_NOT_PENDING", "This correction is no longer pending.");
    }
    return readAttendanceById(environment.DB, attendanceId);
  }
  const approvedTimeInAt = review.original_time_in_snapshot;
  const approvedTimeOutAt = review.requested_time_out;
  if (localClock(new Date(approvedTimeInAt), review.timezone).date !== review.attendance_date) {
    throw new RequestError(409, "ATTENDANCE_DATE_CHANGE_NOT_ALLOWED", "A correction must keep the original attendance date.");
  }
  if (Date.parse(approvedTimeInAt) > Date.parse(nowIso) || Date.parse(approvedTimeOutAt) > Date.parse(nowIso)) {
    throw new RequestError(400, "INVALID_CORRECTION_TIME", "Corrected attendance times cannot be in the future.");
  }
  const durationMinutes = validateTimeout(approvedTimeInAt, approvedTimeOutAt, review.timezone, true);
  const result = await environment.DB.batch([
    environment.DB.prepare(`
      UPDATE attendance_records
      SET time_out_at = ?, duration_minutes = ?, status = 'COMPLETE', updated_at = ?
      WHERE id = ? AND intern_user_id = ? AND status IN ('OPEN', 'FLAGGED', 'COMPLETE')
        AND time_in_at = ? AND time_out_at IS ?
        AND EXISTS (
          SELECT 1 FROM dtr_correction_requests
          WHERE id = ? AND attendance_id = ? AND status = 'PENDING'
        )
        AND EXISTS (
          SELECT 1 FROM classroom_memberships m INNER JOIN classrooms c ON c.id = m.classroom_id
          WHERE m.id = attendance_records.membership_id AND c.status='ACTIVE' AND c.archived_at IS NULL
            AND (c.instructor_user_id = ? OR EXISTS (
            SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id
              AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
          ))
        )
    `).bind(
      approvedTimeOutAt,
      durationMinutes,
      nowIso,
      attendanceId,
      review.intern_user_id,
      review.original_time_in_snapshot,
      review.original_time_out_snapshot,
      review.correction_id,
      attendanceId,
      actor.userId,
      actor.userId,
    ),
    environment.DB.prepare(`
      UPDATE dtr_correction_requests SET status = 'APPROVED', instructor_feedback = ?,
        reviewed_by = ?, reviewed_at = ?
      WHERE id = ? AND attendance_id = ? AND status = 'PENDING'
        AND EXISTS (
          SELECT 1 FROM attendance_records
      WHERE id = ? AND status = 'COMPLETE' AND time_in_at = ? AND time_out_at = ?
          AND duration_minutes = ? AND updated_at = ?
        )
    `).bind(
      normalizedFeedback || null,
      actor.userId,
      nowIso,
      review.correction_id,
      attendanceId,
      attendanceId,
      approvedTimeInAt,
      approvedTimeOutAt,
      durationMinutes,
      nowIso,
    ),
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'ATTENDANCE_CORRECTION_APPROVED', 'ATTENDANCE_CORRECTION', ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM dtr_correction_requests WHERE id = ? AND status = 'APPROVED' AND reviewed_at = ?
      )
    `).bind(
      crypto.randomUUID(),
      actor.userId,
      review.correction_id,
      JSON.stringify({ attendanceId, approvedTimeOutAt, durationMinutes, requestId }),
      nowIso,
      review.correction_id,
      nowIso,
    ),
  ]);
  if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1) {
    throw new RequestError(409, "ATTENDANCE_REVIEW_NOT_PENDING", "This correction is no longer pending.");
  }
  return readAttendanceById(environment.DB, attendanceId);
}

export async function listInternAttendance(
  environment: AttendanceEnvironment,
  actor: AuthenticatedActor,
  filters: { page: number; pageSize: number; dateFrom?: string; dateTo?: string; month?: string; status?: AttendanceStatus; classroomId?: string },
): Promise<{ attendance: InternAttendanceDto; pagination: PaginationMeta }> {
  requireRole(actor, "INTERN");
  if (filters.classroomId) {
    const snapshot = await getInternArchiveSnapshot(environment.DB, actor.userId, filters.classroomId);
    if (snapshot) {
      const detail = JSON.parse(snapshot.detail_json) as { id: string; name: string };
      const saved = JSON.parse(snapshot.attendance_json) as Array<{
        id: string; attendanceDate: string; timeInAt: string; timeOutAt: string | null;
        renderedMinutes: number | null; timezone: string; status: AttendanceStatus;
        correctionStatus: AttendanceCorrectionStatus;
      }>;
      const selectedMonth = filters.month ?? new Date().toISOString().slice(0, 7);
      const records = saved.filter((row) =>
        (filters.dateFrom || filters.dateTo || row.attendanceDate.slice(0, 7) === selectedMonth)
        && (!filters.dateFrom || row.attendanceDate >= filters.dateFrom)
        && (!filters.dateTo || row.attendanceDate <= filters.dateTo)
        && (!filters.status || row.status === filters.status),
      ).sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate) || b.timeInAt.localeCompare(a.timeInAt));
      const pageRecords = records.slice((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize).map((row) => ({
        ...row,
        renderedHours: row.renderedMinutes === null ? null : (row.renderedMinutes / 60).toFixed(2),
        renderedDuration: row.renderedMinutes === null ? null : renderedDurationLabel(row.renderedMinutes),
        correctionRequest: null,
        classroom: { id: detail.id, name: detail.name },
      }));
      const emptyDuration = renderedDurationLabel(0);
      const attendance: InternAttendanceDto = {
        internFirstName: actor.identity.firstName, serverTime: new Date().toISOString(), timezone: timezoneFor(environment),
        localDate: new Date().toISOString().slice(0, 10), isWeekday: true,
        permittedAction: "NONE", actionBlockedReason: null, activeMembership: null,
        currentAttendance: null, lastRecord: null,
        todayRenderedMinutes: 0, todayRenderedHours: "0", todayRenderedDuration: emptyDuration,
        currentMonthRenderedDuration: emptyDuration, currentWeekCompletedDates: [],
        selectedMonth, selectedMonthRenderedMinutes: 0, selectedMonthRenderedHours: "0",
        activeSessionDuration: null, renderedMinutes: snapshot.rendered_minutes,
        renderedHours: (snapshot.rendered_minutes / 60).toFixed(2), records: pageRecords,
      };
      return { attendance, pagination: { page: filters.page, pageSize: filters.pageSize, total: records.length,
        totalPages: Math.ceil(records.length / filters.pageSize) } };
    }
  }
  const now = new Date();
  const state = await readAttendanceState(environment, actor.userId, now);
  const selectedMonth = filters.month ?? state.localClock.date.slice(0, 7);
  const currentMonth = state.localClock.date.slice(0, 7);
  const weekStart = mondayOfWeek(state.localClock.date);
  const weekEnd = addLocalDays(weekStart, 6);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth)) {
    throw new RequestError(400, "INVALID_MONTH_FILTER", "Choose a valid attendance month.");
  }
  const scopedMembership = filters.classroomId
    ? await environment.DB.prepare(`SELECT m.id FROM classroom_memberships m WHERE m.intern_user_id=? AND m.classroom_id=? LIMIT 1`)
      .bind(actor.userId, filters.classroomId).first<{ id: string }>()
    : state.membership;
  if (filters.classroomId && !scopedMembership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const where: string[] = ["a.intern_user_id = ?", "a.membership_id = ?"];
  const values: (string | number)[] = [actor.userId, scopedMembership?.id ?? ""];
  if (!filters.dateFrom && !filters.dateTo) {
    where.push("substr(a.attendance_date, 1, 7) = ?");
    values.push(selectedMonth);
  }
  if (filters.dateFrom) {
    where.push("a.attendance_date >= ?");
    values.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    where.push("a.attendance_date <= ?");
    values.push(filters.dateTo);
  }
  if (filters.status) {
    where.push("a.status = ?");
    values.push(filters.status);
  }
  const whereSql = where.join(" AND ");
  const [countRow, recordsResult, summaryRow, weekRows, lastRecordRow] = await Promise.all([
    environment.DB.prepare(`
      SELECT COUNT(*) AS total FROM attendance_records a WHERE ${whereSql}
    `).bind(...values).first<{ total: number }>(),
    environment.DB.prepare(`
      SELECT a.id, a.membership_id, a.intern_user_id, a.attendance_date, a.time_in_at,
        a.time_out_at, a.duration_minutes, a.timezone, a.status,
        c.id AS classroom_id, c.name AS classroom_name,
        r.status AS correction_status, r.id AS correction_id,
        r.requested_time_in AS correction_requested_time_in,
        r.requested_time_out AS correction_requested_time_out, r.reason AS correction_reason,
        r.created_at AS correction_created_at
      FROM attendance_records a
      INNER JOIN classroom_memberships m ON m.id = a.membership_id AND m.intern_user_id = a.intern_user_id
      INNER JOIN classrooms c ON c.id = m.classroom_id
      LEFT JOIN dtr_correction_requests r ON r.id = (
        SELECT r2.id FROM dtr_correction_requests r2
        WHERE r2.attendance_id = a.id ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1
      )
      WHERE ${whereSql}
      ORDER BY a.attendance_date DESC, a.time_in_at DESC, a.id DESC
      LIMIT ? OFFSET ?
    `).bind(...values, filters.pageSize, (filters.page - 1) * filters.pageSize).all<AttendanceRow>(),
    environment.DB.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN attendance_date = ? THEN duration_minutes ELSE 0 END), 0) AS today_rendered_minutes,
        COALESCE(SUM(CASE WHEN substr(attendance_date, 1, 7) = ? THEN duration_minutes ELSE 0 END), 0) AS current_month_rendered_minutes,
        COALESCE(SUM(CASE WHEN substr(attendance_date, 1, 7) = ? THEN duration_minutes ELSE 0 END), 0) AS month_rendered_minutes,
        COALESCE(SUM(duration_minutes), 0) AS rendered_minutes
      FROM attendance_records
      WHERE intern_user_id = ? AND membership_id = ? AND status = 'COMPLETE'
        AND time_out_at IS NOT NULL AND duration_minutes IS NOT NULL
    `).bind(state.localClock.date, currentMonth, selectedMonth, actor.userId, scopedMembership?.id ?? "").first<{
      today_rendered_minutes: number;
      current_month_rendered_minutes: number;
      month_rendered_minutes: number;
      rendered_minutes: number;
    }>(),
    environment.DB.prepare(`
      SELECT attendance_date
      FROM attendance_records
      WHERE intern_user_id = ? AND membership_id = ? AND attendance_date >= ? AND attendance_date <= ?
        AND status = 'COMPLETE' AND time_out_at IS NOT NULL AND duration_minutes IS NOT NULL
      ORDER BY attendance_date
    `).bind(actor.userId, scopedMembership?.id ?? "", weekStart, weekEnd).all<{ attendance_date: string }>(),
    environment.DB.prepare(`
      SELECT attendance_date, time_out_at, timezone
      FROM attendance_records
      WHERE intern_user_id = ? AND membership_id = ? AND attendance_date < ?
        AND status = 'COMPLETE' AND time_out_at IS NOT NULL AND duration_minutes IS NOT NULL
      ORDER BY attendance_date DESC, time_in_at DESC
      LIMIT 1
    `).bind(actor.userId, scopedMembership?.id ?? "", state.localClock.date).first<{
      attendance_date: string;
      time_out_at: string;
      timezone: string;
    }>(),
  ]);
  const total = Number(countRow?.total ?? 0);
  const todayMinutes = Number(summaryRow?.today_rendered_minutes ?? 0);
  const currentMonthMinutes = Number(summaryRow?.current_month_rendered_minutes ?? 0);
  const monthMinutes = Number(summaryRow?.month_rendered_minutes ?? 0);
  const totalMinutes = scopedMembership ? (await getMembershipProgress(environment.DB, scopedMembership.id)).renderedMinutes : 0;
  const activeSessionMinutes = state.currentAttendance?.status === "OPEN" && state.currentAttendance.time_out_at === null
    ? Math.max(0, Math.floor((now.getTime() - Date.parse(state.currentAttendance.time_in_at)) / 60_000))
    : null;
  return {
    attendance: {
      internFirstName: actor.identity.firstName,
      serverTime: now.toISOString(),
      timezone: timezoneFor(environment),
      localDate: state.localClock.date,
      isWeekday: state.isWeekday,
      permittedAction: state.permittedAction,
      actionBlockedReason: state.actionBlockedReason,
      activeMembership: state.membership
        ? {
          id: state.membership.id,
          classroomId: state.membership.classroom_id,
          classroomName: state.membership.classroom_name,
          weekendAttendanceEnabled: state.membership.weekend_attendance_enabled === 1,
          locationRequired: state.membership.location_required === 1,
          registeredSlotCount: state.membership.registered_slot_count,
          activePinCount: state.membership.active_pin_count,
        }
        : null,
      currentAttendance: state.currentAttendance && state.currentAttendance.membership_id === scopedMembership?.id
        ? toAttendanceDto(state.currentAttendance) : null,
      lastRecord: lastRecordRow
        ? {
          attendanceDate: lastRecordRow.attendance_date,
          timeOutAt: lastRecordRow.time_out_at,
          timezone: lastRecordRow.timezone,
        }
        : null,
      todayRenderedMinutes: todayMinutes,
      todayRenderedHours: renderedHoursLabel(todayMinutes),
      todayRenderedDuration: renderedDurationLabel(todayMinutes),
      currentMonthRenderedDuration: renderedDurationLabel(currentMonthMinutes),
      currentWeekCompletedDates: weekRows.results.map((row) => row.attendance_date),
      selectedMonth,
      selectedMonthRenderedMinutes: monthMinutes,
      selectedMonthRenderedHours: renderedHoursLabel(monthMinutes),
      activeSessionDuration: activeSessionMinutes === null ? null : elapsedDurationLabel(activeSessionMinutes),
      renderedMinutes: totalMinutes,
      renderedHours: (totalMinutes / 60).toFixed(2),
      records: recordsResult.results.map(toAttendanceDto),
    },
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.ceil(total / filters.pageSize),
    },
  };
}

export async function listInstructorAttendance(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  filters: {
    page: number;
    pageSize: number;
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    status?: AttendanceStatus;
    correctionsOnly?: boolean;
  },
  timezone: string,
): Promise<{
  records: InstructorAttendanceRecordDto[];
  pagination: PaginationMeta;
  summary: InstructorAttendanceSummaryDto;
  selectedDate: string | null;
}> {
  await requireInstructorClassroomAccess(database, actor, classroomId);

  await flagOverdueAttendance(database);

  const where: string[] = ["a.membership_id IN (SELECT m.id FROM classroom_memberships m WHERE m.classroom_id = ?)"];
  const values: (string | number)[] = [classroomId];
  const today = localClock(new Date(), timezone).date;
  const defaultDate = !filters.correctionsOnly && !filters.date && !filters.dateFrom && !filters.dateTo ? today : null;
  const selectedDate = filters.date ?? defaultDate;
  if (filters.date) {
    where.push("a.attendance_date = ?");
    values.push(filters.date);
  } else if (defaultDate) {
    where.push("a.attendance_date = ?");
    values.push(defaultDate);
  } else {
    if (filters.dateFrom) {
      where.push("a.attendance_date >= ?");
      values.push(filters.dateFrom);
    }
    if (filters.dateTo) {
      where.push("a.attendance_date <= ?");
      values.push(filters.dateTo);
    }
  }
  if (filters.status) {
    where.push("a.status = ?");
    values.push(filters.status);
  }
  if (filters.correctionsOnly) {
    where.push("r.id IS NOT NULL");
  }
  if (filters.search) {
    where.push("(instr(lower(u.first_name || ' ' || u.last_name), lower(?)) > 0 OR instr(lower(p.intern_code), lower(?)) > 0)");
    values.push(filters.search, filters.search);
  }
  const whereSql = where.join(" AND ");
  const from = `
    FROM attendance_records a
    INNER JOIN classroom_memberships m ON m.id = a.membership_id
    INNER JOIN classrooms c ON c.id = m.classroom_id
    INNER JOIN users u ON u.id = a.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    LEFT JOIN dtr_correction_requests r ON r.id = (
      SELECT r2.id FROM dtr_correction_requests r2
      WHERE r2.attendance_id = a.id ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1
    )
    WHERE c.id = ? AND (c.instructor_user_id = ? OR EXISTS (
      SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'
    )) AND ${whereSql}
  `;
  const boundValues = [classroomId, actor.userId, actor.userId, ...values];
  const [countRow, recordsResult, summaryRow] = await Promise.all([
    database.prepare(`SELECT COUNT(*) AS total ${from}`)
      .bind(...boundValues)
      .first<{ total: number }>(),
    database.prepare(`
      SELECT a.id, a.membership_id, a.intern_user_id, a.attendance_date, a.time_in_at,
        a.time_out_at, a.duration_minutes, a.timezone, a.status,
        c.id AS classroom_id, c.name AS classroom_name,
        u.first_name AS intern_first_name, u.last_name AS intern_last_name, p.intern_code,
        p.profile_file_id AS intern_profile_image_id,
        r.status AS correction_status, r.id AS correction_id,
        r.requested_time_in AS correction_requested_time_in,
        r.requested_time_out AS correction_requested_time_out, r.reason AS correction_reason,
        r.created_at AS correction_created_at
      ${from}
      ORDER BY ${filters.correctionsOnly ? "CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END, " : ""}
        a.attendance_date DESC, a.time_in_at DESC, a.id DESC
      LIMIT ? OFFSET ?
    `).bind(...boundValues, filters.pageSize, (filters.page - 1) * filters.pageSize)
      .all<InstructorAttendanceRow>(),
    database.prepare(`
      SELECT COUNT(DISTINCT m.id) AS total_interns,
        COUNT(a.id) AS today_time_in,
        SUM(CASE WHEN a.time_out_at IS NOT NULL THEN 1 ELSE 0 END) AS today_time_out,
        SUM(CASE WHEN a.id IS NOT NULL AND a.time_out_at IS NULL THEN 1 ELSE 0 END) AS on_duty_now
      FROM classroom_memberships m
      LEFT JOIN attendance_records a
        ON a.membership_id = m.id AND a.attendance_date = ?
      WHERE m.classroom_id = ? AND m.status = 'ACTIVE'
    `).bind(today, classroomId)
      .first<{
        total_interns: number;
        today_time_in: number;
        today_time_out: number | null;
        on_duty_now: number | null;
      }>(),
  ]);
  const total = Number(countRow?.total ?? 0);
  return {
    records: recordsResult.results.map(toInstructorDto),
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.ceil(total / filters.pageSize),
    },
    summary: {
      totalInterns: Number(summaryRow?.total_interns ?? 0),
      todayTimeIn: Number(summaryRow?.today_time_in ?? 0),
      todayTimeOut: Number(summaryRow?.today_time_out ?? 0),
      onDutyNow: Number(summaryRow?.on_duty_now ?? 0),
    },
    selectedDate,
  };
}
