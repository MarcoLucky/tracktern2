"use client";

import { useState } from "react";
import type { FileMetadataDto } from "@/shared/files";
import { Alert } from "./controls";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { formatFileSize, PrivateFileLink } from "./FileUpload";

export function PrivateFilePreviewCard({
  file,
  layout = "card",
  showMetadata = true,
  largePreview = false,
}: {
  file: FileMetadataDto;
  layout?: "card" | "row";
  showMetadata?: boolean;
  largePreview?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewUrl = `/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`;
  const previewSupported = file.mimeType.startsWith("image/") || file.mimeType === "application/pdf";
  const fileExtension = file.originalName.split(".").pop();
  const fileTypeLabel = fileExtension && fileExtension !== file.originalName ? fileExtension.toUpperCase() : "FILE";

  return (
    <>
      {layout === "row" ? (
        <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
              {fileTypeLabel}
            </span>
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-slate-950 [overflow-wrap:anywhere]">{file.originalName}</p>
              {showMetadata && (
                <p className="mt-1 text-sm text-slate-600">{file.mimeType} · {formatFileSize(file.sizeBytes)}</p>
              )}
            </div>
          </div>
          <div className="flex w-full shrink-0 gap-2 sm:w-auto">
            <Button type="button" variant="secondary" className="flex-1 sm:flex-none" onClick={() => setPreviewOpen(true)}>
              Preview
            </Button>
            <PrivateFileLink
              file={file}
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-transparent bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:flex-none"
            >
              Download
            </PrivateFileLink>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="secondary"
          className="h-auto min-h-0 w-full min-w-0 justify-start rounded-lg p-3 text-left shadow-none"
          onClick={() => setPreviewOpen(true)}
        >
          <span className="min-w-0">
            <span className="block break-words [overflow-wrap:anywhere] font-semibold">{file.originalName}</span>
            {showMetadata && (
              <span className="mt-1 block text-xs font-normal text-slate-600">
                {file.mimeType} · {formatFileSize(file.sizeBytes)}
              </span>
            )}
          </span>
        </Button>
      )}
      <Dialog
        open={previewOpen}
        title="File preview"
        hideTitle
        style={largePreview ? { width: "96vw", maxWidth: "96rem" } : undefined}
        onClose={() => setPreviewOpen(false)}
        actions={
          <Button type="button" variant="secondary" onClick={() => setPreviewOpen(false)}>
            Close preview
          </Button>
        }
      >
        {previewSupported ? (
          file.mimeType === "application/pdf" ? (
            <iframe
              src={previewUrl}
              title="Document preview"
              style={largePreview ? { height: "calc(100dvh - 12rem)" } : undefined}
              className={`${largePreview ? "" : "h-[65vh]"} min-h-80 w-full rounded-lg border border-slate-200`}
            />
          ) : (
            <img
              src={previewUrl}
              alt="Image preview"
              className="max-h-[65vh] w-full rounded-lg border border-slate-200 object-contain"
            />
          )
        ) : (
          <Alert>
            <p>Preview is not available for this file type.</p>
            <p className="mt-2"><PrivateFileLink file={file} /></p>
          </Alert>
        )}
      </Dialog>
    </>
  );
}
