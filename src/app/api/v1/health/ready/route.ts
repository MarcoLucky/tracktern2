import { env } from "cloudflare:workers";
import { handleApi, RequestError, success } from "@/server/http";
import { validateEnvironment } from "@/server/environment";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, async () => {
    const token = env.HEALTH_CHECK_TOKEN;
    if (!token || request.headers.get("authorization") !== `Bearer ${token}`) {
      throw new RequestError(401, "UNAUTHORIZED", "A valid readiness token is required.");
    }

    if (validateEnvironment(env).length > 0) {
      throw new RequestError(503, "NOT_READY", "The application is not ready.");
    }

    try {
      const database = await env.DB.prepare("SELECT 1 AS healthy").first<{ healthy: number }>();
      if (database?.healthy !== 1) throw new Error("D1 readiness query returned an unexpected result.");
      await env.FILES.head("__tracktern_readiness_probe__");
    } catch {
      console.error(JSON.stringify({ event: "readiness_dependency_failed", requestId: request.headers.get("x-request-id") }));
      throw new RequestError(503, "NOT_READY", "The application is not ready.");
    }

    return success(request, { status: "ready", environment: env.APP_ENV });
  });
}
