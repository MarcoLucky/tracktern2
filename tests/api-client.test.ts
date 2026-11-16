import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../src/shared/api-client";

afterEach(() => vi.unstubAllGlobals());

describe("same-origin API client", () => {
  it("sends cookies and CSRF header and returns success data", async () => {
    vi.stubGlobal("window", { location: { origin: "https://tracktern.example" } });
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      success: true,
      data: { ok: true },
      requestId: "r1",
      meta: { pagination: { page: 1, pageSize: 10, total: 15, totalPages: 2 } },
    }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/api/v1/example", { method: "POST", body: { value: 1 } })).resolves.toEqual({
      success: true,
      data: { ok: true },
      requestId: "r1",
      meta: { pagination: { page: 1, pageSize: 10, total: 15, totalPages: 2 } },
    });
    expect(fetchMock.mock.calls[0][1].credentials).toBe("same-origin");
    expect(fetchMock.mock.calls[0][1].headers.get("x-tracktern-request")).toBe("1");
    await expect(apiRequest("https://other.example/api/v1/example")).rejects.toThrow("same-origin");
  });

  it("maps validation and network errors without displaying raw server failures", async () => {
    vi.stubGlobal("window", { location: { origin: "https://tracktern.example" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({
      success: false, requestId: "r2", error: { code: "VALIDATION_FAILED", message: "secret", fields: { email: "Invalid email" } },
    }, { status: 422 })).mockResolvedValueOnce(Response.json({
      success: false, requestId: "r4", error: { code: "RATE_LIMITED", message: "raw internal detail" },
    }, { status: 429, headers: { "Retry-After": "30" } })).mockResolvedValueOnce(Response.json({
      success: false, requestId: "r5", error: { code: "INTERNAL_ERROR", message: "SQL details" },
    }, { status: 500 })).mockRejectedValueOnce(new Error("network details")));
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({
      status: 422, requestId: "r2", fields: { email: "Invalid email" },
      message: "Please check your information and try again.", code: "VALIDATION_FAILED",
    });
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({
      status: 429, requestId: "r4", code: "RATE_LIMITED", retryAfterSeconds: 30,
      message: "Too many requests. Please try again later.",
    });
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({
      message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR",
    });
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({ status: 0 });
  });
});
