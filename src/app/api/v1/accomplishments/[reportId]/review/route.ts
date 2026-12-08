import { failure, requestId } from "@/server/http";

export async function POST(request: Request) {
  return failure(
    requestId(request),
    410,
    "DAILY_SUBMISSION_RETIRED",
    "Daily accomplishments are private. Only weekly reports can be reviewed.",
  );
}
