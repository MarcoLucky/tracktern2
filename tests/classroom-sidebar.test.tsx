// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClassroomNavigationProvider, useClassroomNavigation } from "../src/components/shared/ClassroomNavigationContext";
import { PortalSidebar } from "../src/components/shared/PortalSidebar";

vi.mock("../src/components/shared/BrandLogo", () => ({ BrandLogo: () => <span>TernSkool</span> }));
vi.mock("../src/components/auth/LogoutButton", () => ({ LogoutButton: () => <button type="button">Log out</button> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/intern/my-class" }));

afterEach(cleanup);

function OpenClassroom({ title }: { title?: string }) {
  const { setNavigation } = useClassroomNavigation();
  return <button type="button" onClick={() => setNavigation({
    title,
    items: [{ id: "interns", label: "Interns" }, { id: "requirements", label: "Requirements" }],
    activeId: "interns",
    onSelect: (id) => setNavigation({
      title: "Class A",
      items: [{ id: "interns", label: "Interns" }, { id: "requirements", label: "Requirements" }],
      activeId: id,
      onSelect: () => undefined,
      onBack: () => setNavigation(null),
    }),
    onBack: () => setNavigation(null),
  })}>Open classroom</button>;
}

describe("classroom sidebar", () => {
  for (const role of ["Intern", "Instructor"] as const) {
    it(`replaces ${role} portal links while a classroom is open`, () => {
      render(<ClassroomNavigationProvider><PortalSidebar role={role} /><OpenClassroom title="Class A" /></ClassroomNavigationProvider>);
      const sidebar = screen.getByLabelText(`${role} sidebar`);
      expect(within(sidebar).getByText(role === "Intern" ? "Dashboard" : "Classrooms")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Open classroom" }));
      expect(within(sidebar).getByText("Class A")).toBeTruthy();
      expect(within(sidebar).getByRole("button", { name: "Requirements" })).toBeTruthy();
      expect(within(sidebar).queryByText("Dashboard")).toBeNull();
      expect(within(sidebar).queryByText("Classrooms")).toBeNull();

      fireEvent.click(within(sidebar).getByRole("button", { name: "Back to classrooms" }));
      expect(within(sidebar).queryByRole("button", { name: "Requirements" })).toBeNull();
    });
  }

  it("omits the classroom title when it is not provided", () => {
    render(<ClassroomNavigationProvider><PortalSidebar role="Intern" /><OpenClassroom title={undefined} /></ClassroomNavigationProvider>);

    fireEvent.click(screen.getByRole("button", { name: "Open classroom" }));

    const sidebar = screen.getByLabelText("Intern sidebar");
    expect(within(sidebar).getByRole("button", { name: "Back to classrooms" })).toBeTruthy();
    expect(within(sidebar).queryByText("Class A")).toBeNull();
    expect(within(sidebar).getByRole("button", { name: "Requirements" })).toBeTruthy();
  });
});
