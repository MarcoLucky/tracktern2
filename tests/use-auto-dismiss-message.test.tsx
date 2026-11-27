// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTO_DISMISS_MESSAGE_DURATION_MS, useAutoDismissMessage } from "../src/shared/use-auto-dismiss-message";

function MessageHarness({ initialMessage = "" }: { initialMessage?: string }) {
  const [message, setMessage] = useAutoDismissMessage(initialMessage);
  return (
    <>
      <button type="button" onClick={() => setMessage("Requirement updated.")}>Show message</button>
      {message && <p role="status">{message}</p>}
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useAutoDismissMessage", () => {
  it("clears action messages after 1.5 seconds", () => {
    vi.useFakeTimers();
    render(<MessageHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Show message" }));
    expect(screen.getByRole("status").textContent).toBe("Requirement updated.");

    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MESSAGE_DURATION_MS - 1));
    expect(screen.getByRole("status").textContent).toBe("Requirement updated.");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not auto-dismiss initial persistent guidance", () => {
    vi.useFakeTimers();
    render(<MessageHarness initialMessage="Enter the code from your email." />);
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MESSAGE_DURATION_MS * 2));
    expect(screen.getByRole("status").textContent).toBe("Enter the code from your email.");
  });
});
