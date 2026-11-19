import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError } from "@/server/http";
import { downloadFile } from "@/server/files/service";

const pathSchema = z.object({ fileId: z.string().uuid() }).strict();

export async function GET(request: Request, context: { params: Promise<{ fileId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const params = new URL(request.url).searchParams;
    if (params.getAll("inline").length > 1 || (params.has("inline") && !["0", "1"].includes(params.get("inline") ?? ""))) {
      throw new RequestError(400, "INVALID_QUERY", "Please provide valid query parameters.");
    }
    return downloadFile(actor, env, parsed.data.fileId, params.get("inline") === "1");
  });
}
