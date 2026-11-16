// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useApiRequest } from "../src/shared/use-api-request";
import { ApiError } from "../src/shared/api-client";

describe("shared request state", () => {
  it("prevents duplicate submissions while a request is pending", async () => {
    let finish!: (value: string) => void;
    const request = vi.fn(() => new Promise<string>((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useApiRequest<string>());
    let first!: Promise<string | undefined>;
    await act(async () => {
      first = result.current.run(request);
      await result.current.run(request);
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(true);
    await act(async () => { finish("done"); await first; });
    expect(result.current.pending).toBe(false);
  });

  it("makes recoverable API errors available to forms", async () => {
    const { result } = renderHook(() => useApiRequest<string>());
    await act(async () => {
      await result.current.run(async () => { throw new ApiError("Try again", 422, "id", { email: "Invalid" }); });
    });
    expect(result.current.error).toMatchObject({ message: "Try again", fields: { email: "Invalid" } });
    expect(result.current).toMatchObject({ formError: "Try again", fieldErrors: { email: "Invalid" }, requestId: "id" });
    expect(result.current.pending).toBe(false);
    act(() => result.current.clearError());
    expect(result.current.formError).toBeNull();
  });
});
