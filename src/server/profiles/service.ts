import { z } from "zod";
import {
  consumeChallenge,
  createChallenge,
  normalizeEmail,
  verifyChallenge,
  type ChallengeEnvironment,
} from "@/server/auth/challenges";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  isWeakPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/server/auth/registration";
import type { AuthenticatedActor } from "@/server/auth/session";
import { RequestError } from "@/server/http";
import type { AccountProfileDto } from "@/shared/api";
import type { FileMetadataDto } from "@/shared/files";
import { COURSE_OPTIONS } from "@/shared/courses";

const nameField = z.string().trim().min(1, "Enter a value.").max(100, "Use no more than 100 characters.").optional();
const optionalText = (max: number) => z.string().trim().max(max, `Use no more than ${max} characters.`)
  .nullable().optional().transform((value) => value === "" ? null : value);
const profileImageField = z.string().uuid().nullable().optional();

function requireAtLeastOneField(value: object): boolean {
  return Object.values(value).some((field) => field !== undefined);
}

export const internProfilePatchSchema = z.object({
  firstName: nameField,
  lastName: nameField,
  contactNumber: optionalText(40),
  companyName: optionalText(120),
  companyLocation: optionalText(240),
  course: z.enum(COURSE_OPTIONS).nullable().optional(),
  profileFileId: profileImageField,
}).strict().refine(requireAtLeastOneField, {
  message: "Change at least one editable field.",
  path: ["_form"],
});

export const instructorProfilePatchSchema = z.object({
  firstName: nameField,
  lastName: nameField,
  contactNumber: optionalText(40),
  profileFileId: profileImageField,
}).strict().refine(requireAtLeastOneField, {
  message: "Change at least one editable field.",
  path: ["_form"],
});

export const emailChangeRequestSchema = z.object({
  newEmail: z.string().trim().max(254, "Email is too long.").email("Enter a valid email address."),
}).strict();

export const emailChangeConfirmSchema = z.object({
  code: z.string().regex(/^\d{8}$/, "Enter the 8-digit code."),
}).strict();

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(MAX_PASSWORD_LENGTH),
  newPassword: z.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
    .max(MAX_PASSWORD_LENGTH, `Use no more than ${MAX_PASSWORD_LENGTH} characters.`),
  confirmPassword: z.string().min(1, "Confirm your new password."),
}).strict().superRefine((input, context) => {
  if (
    input.newPassword.length >= MIN_PASSWORD_LENGTH
    && input.newPassword.length <= MAX_PASSWORD_LENGTH
    && isWeakPassword(input.newPassword)
  ) {
    context.addIssue({
      code: "custom",
      path: ["newPassword"],
      message: "Choose a less common password.",
    });
  }
  if (input.newPassword !== input.confirmPassword) {
    context.addIssue({
      code: "custom",
      path: ["confirmPassword"],
      message: "Passwords do not match.",
    });
  }
  if (input.currentPassword === input.newPassword) {
    context.addIssue({
      code: "custom",
      path: ["newPassword"],
      message: "Choose a password different from your current password.",
    });
  }
});

export type InternProfilePatch = z.infer<typeof internProfilePatchSchema>;
export type InstructorProfilePatch = z.infer<typeof instructorProfilePatchSchema>;
export type EmailChangeRequest = z.infer<typeof emailChangeRequestSchema>;
export type EmailChangeConfirm = z.infer<typeof emailChangeConfirmSchema>;
export type PasswordChange = z.infer<typeof passwordChangeSchema>;

export type ProfileUpdateCommand =
  | { role: "INTERN"; patch: InternProfilePatch }
  | { role: "INSTRUCTOR"; patch: InstructorProfilePatch };

type UserRow = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  email_verified_at: string | null;
};

type InternProfileRow = {
  intern_code: string;
  contact_number: string | null;
  company_name: string | null;
  company_location: string | null;
  course: string | null;
  profile_file_id: string | null;
};

type InstructorProfileRow = {
  contact_number: string | null;
  profile_file_id: string | null;
};

type ProfileImageRow = {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
};

function notFound(): RequestError {
  return new RequestError(404, "NOT_FOUND", "The requested account was not found.");
}

function emailConflict(): RequestError {
  return new RequestError(
    409,
    "EMAIL_ALREADY_REGISTERED",
    "An account with this email already exists.",
    { newEmail: "An account with this email already exists." },
  );
}

async function readProfileImage(
  environment: ChallengeEnvironment,
  fileId: string | null,
  ownerUserId: string,
): Promise<FileMetadataDto | null> {
  if (!fileId) return null;
  const file = await environment.DB.prepare(`
    SELECT id, original_name, mime_type, size_bytes, created_at
    FROM file_assets
    WHERE id = ? AND owner_user_id = ? AND category = 'PROFILE_IMAGE'
      AND scan_status <> 'DELETE_PENDING'
    LIMIT 1
  `).bind(fileId, ownerUserId).first<ProfileImageRow>();
  if (!file) return null;
  return {
    id: file.id,
    originalName: file.original_name,
    mimeType: file.mime_type,
    sizeBytes: file.size_bytes,
    category: "PROFILE_IMAGE",
    createdAt: file.created_at,
  };
}

async function readPendingEmail(
  environment: ChallengeEnvironment,
  userId: string,
): Promise<string | null> {
  const now = new Date().toISOString();
  const pending = await environment.DB.prepare(`
    SELECT email FROM email_challenges
    WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL
      AND expires_at > ? AND attempts < max_attempts
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `).bind(userId, now).first<{ email: string }>();
  return pending?.email ?? null;
}

export async function getAccountProfile(
  environment: ChallengeEnvironment,
  actor: AuthenticatedActor,
): Promise<AccountProfileDto> {
  const user = await environment.DB.prepare(`
    SELECT id, first_name, last_name, email, email_verified_at
    FROM users
    WHERE id = ? AND role = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(actor.userId, actor.role).first<UserRow>();
  if (!user) throw notFound();

  const pendingEmail = await readPendingEmail(environment, actor.userId);

  if (actor.role === "INTERN") {
    const profile = await environment.DB.prepare(`
      SELECT intern_code, contact_number, company_name, company_location, course, profile_file_id
      FROM intern_profiles WHERE user_id = ? LIMIT 1
    `).bind(actor.userId).first<InternProfileRow>();
    if (!profile) throw notFound();
    const [activeClassroom, pins] = await Promise.all([
      environment.DB.prepare(`SELECT 1 FROM classroom_memberships m JOIN classrooms c ON c.id=m.classroom_id
        WHERE m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' LIMIT 1`)
        .bind(actor.userId).first(),
      environment.DB.prepare(`SELECT p.id, p.company_name, p.map_address, p.latitude, p.longitude
        FROM membership_location_pins p JOIN classroom_memberships m ON m.id=p.membership_id
        JOIN classrooms c ON c.id=m.classroom_id
        WHERE m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' AND p.revoked_at IS NULL
        ORDER BY p.created_at, p.id`).bind(actor.userId)
        .all<{ id: string; company_name: string; map_address: string | null; latitude: number; longitude: number }>(),
    ]);
    return {
      id: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      role: "INTERN",
      email: user.email,
      emailVerifiedAt: user.email_verified_at,
      pendingEmail,
      internCode: profile.intern_code,
      contactNumber: profile.contact_number,
      companyName: profile.company_name,
      companyLocation: profile.company_location,
      course: profile.course,
      courseLocked: Boolean(activeClassroom),
      savedLocations: (pins.results ?? []).map((pin) => ({ id: pin.id, companyName: pin.company_name,
        mapAddress: pin.map_address, latitude: Number(pin.latitude), longitude: Number(pin.longitude) })),
      profileImage: await readProfileImage(environment, profile.profile_file_id, actor.userId),
    };
  }

  const profile = await environment.DB.prepare(`
    SELECT contact_number, profile_file_id
    FROM instructor_profiles WHERE user_id = ? LIMIT 1
  `).bind(actor.userId).first<InstructorProfileRow>();
  if (!profile) throw notFound();
  return {
    id: user.id,
    firstName: user.first_name,
    lastName: user.last_name,
    role: "INSTRUCTOR",
    email: user.email,
    emailVerifiedAt: user.email_verified_at,
    pendingEmail,
    contactNumber: profile.contact_number,
    profileImage: await readProfileImage(environment, profile.profile_file_id, actor.userId),
  };
}

function addAssignment(
  assignments: string[],
  values: (string | null)[],
  column: string,
  value: string | null | undefined,
): void {
  if (value === undefined) return;
  assignments.push(`${column} = ?`);
  values.push(value);
}

async function requireOwnedProfileImage(
  environment: ChallengeEnvironment,
  actor: AuthenticatedActor,
  fileId: string | null | undefined,
): Promise<void> {
  if (!fileId) return;
  const file = await environment.DB.prepare(`
    SELECT id FROM file_assets
    WHERE id = ? AND owner_user_id = ? AND category = 'PROFILE_IMAGE'
      AND scan_status <> 'DELETE_PENDING'
    LIMIT 1
  `).bind(fileId, actor.userId).first<{ id: string }>();
  if (!file) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a profile image uploaded to this account.", {
      profileFileId: "This profile image is unavailable.",
    });
  }
}

export async function updateAccountProfile(
  environment: ChallengeEnvironment,
  actor: AuthenticatedActor,
  command: ProfileUpdateCommand,
  requestId: string,
): Promise<AccountProfileDto> {
  if (actor.role !== command.role) {
    throw new RequestError(403, "FORBIDDEN", "You do not have permission to update this profile.");
  }
  await requireOwnedProfileImage(environment, actor, command.patch.profileFileId);

  let changingCourse = false;
  if (actor.role === "INTERN" && command.role === "INTERN" && command.patch.course !== undefined) {
    const current = await environment.DB.prepare(`SELECT course FROM intern_profiles WHERE user_id=? LIMIT 1`)
      .bind(actor.userId).first<{ course: string | null }>();
    changingCourse = current?.course !== command.patch.course;
    if (changingCourse) {
      const active = await environment.DB.prepare(`SELECT 1 FROM classroom_memberships m JOIN classrooms c ON c.id=m.classroom_id
        WHERE m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' LIMIT 1`)
        .bind(actor.userId).first();
      if (active) throw new RequestError(409, "COURSE_LOCKED_ACTIVE_CLASSROOM", "You cannot change your course while you are in an active classroom. Leave the classroom or contact your Instructor first.");
    }
  }

  const statements: D1PreparedStatement[] = [];
  const now = new Date().toISOString();
  const userAssignments: string[] = [];
  const userValues: (string | null)[] = [];
  addAssignment(userAssignments, userValues, "first_name", command.patch.firstName);
  addAssignment(userAssignments, userValues, "last_name", command.patch.lastName);

  if (userAssignments.length) {
    userAssignments.push("updated_at = ?");
    statements.push(environment.DB.prepare(`
      UPDATE users SET ${userAssignments.join(", ")}
      WHERE id = ? AND role = ? AND status = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM ${command.role === "INTERN" ? "intern_profiles" : "instructor_profiles"}
          WHERE user_id = users.id
        )
    `).bind(...userValues, now, actor.userId, actor.role));
  }

  const profileAssignments: string[] = [];
  const profileValues: (string | null)[] = [];
  addAssignment(profileAssignments, profileValues, "contact_number", command.patch.contactNumber);
  addAssignment(profileAssignments, profileValues, "profile_file_id", command.patch.profileFileId);
  if (command.role === "INTERN") {
    addAssignment(profileAssignments, profileValues, "company_name", command.patch.companyName);
    addAssignment(profileAssignments, profileValues, "company_location", command.patch.companyLocation);
    addAssignment(profileAssignments, profileValues, "course", command.patch.course);
  }
  if (profileAssignments.length) {
    const table = command.role === "INTERN" ? "intern_profiles" : "instructor_profiles";
    statements.push(environment.DB.prepare(`
      UPDATE ${table} SET ${profileAssignments.join(", ")}
      WHERE user_id = ? ${changingCourse ? `AND NOT EXISTS (SELECT 1 FROM classroom_memberships m JOIN classrooms c ON c.id=m.classroom_id WHERE m.intern_user_id=intern_profiles.user_id AND m.status='ACTIVE' AND c.status='ACTIVE')` : ""} AND EXISTS (
        SELECT 1 FROM users WHERE id = ? AND role = ? AND status = 'ACTIVE'
      )
    `).bind(...profileValues, actor.userId, actor.userId, actor.role));
  }

  const changedFields = Object.keys(command.patch);
  const metadata = JSON.stringify({ changedFields, requestId });
  statements.push(environment.DB.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
    SELECT ?, ?, 'PROFILE_UPDATED', 'USER', ?, ?, ?
    FROM users
    WHERE id = ? AND role = ? AND status = 'ACTIVE' AND changes() = 1
  `).bind(
    crypto.randomUUID(),
    actor.userId,
    actor.userId,
    metadata,
    now,
    actor.userId,
    actor.role,
  ));

  const result = await environment.DB.batch(statements);
  const updateResults = result.slice(0, -1);
  if (updateResults.some((statement) => statement.meta.changes !== 1)
    || result[result.length - 1].meta.changes !== 1) {
    if (changingCourse) {
      const active = await environment.DB.prepare(`SELECT 1 FROM classroom_memberships m JOIN classrooms c ON c.id=m.classroom_id WHERE m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' LIMIT 1`).bind(actor.userId).first();
      if (active) throw new RequestError(409, "COURSE_LOCKED_ACTIVE_CLASSROOM", "You cannot change your course while you are in an active classroom. Leave the classroom or contact your Instructor first.");
    }
    throw new RequestError(409, "PROFILE_UPDATE_CONFLICT", "The profile changed before this update completed. Reload and try again.");
  }
  return getAccountProfile(environment, actor);
}

export async function requestEmailChange(
  environment: ChallengeEnvironment,
  actor: AuthenticatedActor,
  input: EmailChangeRequest,
): Promise<void> {
  const user = await environment.DB.prepare(`
    SELECT normalized_email FROM users
    WHERE id = ? AND role = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(actor.userId, actor.role).first<{ normalized_email: string }>();
  if (!user) throw notFound();

  const email = normalizeEmail(input.newEmail);
  if (email === user.normalized_email) {
    throw new RequestError(422, "VALIDATION_FAILED", "Enter an email address different from the current one.", {
      newEmail: "This is already your login email.",
    });
  }
  const existing = await environment.DB.prepare(`
    SELECT id FROM users WHERE normalized_email = ? AND id <> ? LIMIT 1
  `).bind(email, actor.userId).first<{ id: string }>();
  if (existing) throw emailConflict();

  const challenge = await createChallenge(environment, {
    userId: actor.userId,
    email,
    purpose: "EMAIL_CHANGE",
    supersedePendingEmailChanges: true,
  });
  if (!challenge.created) {
    throw new RequestError(
      429,
      "OTP_RATE_LIMITED",
      "Please wait before requesting another verification code.",
      undefined,
      { "Retry-After": "60" },
    );
  }
}

export async function confirmEmailChange(
  environment: ChallengeEnvironment,
  actor: AuthenticatedActor,
  input: EmailChangeConfirm,
  requestId: string,
): Promise<void> {
  const now = new Date().toISOString();
  const pending = await environment.DB.prepare(`
    SELECT email FROM email_challenges
    WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL
      AND expires_at > ? AND attempts < max_attempts
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `).bind(actor.userId, now).first<{ email: string }>();
  if (!pending) {
    throw new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");
  }

  const challenge = await verifyChallenge(environment, {
    email: pending.email,
    purpose: "EMAIL_CHANGE",
    code: input.code,
    ownerUserId: actor.userId,
  });
  if (challenge.userId !== actor.userId) {
    throw new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");
  }

  const normalizedEmail = normalizeEmail(pending.email);
  const existing = await environment.DB.prepare(`
    SELECT id FROM users WHERE normalized_email = ? AND id <> ? LIMIT 1
  `).bind(normalizedEmail, actor.userId).first<{ id: string }>();
  if (existing) throw emailConflict();

  const operationId = crypto.randomUUID();
  let result: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    result = await environment.DB.batch([
      consumeChallenge(environment, challenge, operationId, "EMAIL_CHANGE", pending.email, now),
      environment.DB.prepare(`
        UPDATE users SET email = ?, normalized_email = ?, email_verified_at = ?, updated_at = ?
        WHERE id = ? AND role = ? AND status = 'ACTIVE'
          AND EXISTS (
            SELECT 1 FROM email_challenges
            WHERE id = ? AND consumed_by = ? AND purpose = 'EMAIL_CHANGE'
          )
      `).bind(
        pending.email.trim(),
        normalizedEmail,
        now,
        now,
        actor.userId,
        actor.role,
        challenge.challengeId,
        operationId,
      ),
      environment.DB.prepare(`
        UPDATE auth_sessions SET revoked_at = ?
        WHERE user_id = ? AND revoked_at IS NULL
          AND EXISTS (
            SELECT 1 FROM email_challenges
            WHERE id = ? AND consumed_by = ? AND purpose = 'EMAIL_CHANGE'
          )
      `).bind(now, actor.userId, challenge.challengeId, operationId),
      environment.DB.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
        SELECT ?, ?, 'EMAIL_CHANGED', 'USER', ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM email_challenges
          WHERE id = ? AND consumed_by = ? AND purpose = 'EMAIL_CHANGE'
        )
      `).bind(
        crypto.randomUUID(),
        actor.userId,
        actor.userId,
        JSON.stringify({ requestId }),
        now,
        challenge.challengeId,
        operationId,
      ),
    ]);
  } catch (error) {
    const duplicate = await environment.DB.prepare(`
      SELECT id FROM users WHERE normalized_email = ? AND id <> ? LIMIT 1
    `).bind(normalizedEmail, actor.userId).first<{ id: string }>();
    if (duplicate) throw emailConflict();
    throw error;
  }
  if (result[0].meta.changes !== 1 || result[1].meta.changes !== 1) {
    throw new RequestError(400, "OTP_INVALID", "The code is incorrect or expired. Request a new code and try again.");
  }
}

export async function changePassword(
  environment: { DB: D1Database },
  actor: AuthenticatedActor,
  input: PasswordChange,
  requestId: string,
): Promise<void> {
  const user = await environment.DB.prepare(`
    SELECT password_hash FROM users
    WHERE id = ? AND role = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(actor.userId, actor.role).first<{ password_hash: string | null }>();
  if (!user) throw notFound();
  if (!user.password_hash) {
    throw new RequestError(
      409,
      "PASSWORD_NOT_SET",
      "This account has no password credential. Use the verified-email password recovery flow to set one.",
    );
  }
  if (!await verifyPassword(input.currentPassword, user.password_hash)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      currentPassword: "Your current password is incorrect.",
    });
  }

  const newPasswordHash = await hashPassword(input.newPassword);
  const now = new Date().toISOString();
  const noticeId = crypto.randomUUID();
  const result = await environment.DB.batch([
    environment.DB.prepare(`
      UPDATE users SET password_hash = ?, updated_at = ?
      WHERE id = ? AND role = ? AND status = 'ACTIVE' AND password_hash = ?
    `).bind(newPasswordHash, now, actor.userId, actor.role, user.password_hash),
    environment.DB.prepare(`
      UPDATE auth_sessions SET revoked_at = ?
      WHERE user_id = ? AND id <> ? AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)
    `).bind(now, actor.userId, actor.sessionId, actor.userId, newPasswordHash),
    environment.DB.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'PASSWORD_CHANGED', 'USER', ?, ?, ?
      FROM users WHERE id = ? AND password_hash = ?
    `).bind(
      crypto.randomUUID(),
      actor.userId,
      actor.userId,
      JSON.stringify({ requestId, otherSessionsRevoked: true, currentSessionRetained: true }),
      now,
      actor.userId,
      newPasswordHash,
    ),
    environment.DB.prepare(`
      INSERT INTO email_outbox (
        id, user_id, recipient_email, template_key, idempotency_key, status,
        attempts, next_attempt_at, created_at, updated_at
      )
      SELECT ?, id, email, 'PASSWORD_CHANGED_NOTICE', ?, 'PENDING', 0, ?, ?, ?
      FROM users WHERE id = ? AND password_hash = ?
    `).bind(
      noticeId,
      noticeId,
      now,
      now,
      now,
      actor.userId,
      newPasswordHash,
    ),
  ]);
  if (result[0].meta.changes !== 1) {
    throw new RequestError(422, "VALIDATION_FAILED", "Your current password changed. Sign in again and retry.");
  }
}
