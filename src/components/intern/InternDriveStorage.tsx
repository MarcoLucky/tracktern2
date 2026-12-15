"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { DriveSettings, type DriveStatus } from "./DriveSettings";

function callbackMessage(result: string) {
  switch (result) {
    case "connected": return "Google Drive connected.";
    case "connected-quota-unknown": return "Google Drive connected, but its storage quota could not be verified.";
    case "switched": return "Google Drive account switched. Existing images remain linked to the previous account.";
    case "switched-quota-unknown": return "Google Drive account switched, but its storage quota could not be verified.";
    case "DRIVE_STORAGE_FULL": return "This Google account is out of storage and was not connected. Choose an account with available space.";
    case "DRIVE_ACCOUNT_CHANGED": return "Use Switch Google account to connect a different account.";
    default: return "Google Drive connection was unsuccessful. Check your consent and try again.";
  }
}

export function InternDriveStorage() {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [storageFull, setStorageFull] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setStatus((await apiRequest<DriveStatus>("/api/v1/intern/drive")).data);
    } catch (error) {
      setStatus(null);
      setMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to load Google Drive status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("drive");
    if (result) {
      setMessage(callbackMessage(result));
      if (result === "DRIVE_STORAGE_FULL") setStorageFull(true);
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("drive");
      window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  async function connect(switchAccount = false) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiRequest<{ url: string }>("/api/v1/intern/drive", { method: "POST", body: { switchAccount } });
      window.location.assign(response.data.url);
    } catch (error) {
      if (error instanceof ApiError && error.code === "DRIVE_STORAGE_FULL") setStorageFull(true);
      setMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to update Google Drive.");
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect Google Drive? Existing daily images may need reconnection before future reports can be generated. Submitted PDFs remain available.")) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await apiRequest<{ revoked: boolean }>("/api/v1/intern/drive", { method: "DELETE" });
      await refresh();
      setMessage(result.data.revoked ? "Google Drive disconnected." : "Disconnected locally. Remove the app under your Google Account’s third-party connections.");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to disconnect Google Drive.");
    } finally {
      setBusy(false);
    }
  }

  return <DriveSettings
    status={status}
    loading={loading}
    busy={busy}
    message={message}
    storageFull={storageFull}
    onConnect={() => void connect()}
    onReconnect={() => void connect()}
    onSwitch={() => void connect(true)}
    onDisconnect={() => void disconnect()}
    onRefresh={() => { setMessage(""); void refresh(); }}
  />;
}
