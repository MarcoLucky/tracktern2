import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey().notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  normalizedEmail: text("normalized_email").notNull(),
  passwordHash: text("password_hash"),
  role: text("role").notNull(),
  emailVerifiedAt: text("email_verified_at"),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("users_normalized_email_unique").on(table.normalizedEmail),
  index("users_role_status_idx").on(table.role, table.status),
  check("users_normalized_email_check", sql`${table.normalizedEmail} = lower(trim(${table.email})) AND length(${table.normalizedEmail}) > 0`),
  check("users_role_check", sql`${table.role} IN ('INTERN', 'INSTRUCTOR')`),
  check("users_status_check", sql`${table.status} IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DISABLED')`),
]);

export const fileAssets = sqliteTable("file_assets", {
  id: text("id").primaryKey().notNull(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id),
  storageKey: text("storage_key").notNull(),
  parentId: text("parent_id"),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  checksum: text("checksum").notNull(),
  category: text("category").notNull(),
  scanStatus: text("scan_status").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  uniqueIndex("file_assets_storage_key_unique").on(table.storageKey),
  index("file_assets_owner_category_idx").on(table.ownerUserId, table.category),
  check("file_assets_size_check", sql`${table.sizeBytes} >= 0`),
]);

export const fileUploadIntents = sqliteTable("file_upload_intents", {
  id: text("id").primaryKey().notNull(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id),
  purpose: text("purpose").notNull(),
  parentId: text("parent_id"),
  objectKey: text("object_key").notNull(),
  originalName: text("original_name").notNull(),
  expectedMimeType: text("expected_mime_type").notNull(),
  expectedSizeBytes: integer("expected_size_bytes").notNull(),
  status: text("status").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("file_upload_intents_object_key_unique").on(table.objectKey),
  index("file_upload_intents_owner_status_expiry_idx").on(table.ownerUserId, table.status, table.expiresAt),
  index("file_upload_intents_parent_purpose_status_idx").on(table.parentId, table.purpose, table.status),
  check("file_upload_intents_size_check", sql`${table.expectedSizeBytes} > 0`),
  check("file_upload_intents_status_check", sql`${table.status} IN ('OPEN', 'UPLOADING', 'UPLOADED', 'COMPLETED', 'EXPIRED')`),
  check("file_upload_intents_purpose_check", sql`${table.purpose} IN ('PROFILE_IMAGE', 'CLASSROOM_IMAGE', 'REQUIREMENT_TEMPLATE', 'REQUIREMENT_SUBMISSION', 'DAILY_REPORT_ATTACHMENT', 'ANNOUNCEMENT_ATTACHMENT')`),
]);

export const fileDeletionJobs = sqliteTable("file_deletion_jobs", {
  id: text("id").primaryKey().notNull(),
  fileId: text("file_id").notNull(),
  objectKey: text("object_key").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastFailureCode: text("last_failure_code"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("file_deletion_jobs_file_unique").on(table.fileId),
  index("file_deletion_jobs_updated_idx").on(table.updatedAt),
  check("file_deletion_jobs_attempts_check", sql`${table.attempts} >= 0`),
]);

export const internProfiles = sqliteTable("intern_profiles", {
  userId: text("user_id").primaryKey().notNull().references(() => users.id),
  internCode: text("intern_code").notNull(),
  contactNumber: text("contact_number"),
  companyName: text("company_name"),
  companyLocation: text("company_location"),
  course: text("course"),
  profileFileId: text("profile_file_id").references(() => fileAssets.id),
  dtrPinHash: text("dtr_pin_hash"),
}, (table) => [
  uniqueIndex("intern_profiles_intern_code_unique").on(table.internCode),
  check("intern_profiles_intern_code_check", sql`${table.internCode} GLOB '[0-9][0-9][0-9][0-9][0-9]' AND ${table.internCode} <> '00000'`),
]);

export const instructorProfiles = sqliteTable("instructor_profiles", {
  userId: text("user_id").primaryKey().notNull().references(() => users.id),
  contactNumber: text("contact_number"),
  profileFileId: text("profile_file_id").references(() => fileAssets.id),
});

export const oauthAccounts = sqliteTable("oauth_accounts", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").notNull().references(() => users.id),
  provider: text("provider").notNull(),
  providerAccountId: text("provider_account_id").notNull(),
  providerEmail: text("provider_email"),
  linkedAt: text("linked_at").notNull(),
}, (table) => [
  uniqueIndex("oauth_accounts_provider_account_unique").on(table.provider, table.providerAccountId),
  index("oauth_accounts_user_idx").on(table.userId),
]);

export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").notNull().references(() => users.id),
  jtiHash: text("jti_hash").notNull(),
  issuedAt: text("issued_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
  userAgentHash: text("user_agent_hash"),
}, (table) => [
  uniqueIndex("auth_sessions_jti_hash_unique").on(table.jtiHash),
  index("auth_sessions_user_expiry_idx").on(table.userId, table.expiresAt),
  index("auth_sessions_revoked_idx").on(table.revokedAt),
]);

export const emailChallenges = sqliteTable("email_challenges", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").references(() => users.id),
  email: text("email").notNull(),
  purpose: text("purpose").notNull(),
  codeHmac: text("code_hmac").notNull(),
  expiresAt: text("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull(),
  consumedAt: text("consumed_at"),
  consumedBy: text("consumed_by"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("email_challenges_email_purpose_expiry_idx").on(table.email, table.purpose, table.expiresAt),
  check("email_challenges_attempts_check", sql`${table.attempts} >= 0 AND ${table.maxAttempts} > 0 AND ${table.attempts} <= ${table.maxAttempts}`),
]);

export const classrooms = sqliteTable("classrooms", {
  id: text("id").primaryKey().notNull(),
  instructorUserId: text("instructor_user_id").notNull().references(() => instructorProfiles.userId),
  name: text("name").notNull(),
  imageFileId: text("image_file_id").references(() => fileAssets.id),
  course: text("course"),
  targetMinutes: integer("target_minutes").notNull(),
  semester: text("semester").notNull(),
  academicYear: text("academic_year").notNull(),
  visibility: text("visibility").notNull().default("PRIVATE"),
  inviteCode: text("invite_code").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  archivedAt: text("archived_at"),
  locationRequired: integer("location_required", { mode: "boolean" }).notNull().default(false),
  locationPolicyVersion: integer("location_policy_version").notNull().default(1),
  dailyReportUnsubmitHours: integer("daily_report_unsubmit_hours").notNull().default(24),
}, (table) => [
  uniqueIndex("classrooms_invite_code_unique").on(table.inviteCode),
  index("classrooms_instructor_status_idx").on(table.instructorUserId, table.status),
  check("classrooms_target_minutes_check", sql`typeof(${table.targetMinutes}) = 'integer' AND ${table.targetMinutes} > 0`),
  check("classrooms_visibility_check", sql`${table.visibility} IN ('PUBLIC', 'PRIVATE')`),
  check("classrooms_status_check", sql`${table.status} IN ('ACTIVE', 'ARCHIVED')`),
  check("classrooms_location_required_check", sql`${table.locationRequired} IN (0, 1)`),
  check("classrooms_location_policy_version_check", sql`typeof(${table.locationPolicyVersion}) = 'integer' AND ${table.locationPolicyVersion} > 0`),
  check("classrooms_daily_report_unsubmit_hours_check", sql`typeof(${table.dailyReportUnsubmitHours}) = 'integer' AND ${table.dailyReportUnsubmitHours} BETWEEN 0 AND 720`),
]);

export const classroomInstructors = sqliteTable("classroom_instructors", {
  id: text("id").primaryKey().notNull(),
  classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  instructorUserId: text("instructor_user_id").notNull().references(() => users.id),
  permission: text("permission").notNull(),
  status: text("status").notNull().default("PENDING"),
  addedByUserId: text("added_by_user_id").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("classroom_instructors_class_user_unique").on(table.classroomId, table.instructorUserId),
  index("classroom_instructors_user_class_idx").on(table.instructorUserId, table.classroomId),
  check("classroom_instructors_permission_check", sql`${table.permission} IN ('VIEW_ONLY', 'EDIT')`),
  check("classroom_instructors_status_check", sql`${table.status} IN ('PENDING', 'ACCEPTED')`),
]);

export const classroomMemberships = sqliteTable("classroom_memberships", {
  id: text("id").primaryKey().notNull(),
  classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  internUserId: text("intern_user_id").notNull().references(() => internProfiles.userId),
  status: text("status").notNull(),
  joinedAt: text("joined_at").notNull(),
  endedAt: text("ended_at"),
  weekendAttendanceEnabled: integer("weekend_attendance_enabled", { mode: "boolean" }).notNull().default(false),
}, (table) => [
  uniqueIndex("classroom_memberships_class_intern_unique").on(table.classroomId, table.internUserId),
  uniqueIndex("classroom_memberships_id_intern_unique").on(table.id, table.internUserId),
  uniqueIndex("classroom_memberships_one_active_unique").on(table.internUserId).where(sql`${table.status} = 'ACTIVE'`),
  index("classroom_memberships_intern_status_idx").on(table.internUserId, table.status),
  check("classroom_memberships_status_check", sql`${table.status} IN ('ACTIVE', 'COMPLETED', 'LEFT')`),
  check("classroom_memberships_weekend_attendance_check", sql`${table.weekendAttendanceEnabled} IN (0, 1)`),
]);

export const classroomLocationSlots = sqliteTable("classroom_location_slots", {
  id: text("id").primaryKey().notNull(),
  classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  label: text("label").notNull(),
  radiusM: integer("radius_m").notNull().default(1000),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  deactivatedAt: text("deactivated_at"),
}, (table) => [
  index("classroom_location_slots_class_active_idx").on(table.classroomId, table.active),
  uniqueIndex("classroom_location_slots_id_class_unique").on(table.id, table.classroomId),
  check("classroom_location_slots_radius_check", sql`typeof(${table.radiusM}) = 'integer' AND ${table.radiusM} BETWEEN 1000 AND 3000`),
  check("classroom_location_slots_active_check", sql`${table.active} IN (0, 1)`),
  check("classroom_location_slots_label_check", sql`length(trim(${table.label})) BETWEEN 1 AND 80`),
]);

export const membershipLocationPins = sqliteTable("membership_location_pins", {
  id: text("id").primaryKey().notNull(),
  membershipId: text("membership_id").notNull().references(() => classroomMemberships.id),
  slotId: text("slot_id").notNull(),
  companyName: text("company_name").notNull(),
  latitude: real("latitude").notNull(),
  longitude: real("longitude").notNull(),
  createdAt: text("created_at").notNull(),
  revokedAt: text("revoked_at"),
  revokedBy: text("revoked_by").references(() => users.id),
}, (table) => [
  foreignKey({ columns: [table.slotId], foreignColumns: [classroomLocationSlots.id] }),
  uniqueIndex("membership_location_pins_id_membership_slot_unique").on(table.id, table.membershipId, table.slotId),
  uniqueIndex("membership_location_pins_active_unique").on(table.membershipId, table.slotId).where(sql`${table.revokedAt} IS NULL`),
  index("membership_location_pins_membership_idx").on(table.membershipId, table.revokedAt),
  check("membership_location_pins_company_name_check", sql`length(trim(${table.companyName})) BETWEEN 1 AND 120`),
  check("membership_location_pins_latitude_check", sql`typeof(${table.latitude}) IN ('integer', 'real') AND ${table.latitude} BETWEEN -90 AND 90`),
  check("membership_location_pins_longitude_check", sql`typeof(${table.longitude}) IN ('integer', 'real') AND ${table.longitude} BETWEEN -180 AND 180`),
]);

export const attendanceLocationChecks = sqliteTable("attendance_location_checks", {
  id: text("id").primaryKey().notNull(),
  attendanceId: text("attendance_id").notNull(),
  action: text("action").notNull(),
  matchedPinId: text("matched_pin_id").notNull().references(() => membershipLocationPins.id),
  distanceM: integer("distance_m").notNull(),
  accuracyM: integer("accuracy_m").notNull(),
  radiusM: integer("radius_m").notNull(),
  policyVersion: integer("policy_version").notNull(),
  checkedAt: text("checked_at").notNull(),
}, (table) => [
  uniqueIndex("attendance_location_checks_action_unique").on(table.attendanceId, table.action),
  index("attendance_location_checks_pin_idx").on(table.matchedPinId, table.checkedAt),
  check("attendance_location_checks_action_check", sql`${table.action} IN ('TIME_IN', 'TIME_OUT')`),
  check("attendance_location_checks_metrics_check", sql`typeof(${table.distanceM}) = 'integer' AND ${table.distanceM} >= 0 AND typeof(${table.accuracyM}) = 'integer' AND ${table.accuracyM} BETWEEN 0 AND 3000 AND typeof(${table.radiusM}) = 'integer' AND ${table.radiusM} BETWEEN 1000 AND 3000`),
]);

export const attendanceRecords = sqliteTable("attendance_records", {
  id: text("id").primaryKey().notNull(),
  membershipId: text("membership_id").notNull(),
  internUserId: text("intern_user_id").notNull(),
  attendanceDate: text("attendance_date").notNull(),
  timeInAt: text("time_in_at").notNull(),
  timeOutAt: text("time_out_at"),
  durationMinutes: integer("duration_minutes"),
  timezone: text("timezone").notNull(),
  status: text("status").notNull(),
  source: text("source").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  foreignKey({ columns: [table.membershipId, table.internUserId], foreignColumns: [classroomMemberships.id, classroomMemberships.internUserId] }),
  uniqueIndex("attendance_records_intern_date_unique").on(table.internUserId, table.attendanceDate),
  uniqueIndex("attendance_records_membership_date_unique").on(table.membershipId, table.attendanceDate),
  uniqueIndex("attendance_records_id_membership_unique").on(table.id, table.membershipId),
  uniqueIndex("attendance_records_one_incomplete_per_intern_unique").on(table.internUserId)
    .where(sql`${table.timeOutAt} IS NULL AND ${table.status} = 'OPEN'`),
  index("attendance_records_time_out_idx").on(table.timeOutAt),
  check("attendance_records_date_check", sql`${table.attendanceDate} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(${table.attendanceDate}, '+0 days') IS NOT NULL AND date(${table.attendanceDate}, '+0 days') = ${table.attendanceDate}`),
  check("attendance_records_status_check", sql`${table.status} IN ('OPEN', 'COMPLETE', 'FLAGGED')`),
  check("attendance_records_duration_check", sql`julianday(${table.timeInAt}) IS NOT NULL AND ((${table.timeOutAt} IS NULL AND ${table.durationMinutes} IS NULL) OR (${table.timeOutAt} IS NOT NULL AND typeof(${table.durationMinutes}) = 'integer' AND ${table.durationMinutes} >= 0 AND ${table.durationMinutes} <= 480 AND julianday(${table.timeOutAt}) IS NOT NULL AND julianday(${table.timeOutAt}) > julianday(${table.timeInAt}) AND julianday(${table.timeOutAt}) <= julianday(${table.timeInAt}, '+8 hours')))`),
  check("attendance_records_open_check", sql`(${table.status} <> 'OPEN' OR ${table.timeOutAt} IS NULL) AND (${table.status} <> 'COMPLETE' OR ${table.timeOutAt} IS NOT NULL)`),
]);

export const dtrCorrectionRequests = sqliteTable("dtr_correction_requests", {
  id: text("id").primaryKey().notNull(),
  attendanceId: text("attendance_id").notNull().references(() => attendanceRecords.id),
  requestedTimeIn: text("requested_time_in").notNull(),
  requestedTimeOut: text("requested_time_out").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull(),
  instructorFeedback: text("instructor_feedback"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  reviewedAt: text("reviewed_at"),
  originalTimeInSnapshot: text("original_time_in_snapshot").notNull(),
  originalTimeOutSnapshot: text("original_time_out_snapshot"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("dtr_correction_requests_attendance_status_idx").on(table.attendanceId, table.status),
  uniqueIndex("dtr_correction_requests_one_pending_unique").on(table.attendanceId).where(sql`${table.status} = 'PENDING'`),
  check("dtr_correction_requests_status_check", sql`${table.status} IN ('PENDING', 'APPROVED', 'REJECTED')`),
  check("dtr_correction_requests_time_check", sql`julianday(${table.requestedTimeIn}) IS NOT NULL AND julianday(${table.requestedTimeOut}) IS NOT NULL AND julianday(${table.originalTimeInSnapshot}) IS NOT NULL AND julianday(${table.requestedTimeOut}) >= julianday(${table.requestedTimeIn}) AND (${table.originalTimeOutSnapshot} IS NULL OR (julianday(${table.originalTimeOutSnapshot}) IS NOT NULL AND julianday(${table.originalTimeOutSnapshot}) >= julianday(${table.originalTimeInSnapshot})))`),
]);

export const announcements = sqliteTable("announcements", {
  id: text("id").primaryKey().notNull(),
  classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull(),
  publishedAt: text("published_at"),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("announcements_class_published_idx").on(table.classroomId, table.publishedAt),
  index("announcements_class_status_published_idx").on(table.classroomId, table.status, table.publishedAt),
]);

export const announcementFiles = sqliteTable("announcement_files", {
  announcementId: text("announcement_id").notNull().references(() => announcements.id, { onDelete: "cascade" }),
  fileId: text("file_id").notNull().references(() => fileAssets.id),
  position: integer("position").notNull(),
}, (table) => [
  primaryKey({ columns: [table.announcementId, table.fileId] }),
  uniqueIndex("announcement_files_position_unique").on(table.announcementId, table.position),
  index("announcement_files_file_id_idx").on(table.fileId),
  check("announcement_files_position_check", sql`${table.position} >= 0`),
]);

export const requirements = sqliteTable("requirements", {
  id: text("id").primaryKey().notNull(),
  classroomId: text("classroom_id").notNull().references(() => classrooms.id),
  title: text("title").notNull(),
  instructions: text("instructions").notNull(),
  deadlineAt: text("deadline_at").notNull(),
  templateFileId: text("template_file_id").references(() => fileAssets.id),
  status: text("status").notNull(),
  allowLate: integer("allow_late", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("requirements_class_deadline_status_idx").on(table.classroomId, table.deadlineAt, table.status),
  check("requirements_status_check", sql`${table.status} IN ('OPEN', 'CLOSED', 'ARCHIVED')`),
  check("requirements_allow_late_check", sql`${table.allowLate} IN (0, 1)`),
]);

export const requirementSubmissions = sqliteTable("requirement_submissions", {
  id: text("id").primaryKey().notNull(),
  requirementId: text("requirement_id").notNull().references(() => requirements.id),
  membershipId: text("membership_id").notNull().references(() => classroomMemberships.id),
  comment: text("comment"),
  status: text("status").notNull(),
  submittedAt: text("submitted_at").notNull(),
  reviewedBy: text("reviewed_by").references(() => users.id),
  feedback: text("feedback"),
  reviewedAt: text("reviewed_at"),
  versionNo: integer("version_no").notNull(),
}, (table) => [
  uniqueIndex("requirement_submissions_version_unique").on(table.requirementId, table.membershipId, table.versionNo),
  index("requirement_submissions_requirement_submitted_idx").on(table.requirementId, table.submittedAt),
  check("requirement_submissions_version_check", sql`${table.versionNo} > 0`),
  check("requirement_submissions_status_check", sql`${table.status} IN ('SUBMITTED', 'ACCEPTED', 'NEEDS_REVISION')`),
]);

export const requirementSubmissionFiles = sqliteTable("requirement_submission_files", {
  submissionId: text("submission_id").notNull().references(() => requirementSubmissions.id),
  fileId: text("file_id").notNull().references(() => fileAssets.id),
}, (table) => [primaryKey({ columns: [table.submissionId, table.fileId] })]);

export const dailyAccomplishmentReports = sqliteTable("daily_accomplishment_reports", {
  id: text("id").primaryKey().notNull(),
  attendanceId: text("attendance_id").notNull(),
  membershipId: text("membership_id").notNull(),
  title: text("title").notNull(),
  activities: text("activities").notNull(),
  status: text("status").notNull(),
  submittedAt: text("submitted_at"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  feedback: text("feedback"),
  reviewedAt: text("reviewed_at"),
  versionNo: integer("version_no").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  foreignKey({ columns: [table.attendanceId, table.membershipId], foreignColumns: [attendanceRecords.id, attendanceRecords.membershipId] }),
  uniqueIndex("daily_reports_attendance_unique").on(table.attendanceId),
  uniqueIndex("daily_reports_id_membership_unique").on(table.id, table.membershipId),
  index("daily_reports_membership_status_submitted_idx").on(table.membershipId, table.status, table.submittedAt),
  check("daily_reports_version_check", sql`${table.versionNo} > 0`),
  check("daily_reports_status_check", sql`${table.status} IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION')`),
]);

export const dailyReportVersions = sqliteTable("daily_report_versions", {
  dailyReportId: text("daily_report_id").notNull().references(() => dailyAccomplishmentReports.id),
  versionNo: integer("version_no").notNull(),
  title: text("title").notNull(),
  activities: text("activities").notNull(),
  submittedAt: text("submitted_at").notNull(),
  reviewStatus: text("review_status"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  feedback: text("feedback"),
  reviewedAt: text("reviewed_at"),
}, (table) => [
  primaryKey({ columns: [table.dailyReportId, table.versionNo] }),
  check("daily_report_versions_version_check", sql`${table.versionNo} > 0`),
  check("daily_report_versions_review_status_check", sql`${table.reviewStatus} IS NULL OR ${table.reviewStatus} IN ('APPROVED', 'NEEDS_REVISION')`),
]);

export const dailyReportVersionFiles = sqliteTable("daily_report_version_files", {
  dailyReportId: text("daily_report_id").notNull(),
  versionNo: integer("version_no").notNull(),
  fileId: text("file_id").notNull().references(() => fileAssets.id),
}, (table) => [
  primaryKey({ columns: [table.dailyReportId, table.versionNo, table.fileId] }),
  foreignKey({ columns: [table.dailyReportId, table.versionNo], foreignColumns: [dailyReportVersions.dailyReportId, dailyReportVersions.versionNo] }),
]);

export const weeklyAccomplishmentReports = sqliteTable("weekly_accomplishment_reports", {
  id: text("id").primaryKey().notNull(),
  membershipId: text("membership_id").notNull().references(() => classroomMemberships.id),
  weekStart: text("week_start").notNull(),
  weekEnd: text("week_end").notNull(),
  generatedFileId: text("generated_file_id").notNull().references(() => fileAssets.id),
  status: text("status").notNull(),
  submittedAt: text("submitted_at"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  feedback: text("feedback"),
  generatedAt: text("generated_at").notNull(),
  reviewedAt: text("reviewed_at"),
}, (table) => [
  uniqueIndex("weekly_reports_membership_week_unique").on(table.membershipId, table.weekStart),
  uniqueIndex("weekly_reports_id_membership_unique").on(table.id, table.membershipId),
  check("weekly_reports_dates_check", sql`${table.weekStart} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${table.weekEnd} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(${table.weekStart}, '+0 days') IS NOT NULL AND date(${table.weekStart}, '+0 days') = ${table.weekStart} AND date(${table.weekEnd}, '+0 days') IS NOT NULL AND date(${table.weekEnd}, '+0 days') = ${table.weekEnd} AND ${table.weekEnd} >= ${table.weekStart}`),
  check("weekly_reports_status_check", sql`${table.status} IN ('GENERATED', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION')`),
]);

export const weeklyReportItems = sqliteTable("weekly_report_items", {
  weeklyReportId: text("weekly_report_id").notNull(),
  dailyReportId: text("daily_report_id").notNull(),
  dailyVersionNo: integer("daily_version_no").notNull(),
  membershipId: text("membership_id").notNull(),
}, (table) => [
  primaryKey({ columns: [table.weeklyReportId, table.dailyReportId] }),
  foreignKey({ columns: [table.weeklyReportId, table.membershipId], foreignColumns: [weeklyAccomplishmentReports.id, weeklyAccomplishmentReports.membershipId] }),
  foreignKey({ columns: [table.dailyReportId, table.membershipId], foreignColumns: [dailyAccomplishmentReports.id, dailyAccomplishmentReports.membershipId] }),
  foreignKey({ columns: [table.dailyReportId, table.dailyVersionNo], foreignColumns: [dailyReportVersions.dailyReportId, dailyReportVersions.versionNo] }),
]);

export const evaluations = sqliteTable("evaluations", {
  id: text("id").primaryKey().notNull(),
  membershipId: text("membership_id").notNull().references(() => classroomMemberships.id),
  gradeValue: text("grade_value").notNull(),
  gradeScale: text("grade_scale").notNull(),
  remarks: text("remarks"),
  evaluationText: text("evaluation_text").notNull(),
  status: text("status").notNull(),
  evaluatedBy: text("evaluated_by").notNull().references(() => users.id),
  evaluatedAt: text("evaluated_at").notNull(),
}, (table) => [
  uniqueIndex("evaluations_membership_unique").on(table.membershipId),
  check("evaluations_status_check", sql`${table.status} IN ('DRAFT', 'PUBLISHED')`),
]);

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  targetUrl: text("target_url"),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("notifications_user_read_created_idx").on(table.userId, table.readAt, table.createdAt),
]);

export const emailOutbox = sqliteTable("email_outbox", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").references(() => users.id),
  recipientEmail: text("recipient_email").notNull(),
  templateKey: text("template_key").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  status: text("status").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: text("next_attempt_at"),
  lastFailureCode: text("last_failure_code"),
  sentAt: text("sent_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("email_outbox_idempotency_unique").on(table.idempotencyKey),
  index("email_outbox_status_next_attempt_idx").on(table.status, table.nextAttemptAt),
  check("email_outbox_attempts_check", sql`${table.attempts} >= 0`),
]);

export const emailDeliveryLogs = sqliteTable("email_delivery_logs", {
  id: text("id").primaryKey().notNull(),
  userId: text("user_id").references(() => users.id),
  outboxId: text("outbox_id").references(() => emailOutbox.id),
  providerMessageId: text("provider_message_id"),
  templateKey: text("template_key").notNull(),
  status: text("status").notNull(),
  sentAt: text("sent_at"),
  failureCode: text("failure_code"),
  createdAt: text("created_at").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey().notNull(),
  actorUserId: text("actor_user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  metadata: text("metadata", { mode: "json" }),
  ipHash: text("ip_hash"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("audit_logs_entity_created_idx").on(table.entityType, table.entityId, table.createdAt),
  check("audit_logs_metadata_json_check", sql`${table.metadata} IS NULL OR json_valid(${table.metadata})`),
]);
