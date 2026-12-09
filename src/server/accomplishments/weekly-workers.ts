import { RequestError } from "@/server/http";
import { hasActiveDriveConnection } from "@/server/drive/connection";
import type { AuthenticatedActor } from "@/server/auth/session";
import {
  addDays,
  generateInternWeeklyReport,
  getInternWeeklyReadiness,
  submitInternWeeklyReport,
  type WeeklyEnvironment,
} from "./weekly-service";
import { DOCUMENT_FORMAT_LABELS } from "@/shared/document-formats";

async function scheduledInternActor(database: D1Database, membershipId: string): Promise<AuthenticatedActor> {
  const row = await database.prepare(`
    SELECT u.id, u.first_name AS firstName, u.last_name AS lastName,
      ip.intern_code AS internCode
    FROM classroom_memberships cm
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles ip ON ip.user_id = u.id
    WHERE cm.id = ? AND cm.status = 'ACTIVE' AND u.status = 'ACTIVE'
    LIMIT 1
  `).bind(membershipId).first<{
    id: string; firstName: string; lastName: string; internCode: string;
  }>();
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return {
    userId: row.id,
    sessionId: "scheduled-worker",
    jti: "scheduled-worker",
    sessionExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    role: "INTERN",
    identity: {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      role: "INTERN",
      internCode: row.internCode,
    },
  };
}

function isStaleGenerationError(error: unknown): boolean {
  return error instanceof RequestError && [
    "WEEK_SOURCE_STALE",
    "WEEK_HAS_OPEN_DTR",
    "WEEK_HAS_MISSING_DAILY_REPORTS",
    "NO_ELIGIBLE_DAYS",
    "WEEKLY_REPORT_VERSION_CONFLICT",
    "WEEKLY_REPORT_LOCKED",
  ].includes(error.code);
}

export async function processWeeklyReportGenerationJobs(
  environment: WeeklyEnvironment,
  limit = 10,
  jobId?: string,
) {
  const now = new Date();
  const nowIso = now.toISOString();
  const due = await environment.DB.prepare(`
    SELECT o.id AS outboxId, j.id AS jobId
    FROM weekly_report_generation_outbox o
    INNER JOIN report_generation_jobs j ON j.id = o.job_id
    WHERE o.next_attempt_at <= ?
      AND (o.state = 'PENDING' OR (o.state = 'PROCESSING' AND o.lease_expires_at <= ?))
      AND j.next_attempt_at <= ?
      AND (j.state = 'QUEUED' OR (j.state = 'RUNNING' AND j.lease_expires_at <= ?))
      AND (? IS NULL OR j.id = ?)
    ORDER BY o.created_at, o.id
    LIMIT ?
  `).bind(
    nowIso,
    nowIso,
    nowIso,
    nowIso,
    jobId ?? null,
    jobId ?? null,
    Math.max(1, Math.min(limit, 25)),
  ).all<{
    outboxId: string; jobId: string;
  }>();

  for (const candidate of due.results) {
    const leaseToken = crypto.randomUUID();
    const leaseExpiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const claimedOutbox = await environment.DB.prepare(`
      UPDATE weekly_report_generation_outbox
      SET state = 'PROCESSING', attempts = attempts + 1,
        lease_token = ?, lease_expires_at = ?, updated_at = ?
      WHERE id = ? AND next_attempt_at <= ?
        AND (state = 'PENDING' OR (state = 'PROCESSING' AND lease_expires_at <= ?))
    `).bind(leaseToken, leaseExpiresAt, nowIso, candidate.outboxId, nowIso, nowIso).run();
    if (claimedOutbox.meta.changes !== 1) continue;

    const claimedJob = await environment.DB.prepare(`
      UPDATE report_generation_jobs
      SET state = 'RUNNING', attempts = attempts + 1,
        lease_token = ?, lease_expires_at = ?, updated_at = ?
      WHERE id = ? AND next_attempt_at <= ?
        AND (state = 'QUEUED' OR (state = 'RUNNING' AND lease_expires_at <= ?))
    `).bind(leaseToken, leaseExpiresAt, nowIso, candidate.jobId, nowIso, nowIso).run();
    if (claimedJob.meta.changes !== 1) {
      const current = await environment.DB.prepare(`
        SELECT state, lease_expires_at AS leaseExpiresAt
        FROM report_generation_jobs WHERE id = ? LIMIT 1
      `).bind(candidate.jobId).first<{ state: string; leaseExpiresAt: string | null }>();
      const isTerminal = !current || ["READY", "FAILED", "STALE"].includes(current.state);
      const retryAt = current?.leaseExpiresAt ?? new Date(Date.now() + 30_000).toISOString();
      await environment.DB.prepare(`
        UPDATE weekly_report_generation_outbox
        SET state = ?, next_attempt_at = ?, lease_token = NULL,
          lease_expires_at = NULL, updated_at = ?
        WHERE id = ? AND state = 'PROCESSING' AND lease_token = ?
      `).bind(isTerminal ? current ? "DELIVERED" : "FAILED" : "PENDING", retryAt, nowIso, candidate.outboxId, leaseToken).run();
      continue;
    }

    const job = await environment.DB.prepare(`
      SELECT id, membership_id AS membershipId, week_start AS weekStart,
        idempotency_key AS idempotencyKey, source_fingerprint AS sourceFingerprint,
        request_snapshot_json AS requestSnapshotJson, attempts
      FROM report_generation_jobs
      WHERE id = ? AND state = 'RUNNING' AND lease_token = ?
      LIMIT 1
    `).bind(candidate.jobId, leaseToken).first<{
      id: string; membershipId: string; weekStart: string; idempotencyKey: string;
      sourceFingerprint: string; requestSnapshotJson: string; attempts: number;
    }>();
    if (!job) {
      await environment.DB.prepare(`
        UPDATE weekly_report_generation_outbox
        SET state = 'FAILED', lease_token = NULL, lease_expires_at = NULL, updated_at = ?
        WHERE id = ? AND state = 'PROCESSING' AND lease_token = ?
      `).bind(nowIso, candidate.outboxId, leaseToken).run();
      console.error(JSON.stringify({
        event: "weekly_pdf_generation_job_missing",
        jobId: candidate.jobId,
      }));
      continue;
    }

    try {
      const requestSnapshot = JSON.parse(job.requestSnapshotJson) as {
        expectedVersion: number;
        expectedSourceFingerprint: string;
      };
      const actor = await scheduledInternActor(environment.DB, job.membershipId);
      const generated = await generateInternWeeklyReport(environment, actor, {
        weekStart: job.weekStart,
        expectedVersion: requestSnapshot.expectedVersion,
        expectedSourceFingerprint: requestSnapshot.expectedSourceFingerprint,
        idempotencyKey: job.idempotencyKey,
      });
      const finishedAt = new Date().toISOString();
      await environment.DB.batch([
        environment.DB.prepare(`
          UPDATE report_generation_jobs
          SET state = 'READY', weekly_report_id = ?, weekly_version_id = ?,
            failure_code = NULL, lease_token = NULL, lease_expires_at = NULL, updated_at = ?
          WHERE id = ? AND state = 'RUNNING' AND lease_token = ?
        `).bind(generated.reportId, generated.versionId, finishedAt, job.id, leaseToken),
        environment.DB.prepare(`
          UPDATE weekly_report_generation_outbox
          SET state = 'DELIVERED', lease_token = NULL, lease_expires_at = NULL, updated_at = ?
          WHERE id = ? AND state = 'PROCESSING' AND lease_token = ?
            AND EXISTS (SELECT 1 FROM report_generation_jobs WHERE id = ? AND state = 'READY')
        `).bind(finishedAt, candidate.outboxId, leaseToken, job.id),
      ]);
    } catch (error) {
      const failedAt = new Date().toISOString();
      const formatSetupFailed = error instanceof RequestError && error.code === "DOCUMENT_FORMATS_NOT_PUBLISHED";
      const terminalState = isStaleGenerationError(error)
        ? "STALE"
        : formatSetupFailed || job.attempts >= 3 ? "FAILED" : "QUEUED";
      const failureCode = error instanceof RequestError ? error.code : "PDF_GENERATION_FAILED";
      const retryAt = new Date(Date.now() + Math.min(job.attempts, 3) * 60_000).toISOString();
      await environment.DB.batch([
        environment.DB.prepare(`
          UPDATE report_generation_jobs
          SET state = ?, failure_code = ?, next_attempt_at = ?,
            lease_token = NULL, lease_expires_at = NULL, updated_at = ?
          WHERE id = ? AND state = 'RUNNING' AND lease_token = ?
        `).bind(terminalState, failureCode, retryAt, failedAt, job.id, leaseToken),
        environment.DB.prepare(`
          UPDATE weekly_report_generation_outbox
          SET state = ?, next_attempt_at = ?, lease_token = NULL,
            lease_expires_at = NULL, updated_at = ?
          WHERE id = ? AND state = 'PROCESSING' AND lease_token = ?
            AND EXISTS (SELECT 1 FROM report_generation_jobs WHERE id = ? AND state = ?)
        `).bind(
          terminalState === "QUEUED" ? "PENDING" : "DELIVERED",
          retryAt,
          failedAt,
          candidate.outboxId,
          leaseToken,
          job.id,
          terminalState,
        ),
      ]);
      console.error(JSON.stringify({
        event: terminalState === "QUEUED" ? "weekly_pdf_generation_retry_scheduled" : "weekly_pdf_generation_job_failed",
        jobId: job.id,
        attempt: job.attempts,
        failureCode,
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
  }
}

function localDeadlineParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(part("weekday")) + 1;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday,
    hour: Number(part("hour")),
    minute: Number(part("minute")),
  };
}

function weekStartForDeadline(date: string, dueDay: number): string {
  return addDays(date, -(dueDay === 7 ? 6 : 6 + dueDay));
}

async function finishAutoSubmitAttempt(
  database: D1Database,
  attemptId: string,
  leaseExpiresAt: string,
  state: "SUBMITTED" | "SKIPPED",
  reason: string | null,
  internUserId: string,
  weekStart: string,
  timestamp: string,
) {
  const targetUrl = `/intern/accomplishment-reports?autoSubmitAttempt=${encodeURIComponent(attemptId)}`;
  await database.batch([
    database.prepare(`
      UPDATE weekly_auto_submit_attempts
      SET state = ?, reason = ?, lease_expires_at = NULL, updated_at = ?
      WHERE id = ? AND state = 'PROCESSING' AND lease_expires_at = ?
    `).bind(state, reason, timestamp, attemptId, leaseExpiresAt),
    ...(state === "SKIPPED" ? [database.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, target_url, read_at, created_at)
      SELECT ?, ?, 'WEEKLY_AUTO_SUBMIT_SKIPPED', 'Weekly report not auto-submitted',
        ?, ?, NULL, ?
      WHERE EXISTS (SELECT 1 FROM weekly_auto_submit_attempts WHERE id = ? AND state = 'SKIPPED')
        AND NOT EXISTS (
          SELECT 1 FROM notifications WHERE user_id = ? AND type = 'WEEKLY_AUTO_SUBMIT_SKIPPED' AND target_url = ?
        )
    `).bind(
      crypto.randomUUID(),
      internUserId,
      reason ?? `Your weekly accomplishment report for ${weekStart} was not auto-submitted. Submit it manually.`,
      targetUrl,
      timestamp,
      attemptId,
      internUserId,
      targetUrl,
    )] : []),
  ]);
}

export async function processWeeklyAutoSubmissions(
  environment: WeeklyEnvironment,
  scheduledTime: number,
) {
  const local = localDeadlineParts(new Date(scheduledTime));
  const isDeadlineMinute = local.hour === 23 && local.minute === 59 && local.weekday >= 1;
  const nowIso = new Date(scheduledTime).toISOString();
  if (isDeadlineMinute) {
    const deadlineAt = new Date(scheduledTime).toISOString();
    let afterMembershipId = "";
    while (true) {
      const memberships = await environment.DB.prepare(`
        SELECT cm.id AS membershipId, c.weekly_report_due_day AS dueDay
        FROM classroom_memberships cm
        INNER JOIN classrooms c ON c.id = cm.classroom_id
        INNER JOIN users u ON u.id = cm.intern_user_id
        WHERE cm.status = 'ACTIVE' AND cm.weekly_auto_submit_enabled = 1
          AND c.status = 'ACTIVE' AND c.archived_at IS NULL
          AND c.weekly_report_due_day = ? AND u.status = 'ACTIVE'
          AND cm.id > ?
        ORDER BY cm.id
        LIMIT 200
      `).bind(local.weekday, afterMembershipId).all<{ membershipId: string; dueDay: number }>();
      if (memberships.results.length === 0) break;
      await environment.DB.batch(memberships.results.map((membershipRow) => {
        const weekStart = weekStartForDeadline(local.date, membershipRow.dueDay);
        return environment.DB.prepare(`
        INSERT INTO weekly_auto_submit_attempts (
          id, membership_id, week_start, idempotency_key, state, attempts,
          next_attempt_at, lease_expires_at, reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'PENDING', 0, ?, NULL, NULL, ?, ?)
        ON CONFLICT(membership_id, week_start) DO NOTHING
      `).bind(
          crypto.randomUUID(),
          membershipRow.membershipId,
          weekStart,
          `weekly-auto-${membershipRow.membershipId}-${weekStart}`,
          deadlineAt,
          deadlineAt,
          deadlineAt,
        );
      }));
      afterMembershipId = memberships.results[memberships.results.length - 1].membershipId;
      if (memberships.results.length < 200) break;
    }
  }

  await environment.DB.prepare(`
    UPDATE weekly_auto_submit_attempts
    SET state = 'SKIPPED', reason = 'Auto-submit was turned off before processing',
      lease_expires_at = NULL, updated_at = ?
    WHERE state = 'PENDING'
      AND EXISTS (
        SELECT 1 FROM classroom_memberships cm
        WHERE cm.id = weekly_auto_submit_attempts.membership_id
          AND cm.weekly_auto_submit_enabled = 0
      )
  `).bind(nowIso).run();

  const candidates = await environment.DB.prepare(`
    SELECT a.id, a.membership_id AS membershipId, a.week_start AS weekStart,
      a.idempotency_key AS idempotencyKey, a.attempts,
      cm.intern_user_id AS internUserId
    FROM weekly_auto_submit_attempts a
    INNER JOIN classroom_memberships cm ON cm.id = a.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    WHERE cm.status = 'ACTIVE' AND cm.weekly_auto_submit_enabled = 1
      AND c.status = 'ACTIVE' AND c.archived_at IS NULL AND u.status = 'ACTIVE'
      AND (
        (a.state = 'PENDING' AND COALESCE(a.next_attempt_at, a.created_at) <= ?)
        OR (a.state = 'PROCESSING' AND a.lease_expires_at <= ?)
      )
    ORDER BY COALESCE(a.next_attempt_at, a.created_at), a.id
    LIMIT 20
  `).bind(nowIso, nowIso).all<{
    id: string; membershipId: string; weekStart: string; idempotencyKey: string;
    attempts: number; internUserId: string;
  }>();

  for (const attempt of candidates.results) {
    const leaseExpiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const claimed = await environment.DB.prepare(`
      UPDATE weekly_auto_submit_attempts
      SET state = 'PROCESSING', attempts = attempts + 1, lease_expires_at = ?, updated_at = ?
      WHERE id = ? AND (
        (state = 'PENDING' AND COALESCE(next_attempt_at, created_at) <= ?)
        OR (state = 'PROCESSING' AND lease_expires_at <= ?)
      )
    `).bind(leaseExpiresAt, nowIso, attempt.id, nowIso, nowIso).run();
    if (claimed.meta.changes !== 1) continue;
    const attemptNumber = attempt.attempts + 1;

    try {
      const actor = await scheduledInternActor(environment.DB, attempt.membershipId);
      if (!await hasActiveDriveConnection(environment, actor.userId)) {
        await finishAutoSubmitAttempt(
          environment.DB,
          attempt.id,
          leaseExpiresAt,
          "SKIPPED",
          `Your weekly report for ${attempt.weekStart} was not auto-submitted because Google Drive is not connected. Connect Drive in Accomplishment Reports, then submit the report manually.`,
          actor.userId,
          attempt.weekStart,
          nowIso,
        );
        continue;
      }
      const readiness = await getInternWeeklyReadiness(environment.DB, actor, attempt.weekStart);
      if (readiness.missingDocumentFormats.length > 0) {
        const labels = readiness.missingDocumentFormats.map((type) => DOCUMENT_FORMAT_LABELS[type]);
        const formatNames = labels.length > 1
          ? `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`
          : labels[0];
        await finishAutoSubmitAttempt(
          environment.DB,
          attempt.id,
          leaseExpiresAt,
          "SKIPPED",
          `Your weekly report for ${attempt.weekStart} was not auto-submitted because the ${formatNames} format${labels.length > 1 ? "s are" : " is"} not published. Ask your Instructor to publish it in Classroom Settings, then submit manually.`,
          actor.userId,
          attempt.weekStart,
          nowIso,
        );
        continue;
      }
      if (!readiness.summary.ready) {
        const reason = readiness.summary.required === 0
          ? `Your weekly report for ${attempt.weekStart} was not auto-submitted because no eligible DTR dates were recorded. Submit manually if needed.`
          : `Your weekly report for ${attempt.weekStart} was not auto-submitted because one or more DTR dates are open or daily entries are missing. Complete them and submit manually.`;
        await finishAutoSubmitAttempt(environment.DB, attempt.id, leaseExpiresAt, "SKIPPED", reason, actor.userId, attempt.weekStart, nowIso);
        continue;
      }
      if (readiness.report?.status === "SUBMITTED" || readiness.report?.status === "APPROVED") {
        await finishAutoSubmitAttempt(environment.DB, attempt.id, leaseExpiresAt, "SUBMITTED", null, actor.userId, attempt.weekStart, nowIso);
        continue;
      }

      let reportId = readiness.report?.id ?? "";
      let versionId = readiness.report?.currentVersionId ?? "";
      let expectedVersion = readiness.report?.version ?? 0;
      const currentPdfStale = readiness.report?.currentSourceFingerprint !== readiness.sourceFingerprint;
      if (
        !readiness.report
        || !versionId
        || !readiness.report.formatVersionId
        || currentPdfStale
        || readiness.report.status === "NEEDS_REVISION"
      ) {
        const generated = await generateInternWeeklyReport(environment, actor, {
          weekStart: attempt.weekStart,
          expectedVersion,
          expectedSourceFingerprint: readiness.sourceFingerprint,
          idempotencyKey: `${attempt.idempotencyKey}-generate`,
        });
        reportId = generated.reportId;
        versionId = generated.versionId;
        expectedVersion = generated.expectedVersion;
      }
      await submitInternWeeklyReport(environment, actor, reportId, {
        versionId,
        expectedVersion,
        idempotencyKey: `${attempt.idempotencyKey}-submit`,
      });
      await finishAutoSubmitAttempt(environment.DB, attempt.id, leaseExpiresAt, "SUBMITTED", null, actor.userId, attempt.weekStart, nowIso);
    } catch (error) {
      const currentReport = await environment.DB.prepare(`
        SELECT status FROM weekly_accomplishment_reports
        WHERE membership_id = ? AND week_start = ? LIMIT 1
      `).bind(attempt.membershipId, attempt.weekStart).first<{ status: string }>().catch(() => null);
      if (currentReport?.status === "SUBMITTED" || currentReport?.status === "APPROVED") {
        await finishAutoSubmitAttempt(environment.DB, attempt.id, leaseExpiresAt, "SUBMITTED", null, attempt.internUserId, attempt.weekStart, nowIso);
        continue;
      }
      if (isStaleGenerationError(error)) {
        await finishAutoSubmitAttempt(
          environment.DB,
          attempt.id,
          leaseExpiresAt,
          "SKIPPED",
          `Your weekly report for ${attempt.weekStart} was not auto-submitted because its daily source changed at the deadline. Refresh readiness and submit manually.`,
          attempt.internUserId,
          attempt.weekStart,
          nowIso,
        );
        continue;
      }
      if (attemptNumber >= 3) {
        await finishAutoSubmitAttempt(
          environment.DB,
          attempt.id,
          leaseExpiresAt,
          "SKIPPED",
          `Your weekly report for ${attempt.weekStart} could not be auto-submitted because a temporary error occurred. Please submit it manually.`,
          attempt.internUserId,
          attempt.weekStart,
          nowIso,
        );
      } else {
        const retryAt = new Date(Date.now() + attemptNumber * 60_000).toISOString();
        await environment.DB.prepare(`
          UPDATE weekly_auto_submit_attempts
          SET state = 'PENDING', reason = ?, next_attempt_at = ?,
            lease_expires_at = NULL, updated_at = ?
          WHERE id = ? AND state = 'PROCESSING' AND lease_expires_at = ?
        `).bind(
          error instanceof RequestError ? error.code : "AUTO_SUBMIT_FAILED",
          retryAt,
          nowIso,
          attempt.id,
          leaseExpiresAt,
        ).run();
        console.error(JSON.stringify({
          event: "weekly_auto_submit_retry_scheduled",
          attemptId: attempt.id,
          attempt: attemptNumber,
          errorType: error instanceof Error ? error.name : "unknown",
        }));
      }
    }
  }
}
