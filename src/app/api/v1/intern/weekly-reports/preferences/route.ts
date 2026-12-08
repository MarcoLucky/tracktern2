import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, requestId, success } from "@/server/http";
import { getInternWeeklyAutoSubmit, updateInternWeeklyAutoSubmit } from "@/server/accomplishments/weekly-service";

const bodySchema = z.object({ weeklyAutoSubmitEnabled: z.boolean() }).strict();

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await getInternWeeklyAutoSubmit(env.DB, actor));
  });
}

export async function PUT(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, bodySchema);
    return success(request, await updateInternWeeklyAutoSubmit(
      env.DB,
      actor,
      input.weeklyAutoSubmitEnabled,
      requestId(request),
    ));
  });
}
