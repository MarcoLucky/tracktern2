// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecoveryFlow } from "../src/components/auth/RecoveryFlow";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("recovery flow", () => {
  it("requests and verifies a code before presenting password validation", async () => {
    const fetch = vi.fn(async () => Response.json({ success: true, data: { requested: true }, requestId: "test" }));
    vi.stubGlobal("fetch", fetch);
    render(<RecoveryFlow mode="recovery" />);
    fireEvent.change(screen.getByLabelText(/^Email address/), { target: { value: "intern@example.invalid" } });
    fireEvent.click(screen.getByRole("button", { name: "Request code" }));
    await screen.findByText(/If the account is eligible/);
    expect((screen.getByRole("button", { name: /Request another code in/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Verification code/), { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await screen.findByLabelText(/^New password/);
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: "a long enough password" } });
    fireEvent.change(screen.getByLabelText(/^Confirm password/), { target: { value: "another long password" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByText("Passwords do not match.")).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("shows a retryable connection error without claiming an email was sent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network unavailable"); }));
    render(<RecoveryFlow mode="recovery" />);
    fireEvent.change(screen.getByLabelText(/^Email address/), { target: { value: "any@example.invalid" } });
    fireEvent.click(screen.getByRole("button", { name: "Request code" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to connect"));
    expect(screen.queryByText(/If the account is eligible/)).toBeNull();
    expect(screen.getByRole("button", { name: "Request code" })).toBeTruthy();
  });

  it("verifies registration with only a code and resends without an email field", async () => {
    const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ success: true, data: {}, requestId: "test" }))
      .mockResolvedValueOnce(Response.json({
        success: false, error: { code: "OTP_INVALID" }, requestId: "test",
      }, { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    render(<RecoveryFlow mode="verification" />);
    expect(screen.queryByLabelText(/^Email address/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Verification code/), { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
    await screen.findByRole("button", { name: /Request another code in/ });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][1]?.body).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await screen.findByText(/incorrect or expired/);
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual({ code: "12345678" });
  });
});
