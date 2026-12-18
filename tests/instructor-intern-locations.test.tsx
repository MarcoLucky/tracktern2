// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InstructorInternLocations } from "../src/components/instructor/InstructorInternLocations";

vi.mock("@/components/shared/LocationMap", () => ({
  LocationMap: ({ focusedPoint }: { focusedPoint?: { label?: string } | null }) => (
    <div data-testid="saved-location-map" data-focused={focusedPoint?.label ?? ""} />
  ),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("lets an Instructor focus a saved location without displaying coordinates", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    success: true,
    requestId: "test-request",
    data: { slots: [{
      id: "slot-a", label: "Office", radiusM: 10, active: true,
      pin: { id: "pin-a", companyName: "Sample Company", latitude: 10.123456, longitude: 20.654321, createdAt: "2026-12-01" },
    }] },
  })));

  render(<InstructorInternLocations classroomId="class-a" membershipId="membership-a" internName="Test Intern" canManage={false} onClose={() => {}} />);
  const location = await screen.findByRole("button", { name: "Show Office at Sample Company on map" });
  expect(screen.getByTestId("saved-location-map").getAttribute("data-focused")).toBe("");
  fireEvent.click(location);
  expect(screen.getByTestId("saved-location-map").getAttribute("data-focused")).toBe("Sample Company");
  expect(screen.queryByText(/10\.123456|20\.654321/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Reset location" })).toBeNull();
});
