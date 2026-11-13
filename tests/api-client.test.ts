import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../src/shared/api-client";

afterEach(() => vi.unstubAllGlobals());

describe("same-origin API client", () => {
  it("sends cookies and CSRF header and returns success data", async () => {
    vi.stubGlobal("window", { location: { origin: "https://tracktern.example" } });
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ success: true, data: { ok: true }, requestId: "r1" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/api/v1/example", { method: "POST", body: { value: 1 } })).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0][1].credentials).toBe("same-origin");
    expect(fetchMock.mock.calls[0][1].headers.get("x-tracktern-request")).toBe("1");
    await expect(apiRequest("https://other.example/api/v1/example")).rejects.toThrow("same-origin");
  });

  it("maps validation and network errors without displaying raw server failures", async () => {
    vi.stubGlobal("window", { location: { origin: "https://tracktern.example" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({
      success: false, requestId: "r2", error: { message: "secret", fields: { email: "Invalid email" } },
    }, { status: 422 })).mockResolvedValueOnce(Response.json({
      success: false, requestId: "r3", error: { message: "SQL details" },
    }, { status: 500 })).mockRejectedValueOnce(new Error("network details")));
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({
      status: 422, requestId: "r2", fields: { email: "Invalid email" },
      message: "Please check your information and try again.",
    });
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({
      message: "Something went wrong. Please try again.",
    });
    await expect(apiRequest("/api/v1/example")).rejects.toMatchObject({ status: 0 });
  });
});
