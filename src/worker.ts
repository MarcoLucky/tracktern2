import handler from "vinext/server/fetch-handler";
import { failure, RequestError } from "./server/http";
import { checkMutation, contentSecurityPolicy, secureResponse } from "./server/security";
import { processOutbox, type DispatchEnvironment } from "./server/integrations/resend";
import { cleanupFileStorage } from "./server/files/service";
import { cleanupExpiredRecipients } from "./server/auth/registrationState";
import { flagOverdueAttendance } from "./server/attendance/service";
import {
  processWeeklyAutoSubmissions,
  processWeeklyReportGenerationJobs,
} from "./server/accomplishments/weekly-workers";

function generationJobFromPayload(payload: unknown): { jobId: string; state: string } | null {
  if (typeof payload !== "object" || payload === null || !("data" in payload)) return null;
  const data = payload.data;
  if (typeof data !== "object" || data === null || !("jobId" in data) || !("state" in data)) return null;
  if (typeof data.jobId !== "string" || typeof data.state !== "string") return null;
  return { jobId: data.jobId, state: data.state };
}

export default {
  async scheduled(event: ScheduledController, env: DispatchEnvironment): Promise<void> {
    await flagOverdueAttendance(env.DB, new Date(event.scheduledTime)).catch(() => {
      console.error(JSON.stringify({ event: "attendance_overdue_flagging_failed" }));
    });
    await processOutbox(env).catch(() => {
      console.error(JSON.stringify({ event: "email_outbox_processing_failed" }));
    });
    await processWeeklyReportGenerationJobs(env).catch((error) => {
      console.error(JSON.stringify({
        event: "weekly_pdf_generation_worker_failed",
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    });
    await processWeeklyAutoSubmissions(env, event.scheduledTime).catch((error) => {
      console.error(JSON.stringify({
        event: "weekly_auto_submit_worker_failed",
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    });
    if (env.FILES && new Date(event.scheduledTime).getUTCMinutes() === 0) {
      await cleanupExpiredRecipients(env).catch(() => {
        console.error(JSON.stringify({ event: "registration_recipient_cleanup_failed" }));
      });
      await cleanupFileStorage(env).catch(() => {
        console.error(JSON.stringify({ event: "file_storage_cleanup_failed" }));
      });
    }
  },
  async fetch(request: Request, env: DispatchEnvironment, ctx: ExecutionContext): Promise<Response> {
    const id = crypto.randomUUID();
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const rejected = checkMutation(request, id);
    if (rejected) return secureResponse(rejected, request, id, nonce);

    const headers = new Headers(request.headers);
    headers.set("x-request-id", id);
    headers.set("content-security-policy", contentSecurityPolicy(nonce));
    try {
      let response = await handler.fetch(new Request(request, { headers }), env, ctx);
      const path = new URL(request.url).pathname;
      const prefersAsyncGeneration = request.headers.get("prefer")?.split(",")
        .some((value) => value.split(";")[0].trim().toLowerCase() === "respond-async") ?? false;
      const isAsyncGenerationRequest = request.method === "POST"
        && path === "/api/v1/intern/weekly-reports/generate"
        && response.status === 202
        && prefersAsyncGeneration;
      const isGenerationJobStatusRequest = request.method === "GET"
        && /^\/api\/v1\/intern\/weekly-reports\/jobs\/[^/]+$/i.test(path)
        && response.status === 200;
      if (isAsyncGenerationRequest || isGenerationJobStatusRequest) {
        ctx.waitUntil((async () => {
          const payload: unknown = await response.clone().json();
          const job = generationJobFromPayload(payload);
          if (!job) {
            console.error(JSON.stringify({
              event: "weekly_pdf_generation_dispatch_missing_job",
              requestId: id,
            }));
            return;
          }
          if (job.state === "QUEUED" || job.state === "RUNNING") {
            await processWeeklyReportGenerationJobs(env, 1, job.jobId);
          }
        })().catch((error) => {
          console.error(JSON.stringify({
            event: "weekly_pdf_generation_request_dispatch_failed",
            requestId: id,
            errorType: error instanceof Error ? error.name : "unknown",
          }));
        }));
      }
      if (request.method === "POST" && (
        path.startsWith("/api/v1/auth/register/")
        || path === "/api/v1/auth/login"
        || path === "/api/v1/auth/email-verification/resend"
        || path === "/api/v1/auth/password/forgot"
        || path === "/api/v1/auth/password/reset"
        || path === "/api/v1/auth/email-change/request"
        || path === "/api/v1/auth/password/change"
      )) {
        ctx.waitUntil(processOutbox(env).catch(() => {
          console.error(JSON.stringify({ event: "email_outbox_processing_failed", requestId: id }));
        }));
      }
      if (path.startsWith("/api/v1/") && response.status >= 400) {
        const retryAfter = response.headers.get("retry-after");
        const errorHeaders = retryAfter ? { "Retry-After": retryAfter } : undefined;
        const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
        if (response.status >= 500 && !isJson) {
          response = failure(id, response.status, "INTERNAL_ERROR", "Something went wrong. Please try again.", undefined, errorHeaders);
        } else if (!isJson) {
          response = failure(id, response.status, "REQUEST_FAILED", "The request could not be completed.", undefined, errorHeaders);
        }
      }
      return secureResponse(response, request, id, nonce);
    } catch (error) {
      if (error instanceof RequestError) {
        return secureResponse(failure(id, error.status, error.code, error.message, error.fields), request, id, nonce);
      }
      console.error(JSON.stringify({ event: "request_failed", requestId: id }));
      return secureResponse(failure(id, 500, "INTERNAL_ERROR", "Something went wrong. Please try again."), request, id, nonce);
    }
  },
};
