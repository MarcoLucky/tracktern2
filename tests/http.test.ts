import { describe, expect, it } from "vitest";
import { failure, handleApi, parseJson, parsePath, parseQuery, RequestError, success } from "../src/server/http";
import { checkMutation, secureResponse } from "../src/server/security";
import { z } from "zod";

describe("request boundary", () => {
  const url = "https://tracktern.example/api/v1/example";
  const mutation = (headers: Record<string, string>) => new Request(url, { method: "POST", headers });

  it("requires a matching origin or referer and the CSRF request header for mutations", () => {
    expect(checkMutation(mutation({ origin: "https://other.example", "x-tracktern-request": "1" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ origin: "https://tracktern.example" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ "x-tracktern-request": "1" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ origin: "https://tracktern.example", "x-tracktern-request": "1" }), "id")).toBeNull();
    expect(checkMutation(mutation({ referer: "https://tracktern.example/form", "x-tracktern-request": "1" }), "id")).toBeNull();
    expect(checkMutation(new Request(url, { headers: { origin: "https://other.example" } }), "id")?.status).toBe(403);
    expect(checkMutation(new Request(url), "id")).toBeNull();
  });

  it("allows only same-origin preflights and the supported methods and headers", async () => {
    const allowed = checkMutation(new Request(url, {
      method: "OPTIONS",
      headers: {
        origin: "https://tracktern.example",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type, x-tracktern-request",
      },
    }), "id");
    expect(allowed?.status).toBe(204);
    expect(allowed?.headers.get("access-control-allow-origin")).toBe("https://tracktern.example");
    expect(allowed?.headers.get("access-control-allow-origin")).not.toBe("*");

    expect(checkMutation(new Request(url, {
      method: "OPTIONS",
      headers: { origin: "https://other.example", "access-control-request-method": "POST" },
    }), "id")?.status).toBe(403);
    expect(checkMutation(new Request(url, {
      method: "OPTIONS",
      headers: {
        origin: "https://tracktern.example",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization",
      },
    }), "id")?.status).toBe(403);
  });

  it("allows only the Google top-level OAuth callback navigation across origins", () => {
    const callback = "https://tracktern.example/api/v1/auth/google/callback";
    expect(checkMutation(new Request(callback, {
      headers: { referer: "https://accounts.google.com/" },
    }), "id")).toBeNull();
    expect(checkMutation(new Request(callback, {
      headers: { referer: "https://attacker.example/" },
    }), "id")?.status).toBe(403);
    expect(checkMutation(new Request(callback, {
      method: "POST",
      headers: { origin: "https://accounts.google.com" },
    }), "id")?.status).toBe(403);
  });

  it("sets browser protections and adds HSTS only for HTTPS", () => {
    const secured = secureResponse(new Response("ok"), new Request(url), "request-1", "nonce");
    expect(secured.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(secured.headers.get("x-frame-options")).toBe("DENY");
    expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
    expect(secured.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(secured.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(secured.headers.get("x-request-id")).toBe("request-1");
    expect(secured.headers.get("cache-control")).toBe("no-store");
    expect(secureResponse(new Response(null, { headers: { "content-security-policy": "old" } }), new Request(url), "id", "n")
      .headers.get("content-security-policy")).toBe("old");
    const inlinePreview = secureResponse(
      new Response(null, {
        headers: {
          "content-disposition": "inline; filename=\"preview.pdf\"",
          "content-type": "application/pdf",
        },
      }),
      new Request("https://tracktern.example/api/v1/files/123e4567-e89b-12d3-a456-426614174000/download?inline=1"),
      "preview-request",
      "nonce",
    );
    expect(inlinePreview.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(secureResponse(
      new Response(null, { headers: { "content-disposition": "inline; filename=\"preview.pdf\"", "content-type": "application/pdf" } }),
      new Request("https://tracktern.example/api/v1/files/123e4567-e89b-12d3-a456-426614174000/download"),
      "download-request",
      "nonce",
    ).headers.get("x-frame-options")).toBe("DENY");
    expect(secureResponse(new Response(), new Request("http://localhost/"), "id", "nonce").headers.has("strict-transport-security")).toBe(false);
  });

  it("preserves secure HttpOnly cookie headers", () => {
    const cookie = "session=opaque; Path=/; HttpOnly; Secure; SameSite=Lax";
    const response = secureResponse(
      new Response(null, { headers: { "set-cookie": cookie } }),
      new Request(url),
      "request-1",
      "nonce",
    );
    expect(response.headers.get("set-cookie")).toBe(cookie);
  });

  it("produces consistent envelopes and rejects invalid JSON", async () => {
    const request = new Request(url, { headers: { "x-request-id": "request-1" } });
    expect(await success(request, { value: 1 }).json()).toEqual({ success: true, data: { value: 1 }, requestId: "request-1" });
    expect(await failure("request-1", 422, "INVALID", "Invalid input", { email: "Invalid email" }).json())
      .toEqual({ success: false, error: { code: "INVALID", message: "Invalid input", fields: { email: "Invalid email" } }, requestId: "request-1" });
    const schema = z.object({ email: z.string().email("Enter a valid email address.") }).strict();
    await expect(parseJson(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }), schema))
      .rejects.toMatchObject({ status: 400 });
    await expect(parseJson(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), schema))
      .rejects.toMatchObject({ status: 422, code: "VALIDATION_FAILED", fields: { email: expect.any(String) } });
    await expect(parseJson(new Request(url, { method: "POST", headers: { "content-type": "application/json-extra" }, body: "{}" }), schema))
      .rejects.toBeInstanceOf(RequestError);
  });

  it("validates query and path values and redacts unexpected errors", async () => {
    const querySchema = z.object({ page: z.coerce.number().int().positive() }).strict();
    const pathSchema = z.object({ id: z.string().uuid() }).strict();
    expect(parseQuery(new Request(`${url}?page=2`), querySchema)).toEqual({ page: 2 });
    expect(() => parseQuery(new Request(`${url}?page=2&page=3`), querySchema)).toThrowError(RequestError);
    expect(() => parsePath({ id: "invalid" }, pathSchema)).toThrowError(RequestError);

    const originalError = console.error;
    const logged: string[] = [];
    console.error = (message?: unknown) => { logged.push(String(message)); };
    try {
      const request = new Request(url, { headers: { "x-request-id": "redacted-id" } });
      const response = await handleApi(request, async () => { throw new Error("password OTP secret SQL"); });
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
      });
      expect(logged.join(" ")).toContain("redacted-id");
      expect(logged.join(" ")).not.toContain("password OTP secret SQL");
    } finally {
      console.error = originalError;
    }
  });

  it("maps authorization, conflict, and rate-limit errors to stable envelopes", async () => {
    const cases = [
      [401, "UNAUTHENTICATED"],
      [403, "FORBIDDEN"],
      [404, "NOT_FOUND"],
      [409, "CONFLICT"],
      [429, "RATE_LIMITED"],
    ] as const;
    for (const [status, code] of cases) {
      const request = new Request(url, { headers: { "x-request-id": `request-${status}` } });
      const response = await handleApi(request, async () => {
        throw new RequestError(status, code, "A safe public message.", undefined, status === 429 ? { "Retry-After": "60" } : undefined);
      });
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code, message: "A safe public message." },
        requestId: `request-${status}`,
      });
      if (status === 429) expect(response.headers.get("retry-after")).toBe("60");
    }
  });
});
