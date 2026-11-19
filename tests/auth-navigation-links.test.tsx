// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LoginForm } from "../src/components/auth/LoginForm";
import { RegistrationForm } from "../src/components/auth/RegistrationForm";

afterEach(cleanup);

describe("auth recovery links", () => {
  it("right-aligns the forgot-password link on login", () => {
    render(<LoginForm />);
    const link = screen.getByRole("link", { name: "Forgot password?" });

    expect(link.getAttribute("href")).toBe("/forgot-password");
    expect(link.parentElement?.className).toContain("text-right");
  });

  it("links from registration to password recovery", () => {
    render(<RegistrationForm />);

    expect(screen.getByRole("link", { name: "Click Here" }).getAttribute("href")).toBe("/forgot-password");
  });
});
