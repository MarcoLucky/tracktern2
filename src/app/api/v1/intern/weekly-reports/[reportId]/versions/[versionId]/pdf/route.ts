import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, RequestError } from "@/server/http";
import { getInternWeeklyReportPdf } from "@/server/accomplishments/weekly-service";

const pathSchema = z.object({ reportId: z.string().uuid(), versionId: z.string().uuid() }).strict();

export async function GET(request: Request, context: { params: Promise<{ reportId: string; versionId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const result = await getInternWeeklyReportPdf(
      { DB: env.DB, FILES: env.FILES },
      actor,
      parsed.data.reportId,
      parsed.data.versionId,
    );
    const safeName = result.originalName.replace(/[\r\n"]/g, "_");
    return new Response(result.bytes, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
