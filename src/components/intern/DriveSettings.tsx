"use client";

import { Alert, Card } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";

export type DriveStatus = {
  enabled: boolean;
  email: string | null;
  connected: boolean;
  reconnect: boolean;
  previousAccounts: number;
};

type Props = {
  status: DriveStatus | null;
  loading: boolean;
  busy: boolean;
  message: string;
  storageFull: boolean;
  onConnect: () => void;
  onReconnect: () => void;
  onSwitch: () => void;
  onDisconnect: () => void;
  onRefresh: () => void;
};

export function DriveSettings({
  status,
  loading,
  busy,
  message,
  storageFull,
  onConnect,
  onReconnect,
  onSwitch,
  onDisconnect,
  onRefresh,
}: Props) {
  if (status && !status.enabled && !status.email && !message) return null;

  return (
    <Card role="region" aria-label="Google Drive storage" className="space-y-3 p-5">
      <h2 className="ui-heading-3 text-slate-950">Google Drive storage</h2>
      {loading && <p role="status" className="text-sm text-slate-600">Checking Google Drive connection…</p>}
      {!loading && status && (
        <p>
          {status.reconnect
            ? status.email
              ? `Reconnect ${status.email} to use its files.`
              : "Reconnect the previously linked Google account to use its files."
            : status.connected
              ? `Connected to ${status.email}.`
              : "Connect Google Drive to add daily accomplishment images and submit weekly reports."}
        </p>
      )}
      {status?.connected && (
        <p className="text-sm text-slate-600">
          New images use this account. Images stored in previous linked accounts remain available there; submitted PDFs are archived by TernSkool.
        </p>
      )}
      {Boolean(status?.previousAccounts) && (
        <p className="text-sm text-slate-600">Previously linked accounts remain connected for their existing images.</p>
      )}
      {storageFull && (
        <Alert error>
          <p>Google Drive reported that this account is out of storage. Switch accounts to continue uploading; existing images stay linked to their original account.</p>
        </Alert>
      )}
      {message && <p role="status" className="text-sm">{message}</p>}
      {status?.enabled && !status.connected && !status.reconnect && !status.email && (
        <Button type="button" disabled={busy} onClick={onConnect}>Connect Google Drive</Button>
      )}
      {status?.enabled && status.reconnect && (
        <Button type="button" disabled={busy} onClick={onReconnect}>Reconnect Google Drive</Button>
      )}
      {status?.enabled && status.connected && (
        <Button type="button" disabled={busy} onClick={onSwitch}>Switch Google account</Button>
      )}
      {(status?.connected || status?.email) && (
        <Button type="button" variant="secondary" disabled={busy} onClick={onDisconnect}>Disconnect Google Drive</Button>
      )}
      {!status && !loading && (
        <Button type="button" variant="secondary" disabled={busy} onClick={onRefresh}>Retry connection status</Button>
      )}
      {status && !status.enabled && !status.connected && !status.reconnect && (
        <p className="text-sm text-slate-600">New Google Drive connections are paused. Try again later.</p>
      )}
    </Card>
  );
}
