import { describe, expect, it } from "vitest";
import { failure, parseJson, RequestError, success } from "../src/server/http";
import { checkMutation, secureResponse } from "../src/server/security";

describe("request boundary", () => {
  const url = "https://tracktern.example/api/v1/example";
  const mutation = (headers: Record<string, string>) => new Request(url, { method: "POST", headers });

  it("requires a matching origin or referer and the CSRF request header for mutations", () => {
    expect(checkMutation(mutation({ origin: "https://other.example", "x-tracktern-request": "1" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ origin: "https://tracktern.example" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ "x-tracktern-request": "1" }), "id")?.status).toBe(403);
    expect(checkMutation(mutation({ origin: "https://tracktern.example", "x-tracktern-request": "1" }), "id")).toBeNull();
    expect(checkMutation(mutation({ referer: "https://tracktern.example/form", "x-tracktern-request": "1" }), "id")).toBeNull();
    expect(checkMutation(new Request(url), "id")).toBeNull();
  });

  it("sets browser protections and adds HSTS only for HTTPS", () => {
    const secured = secureResponse(new Response("ok"), new Request(url), "request-1", "nonce");
    expect(secured.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(secured.headers.get("x-frame-options")).toBe("DENY");
    expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
    expect(secured.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(secured.headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(secured.headers.get("x-request-id")).toBe("request-1");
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
    await expect(parseJson(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }), (value) => value))
      .rejects.toMatchObject({ status: 400 });
    await expect(parseJson(new Request(url, { method: "POST", headers: { "content-type": "application/json-extra" }, body: "{}" }), (value) => value))
      .rejects.toBeInstanceOf(RequestError);
  });
});
