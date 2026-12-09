// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DriveSettings, type DriveStatus } from "../src/components/intern/DriveSettings";

afterEach(cleanup);

function renderDriveSettings(status: DriveStatus) {
  return render(
    <DriveSettings
      status={status}
      loading={false}
      busy={false}
      message=""
      storageFull={false}
      onConnect={vi.fn()}
      onReconnect={vi.fn()}
      onSwitch={vi.fn()}
      onDisconnect={vi.fn()}
      onRefresh={vi.fn()}
    />,
  );
}

it("offers connect only when the intern has no connected Drive account", () => {
  renderDriveSettings({
    enabled: true,
    email: null,
    connected: false,
    reconnect: false,
    previousAccounts: 0,
  });

  expect(screen.getByRole("button", { name: "Connect Google Drive" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Switch Google account" })).toBeNull();
});

it("offers account switching instead of connect while Drive is connected", () => {
  renderDriveSettings({
    enabled: true,
    email: "intern@example.invalid",
    connected: true,
    reconnect: false,
    previousAccounts: 1,
  });

  expect(screen.queryByRole("button", { name: "Connect Google Drive" })).toBeNull();
  expect(screen.getByRole("button", { name: "Switch Google account" })).toBeTruthy();
});
