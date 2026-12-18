import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { generateInternMonthlyDtrPdf } from "@/server/attendance/monthly-dtr";
import { handleApi, parseQuery } from "@/server/http";
import { formatMonthlyDtrFileName } from "@/shared/date-format";

const querySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
}).strict();

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { month } = parseQuery(request, querySchema);
    const bytes = await generateInternMonthlyDtrPdf(env, actor, month);
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    return new Response(body, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${formatMonthlyDtrFileName(month)}"`,
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
