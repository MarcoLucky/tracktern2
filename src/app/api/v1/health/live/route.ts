import { success } from "@/server/http";

export function GET(request: Request) {
  return success(request, { status: "live" });
}
