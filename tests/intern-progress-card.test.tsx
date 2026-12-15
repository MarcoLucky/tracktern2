// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InternProgressCard } from "../src/components/intern/InternProgressCard";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function response(data: Record<string, unknown>) {
  return Response.json({ success: true, data, requestId: "request-1" });
}

describe("Intern dashboard hours", () => {
  it("shows zero hours without an active classroom and refreshes after attendance changes", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ classroom: null, targetMinutes: 0, targetHours: "0.00",
        renderedHours: "0.00", remainingHours: "0.00", progressPercent: 0 }))
      .mockResolvedValueOnce(response({ classroom: { id: "class-1", name: "Class A" }, targetMinutes: 600,
        targetHours: "10.00", renderedHours: "2.00", remainingHours: "8.00", progressPercent: 20 }));
    vi.stubGlobal("fetch", fetch);
    render(<InternProgressCard />);
    expect(await screen.findByText("No active classroom")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
    expect(screen.queryByRole("button", { name: /Download DTR PDF/ })).toBeNull();
    await act(async () => { window.dispatchEvent(new Event("tracktern:attendance-changed")); });
    await waitFor(() => expect(screen.getByText("Class A")).toBeTruthy());
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("20");
    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/api/v1/intern/progress" }), expect.any(Object));
  });
});
