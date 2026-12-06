import { RequestError } from "./http";

async function privateKey(scope: string, address: string): Promise<string> {
  const value = new TextEncoder().encode(`${scope}:${address}`);
  const digest = await crypto.subtle.digest("SHA-256", value);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function enforceRateLimit(
  request: Request,
  limiter: RateLimit,
  scope: string,
  subjectId?: string,
): Promise<void> {
  const partition = subjectId
    ? `subject:${subjectId}`
    : `ip:${request.headers.get("cf-connecting-ip") ?? "local"}`;
  const key = await privateKey(scope, partition);
  const result = await limiter.limit({ key });
  if (!result.success) {
    throw new RequestError(
      429,
      "RATE_LIMITED",
      "Too many requests. Please try again later.",
      undefined,
      { "Retry-After": "60" },
    );
  }
}
