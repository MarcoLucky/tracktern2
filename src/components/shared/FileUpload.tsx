"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type MouseEventHandler, type ReactNode } from "react";
import { apiRequest, ApiError } from "@/shared/api-client";
import { FILE_POLICIES, type FileMetadataDto, type FilePurpose, type FileUploadIntentDto } from "@/shared/files";
import { prepareReportImage } from "@/components/intern/prepareReportImage";
import { Button } from "./button";

type UploadState = "queued" | "uploading" | "confirming" | "error" | "cancelled";
interface PendingFile {
  id: string;
  file: File;
  status: UploadState;
  progress: number;
  message?: string;
  intentId?: string;
  contentUploaded?: boolean;
  retryable?: boolean;
  xhr?: XMLHttpRequest;
  controller?: AbortController;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function errorMessage(value: unknown): string {
  if (value instanceof ApiError) {
    const message = value.serverMessage ?? value.message;
    return value.requestId ? `${message} Reference: ${value.requestId}` : message;
  }
  return "The file could not be uploaded. Please retry.";
}

function xhrUpload(
  url: string,
  file: File,
  onProgress: (value: number) => void,
): { promise: Promise<void>; xhr: XMLHttpRequest } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<void>((resolve, reject) => {
    xhr.open("PUT", url);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-TernSkool-Request", "1");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      const body = xhr.response as { success?: unknown; error?: { code?: unknown; message?: unknown } } | null;
      if (xhr.status >= 200 && xhr.status < 300 && body?.success === true) resolve();
      else reject(new ApiError(
        typeof body?.error?.message === "string" ? body.error.message : "The file could not be uploaded. Please retry.",
        xhr.status,
        xhr.getResponseHeader("x-request-id"),
        {},
        typeof body?.error?.code === "string" ? body.error.code : "REQUEST_FAILED",
      ));
    };
    xhr.onerror = () => reject(new ApiError("Unable to connect. Check your connection and try again.", 0, null));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    xhr.send(file);
  });
  return { promise, xhr };
}

export function PrivateFileLink({
  file,
  inline = false,
  onClick,
  className,
  children,
}: {
  file: FileMetadataDto;
  inline?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  className?: string;
  children?: ReactNode;
}) {
  const query = inline ? "?inline=1" : "";
  return (
    <a
      className={className ?? "block min-w-0 max-w-full break-words [overflow-wrap:anywhere] font-medium text-blue-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-700"}
      href={`/api/v1/files/${encodeURIComponent(file.id)}/download${query}`}
      download={inline ? undefined : file.originalName}
      onClick={onClick}
    >
      {children ?? file.originalName}
    </a>
  );
}

export function FileUpload({
  purpose,
  parentId,
  value,
  onChange,
  showFileName = true,
  showUploadedFiles = true,
  replaceExisting = false,
  driveImages = false,
  disabled = false,
  deleteOnRemove = true,
  onBusyChange,
  onDriveStorageFull,
  onBeforeSelect,
}: {
  purpose: FilePurpose;
  parentId?: string;
  value: FileMetadataDto[];
  onChange: (files: FileMetadataDto[]) => void;
  showFileName?: boolean;
  showUploadedFiles?: boolean;
  replaceExisting?: boolean;
  driveImages?: boolean;
  disabled?: boolean;
  deleteOnRemove?: boolean | ((file: FileMetadataDto) => boolean);
  onBusyChange?: (busy: boolean) => void;
  onDriveStorageFull?: () => void;
  onBeforeSelect?: () => boolean;
}) {
  const inputId = useId();
  const policy = FILE_POLICIES[purpose];
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const xhrs = useRef(new Map<string, XMLHttpRequest>());
  const controllers = useRef(new Map<string, AbortController>());
  const valueRef = useRef(value);
  valueRef.current = value;
  const count = (replaceExisting ? 0 : value.length) + pending.filter((item) => item.status !== "error" && item.status !== "cancelled").length;
  const full = count >= policy.maxFiles;

  useEffect(() => {
    onBusyChange?.(pending.some((item) => item.status === "queued" || item.status === "uploading" || item.status === "confirming"));
  }, [onBusyChange, pending]);

  function updatePending(id: string, update: Partial<PendingFile>) {
    setPending((current) => current.map((item) => item.id === id ? { ...item, ...update } : item));
  }

  async function uploadFile(item: PendingFile) {
    const controller = new AbortController();
    controllers.current.set(item.id, controller);
    const state = { ...item, status: "uploading" as const, progress: 0, message: undefined, controller };
    updatePending(item.id, state);
    let intentId = item.intentId;
    let contentUploaded = item.contentUploaded ?? false;
    try {
      if (!contentUploaded) {
        if (intentId && !driveImages) await apiRequest(`/api/v1/files/upload-intents/${encodeURIComponent(intentId)}`, { method: "DELETE" }).catch(() => undefined);
        const intent = intentId && driveImages ? { data: { id: intentId, uploadUrl: "/api/v1/files/upload-intents/" + encodeURIComponent(intentId) + "/content" } } : await apiRequest<FileUploadIntentDto>("/api/v1/files/upload-intents", {
          method: "POST",
          signal: controller.signal,
          body: {
            purpose,
            ...(parentId ? { parentId } : {}),
            originalName: item.file.name,
            mimeType: item.file.type || "application/octet-stream",
            sizeBytes: item.file.size,
          },
        });
        intentId = intent.data.id;
        updatePending(item.id, { intentId });
        if (controller.signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
        const upload = xhrUpload(intent.data.uploadUrl, item.file, (progress) => updatePending(item.id, { progress }));
        xhrs.current.set(item.id, upload.xhr);
        updatePending(item.id, { xhr: upload.xhr, intentId });
        await upload.promise;
        xhrs.current.delete(item.id);
        contentUploaded = true;
        updatePending(item.id, { status: "confirming", progress: 100, contentUploaded: true, xhr: undefined });
      }
      if (!intentId) throw new Error("Upload intent is unavailable.");
      const completed = await apiRequest<FileMetadataDto>("/api/v1/files/complete", {
        method: "POST",
        body: { uploadIntentId: intentId },
        signal: controller.signal,
      });
      controllers.current.delete(item.id);
      const next = replaceExisting ? [completed.data] : [...valueRef.current, completed.data];
      valueRef.current = next;
      onChange(next);
      setPending((current) => current.filter((pendingItem) => pendingItem.id !== item.id));
    } catch (error) {
      controllers.current.delete(item.id);
      xhrs.current.delete(item.id);
      if (error instanceof DOMException && error.name === "AbortError") {
        if (intentId) await apiRequest(`/api/v1/files/upload-intents/${encodeURIComponent(intentId)}`, { method: "DELETE" }).catch(() => undefined);
        updatePending(item.id, { status: "cancelled", message: "Upload cancelled." });
        return;
      }
      if (error instanceof ApiError && error.code === "DRIVE_STORAGE_FULL") onDriveStorageFull?.();
      updatePending(item.id, { status: "error", message: errorMessage(error), xhr: undefined, intentId: error instanceof ApiError && error.status === 410 ? undefined : intentId, contentUploaded: error instanceof ApiError && error.status === 410 ? false : contentUploaded });
    }
  }

  async function cancelUpload(item: PendingFile) {
    controllers.current.get(item.id)?.abort();
    xhrs.current.get(item.id)?.abort();
    if (item.intentId) {
      await apiRequest(`/api/v1/files/upload-intents/${encodeURIComponent(item.intentId)}`, { method: "DELETE" }).catch(() => undefined);
    }
  }

  async function handleSelection(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!selected.length) return;
    if (onBeforeSelect && !onBeforeSelect()) return;
    const existingCount = replaceExisting ? 0 : value.length;
    const available = Math.max(0, policy.maxFiles - existingCount - pending.filter((item) => item.status !== "error" && item.status !== "cancelled").length);
    const additions: PendingFile[] = [];
    for (const file of selected.slice(0, available)) {
      if (file.size < 1 || file.size > policy.maxBytes) {
        additions.push({ id: crypto.randomUUID(), file, status: "error", progress: 0, retryable: false, message: `Choose a file no larger than ${formatFileSize(policy.maxBytes)}.` });
      } else if (!policy.mimeTypes.includes(file.type.toLowerCase())) {
        additions.push({ id: crypto.randomUUID(), file, status: "error", progress: 0, retryable: false, message: "This file type is not supported." });
      } else {
        try {
          const upload = driveImages && file.type.startsWith("image/") ? await prepareReportImage(file) : file;
          additions.push({ id: crypto.randomUUID(), file: upload, status: "queued", progress: 0 });
        } catch {
          additions.push({ id: crypto.randomUUID(), file, status: "error", progress: 0, retryable: false, message: "Choose a readable JPEG, PNG or WebP image of 5 MB or less." });
        }
      }
    }
    if (selected.length > available) {
      additions.push({
        id: crypto.randomUUID(),
        file: selected[available],
        status: "error",
        progress: 0,
        retryable: false,
        message: `You can upload up to ${policy.maxFiles} ${policy.maxFiles === 1 ? "file" : "files"}.`,
      });
    }
    setPending((current) => [...current, ...additions]);
    const queued = additions.filter(item => item.status === "queued");
    const concurrency = driveImages ? 2 : policy.maxFiles;
    for (let index = 0; index < queued.length; index += concurrency) {
      await Promise.all(queued.slice(index, index + concurrency).map(uploadFile));
    }
  }

  async function removeUploaded(file: FileMetadataDto) {
    try {
      setNotice(null);
      const shouldDelete = typeof deleteOnRemove === "function" ? deleteOnRemove(file) : deleteOnRemove;
      if (shouldDelete) await apiRequest(`/api/v1/files/${encodeURIComponent(file.id)}`, { method: "DELETE" });
      const next = valueRef.current.filter((current) => current.id !== file.id);
      valueRef.current = next;
      onChange(next);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }

  return (
    <div className="min-w-0 w-full space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-900">{policy.label}</label>
        <input
          id={inputId}
          type="file"
          accept={policy.accept}
          multiple={policy.maxFiles > 1}
          disabled={disabled || full}
          onChange={(event) => void handleSelection(event)}
          aria-describedby={`${inputId}-hint`}
          className="block min-w-0 w-full max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 file:mr-2 file:max-w-[45%] file:overflow-hidden file:rounded-md file:border-0 file:bg-blue-50 file:px-2 file:py-1.5 file:font-semibold file:text-blue-800 file:text-ellipsis focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100"
        />
        <p id={`${inputId}-hint`} className="text-sm text-slate-600">
          {policy.accept.split(",").filter((value) => value.startsWith(".")).join(", ")} · Up to {formatFileSize(policy.maxBytes)} per file · {value.length}/{policy.maxFiles} uploaded
        </p>
      </div>

      {notice && <p role="alert" className="text-sm text-red-800">{notice}</p>}

      {showUploadedFiles && value.length > 0 && (
        <ul className="min-w-0 divide-y divide-slate-200 rounded-lg border border-slate-200">
          {value.map((file) => (
            <li key={file.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                {showFileName && <PrivateFileLink file={file} />}
                <p className="mt-1 break-words text-xs text-slate-600">{file.mimeType} · {formatFileSize(file.sizeBytes)} · Uploaded</p>
              </div>
              <Button className="shrink-0" type="button" variant="ghost" disabled={disabled} onClick={() => void removeUploaded(file)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}

      {pending.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {pending.map((item) => (
            <li key={item.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {showFileName && <p className="break-all text-sm font-medium text-slate-900">{item.file.name || "Uploaded file"}</p>}
                <p className={`mt-1 text-sm ${item.status === "error" ? "text-red-800" : "text-slate-600"}`}>
                    {item.message ?? (item.status === "uploading" ? `Uploading ${item.progress}%` : item.status === "confirming" ? "Confirming upload…" : item.status === "queued" ? "Preparing upload…" : "Upload cancelled.")}
                  </p>
                {item.status === "uploading" && (
                    <progress className="mt-2 h-2 w-full accent-blue-600" max={100} value={item.progress} aria-label={`Uploading ${item.file.name}`} />
                  )}
                </div>
                {item.status === "uploading" ? (
                  <Button type="button" variant="secondary" onClick={() => void cancelUpload(item)}>Cancel</Button>
                ) : (item.status === "error" || item.status === "cancelled") ? (
                  <div className="flex gap-2">
                    {item.retryable !== false && item.file.size > 0 && <Button type="button" variant="secondary" onClick={() => void uploadFile(item)}>Retry</Button>}
                    <Button type="button" variant="ghost" onClick={() => {
                      if (item.intentId) void apiRequest(`/api/v1/files/upload-intents/${encodeURIComponent(item.intentId)}`, { method: "DELETE" }).catch(() => undefined);
                      setPending((current) => current.filter((currentItem) => currentItem.id !== item.id));
                    }}>Remove</Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
