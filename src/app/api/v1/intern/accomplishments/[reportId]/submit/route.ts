import { failure, requestId } from "@/server/http";

export async function POST(request: Request) {
  return failure(
    requestId(request),
    410,
    "DAILY_SUBMISSION_RETIRED",
    "Daily accomplishments are saved privately and cannot be submitted separately.",
  );
}
