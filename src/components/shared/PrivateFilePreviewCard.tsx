"use client";

import { useState } from "react";
import type { FileMetadataDto } from "@/shared/files";
import { Alert } from "./controls";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { formatFileSize, PrivateFileLink } from "./FileUpload";

export function PrivateFilePreviewCard({ file }: { file: FileMetadataDto }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewUrl = `/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`;
  const previewSupported = file.mimeType.startsWith("image/") || file.mimeType === "application/pdf";

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="h-auto min-h-0 w-full min-w-0 justify-start rounded-lg p-3 text-left shadow-none"
        onClick={() => setPreviewOpen(true)}
      >
        <span className="min-w-0">
          <span className="block break-words [overflow-wrap:anywhere] font-semibold">{file.originalName}</span>
          <span className="mt-1 block text-xs font-normal text-slate-600">
            {file.mimeType} · {formatFileSize(file.sizeBytes)}
          </span>
        </span>
      </Button>
      <Dialog
        open={previewOpen}
        title="File preview"
        hideTitle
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
              className="h-[65vh] min-h-80 w-full rounded-lg border border-slate-200"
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
