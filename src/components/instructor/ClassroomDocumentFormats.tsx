"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import {
  DOCUMENT_FORMAT_FIELDS,
  DOCUMENT_FORMAT_LABELS,
  DOCUMENT_FORMAT_TYPES,
  DOCUMENT_REPEAT_FIELDS,
  type DocumentFormatType,
} from "@/shared/document-formats";
import type { FileMetadataDto } from "@/shared/files";
import type { DocumentBlock, DocumentLayout } from "@/server/documents/layout";
import { Alert, Card, Input, Select } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";
import { FileUpload } from "@/components/shared/FileUpload";

type VersionSummary = { id: string; versionNo: number; publishedAt?: string | null };
type FormatSummary = {
  classroomId: string;
  type: DocumentFormatType;
  formatId: string | null;
  draft: (VersionSummary & { layout: DocumentLayout }) | null;
  published: (VersionSummary & { layout: DocumentLayout }) | null;
  history: VersionSummary[];
  blankLayout: DocumentLayout;
};

function blankLayout(): DocumentLayout {
  return { pageSize: "LETTER", margin: 48, blocks: [] };
}

function defaultTable(type: DocumentFormatType): Extract<DocumentBlock, { type: "table" }> {
  const repeat = type === "MONTHLY_DTR" ? "monthly.attendance" : "weekly.days";
  const fields = DOCUMENT_REPEAT_FIELDS[repeat];
  return {
    type: "table",
    repeat,
    columns: fields.slice(0, 3).map((field) => ({ header: field.label, field: field.field })),
    style: { fontSize: 10 },
  };
}

type ImageBlock = Extract<DocumentBlock, { type: "image" }>;
type ImageGeometry = { x: number; y: number; width: number; height: number };

function documentPagePoints(pageSize: DocumentLayout["pageSize"]) {
  return pageSize === "A4" ? { width: 595, height: 842 } : { width: 612, height: 792 };
}

function fitImageGeometry(
  geometry: ImageGeometry,
  pageSize: DocumentLayout["pageSize"],
  margin: number,
): ImageGeometry {
  const { width: pageWidth, height: pageHeight } = documentPagePoints(pageSize);
  const width = Math.max(24, Math.min(480, pageWidth - margin * 2, Math.round(geometry.width)));
  const height = Math.max(24, Math.min(240, pageHeight - margin * 2, Math.round(geometry.height)));
  return {
    x: Math.max(margin, Math.min(pageWidth - margin - width, Math.round(geometry.x))),
    y: Math.max(margin, Math.min(pageHeight - margin - height, Math.round(geometry.y))),
    width,
    height,
  };
}

function fitPositionedImages(next: DocumentLayout): DocumentLayout {
  return {
    ...next,
    blocks: next.blocks.map((block) => {
      if (block.type !== "image" || block.x === undefined || block.y === undefined) return block;
      return { ...block, ...fitImageGeometry({
        x: block.x,
        y: block.y,
        width: block.width ?? 180,
        height: block.height ?? 90,
      }, next.pageSize, next.margin) };
    }),
  };
}

function messageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "The document format could not be saved. Please try again.";
  if (!error.code.startsWith("INVALID_DOCUMENT_") && Object.keys(error.fields).length === 0) {
    return error.message;
  }
  const message = error.serverMessage ?? error.message;
  const details = Object.entries(error.fields).map(([field, detail]) => `${field}: ${detail}`);
  return details.length ? `${message} ${details.join(" ")}` : message;
}

function errorResponse(value: unknown): string {
  if (value && typeof value === "object" && "error" in value) {
    const error = value.error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
      return error.message;
    }
  }
  return "The preview could not be generated. Please try again.";
}

export function ClassroomDocumentFormats({
  classroomId,
  disabled,
  editorType,
  onSetupStatusChange,
}: {
  classroomId: string;
  disabled: boolean;
  editorType?: DocumentFormatType;
  onSetupStatusChange?: (missingCount: number) => void;
}) {
  const [summaries, setSummaries] = useState<Partial<Record<DocumentFormatType, FormatSummary>>>({});
  const [loading, setLoading] = useState(true);
  const [selectedType, setSelectedType] = useState<DocumentFormatType | null>(editorType ?? null);
  const [summary, setSummary] = useState<FormatSummary | null>(null);
  const [layout, setLayout] = useState<DocumentLayout>(blankLayout);
  const [baseline, setBaseline] = useState<DocumentLayout>(blankLayout);
  const [undoStack, setUndoStack] = useState<DocumentLayout[]>([]);
  const [logoUploads, setLogoUploads] = useState<FileMetadataDto[]>([]);
  const [editorLoading, setEditorLoading] = useState(Boolean(editorType));
  const [editorDisabled, setEditorDisabled] = useState(disabled);
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishConfirm, setPublishConfirm] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [openBlockMenuIndex, setOpenBlockMenuIndex] = useState<number | null>(null);
  const [openToolPanel, setOpenToolPanel] = useState<"logo" | "pageSetup" | null>(null);
  const printablePageRef = useRef<HTMLElement | null>(null);
  const skipUnloadWarning = useRef(false);

  const isDirty = useMemo(() => JSON.stringify(layout) !== JSON.stringify(baseline), [layout, baseline]);
  const settingsHref = `/instructor/classrooms/${encodeURIComponent(classroomId)}?section=settings`;
  const summariesLoaded = DOCUMENT_FORMAT_TYPES.every((type) => summaries[type] !== undefined);
  const missingFormatCount = summariesLoaded
    ? DOCUMENT_FORMAT_TYPES.filter((type) => !summaries[type]?.published).length
    : 0;

  const loadSummaries = useCallback(async () => {
    if (editorType) return;
    setLoading(true);
    try {
      const values = await Promise.all(DOCUMENT_FORMAT_TYPES.map(async (type) => {
        const detail = await apiRequest<FormatSummary>(
          `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${type}`,
        );
        return [type, detail.data] as const;
      }));
      const nextSummaries = Object.fromEntries(values);
      setSummaries(nextSummaries);
      onSetupStatusChange?.(DOCUMENT_FORMAT_TYPES.filter((type) => !nextSummaries[type]?.published).length);
    } catch (loadError) {
      setError(messageFor(loadError));
    } finally {
      setLoading(false);
    }
  }, [classroomId, editorType, onSetupStatusChange]);

  useEffect(() => { void loadSummaries(); }, [loadSummaries]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (!editorType || !isDirty) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (skipUnloadWarning.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [editorType, isDirty]);

  useEffect(() => {
    if (!editorType) return;
    let active = true;
    setSelectedType(editorType);
    setError("");
    setNotice("");
    setPreviewUrl("");
    setUndoStack([]);
    setLogoUploads([]);
    setEditorLoading(true);
    void Promise.all([
      apiRequest<FormatSummary>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${editorType}`,
      ),
      apiRequest<{ status: "ACTIVE" | "ARCHIVED" }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}`,
      ),
    ]).then(([formatResponse, classroomResponse]) => {
      if (!active) return;
      const value = formatResponse.data;
      const initial = value.draft?.layout ?? value.published?.layout ?? value.blankLayout ?? blankLayout();
      setSummary(value);
      setLayout(initial);
      setBaseline(initial);
      setEditorDisabled(disabled || classroomResponse.data.status === "ARCHIVED");
    }).catch((loadError: unknown) => {
      if (!active) return;
      setError(messageFor(loadError));
    }).finally(() => {
      if (active) setEditorLoading(false);
    });
    return () => { active = false; };
  }, [classroomId, disabled, editorType]);

  function closeEditor(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (isDirty) {
      event.preventDefault();
      setCloseConfirm(true);
    }
  }

  function updateLayout(next: DocumentLayout) {
    setUndoStack((history) => [...history.slice(-19), layout]);
    setLayout(next);
    setPreviewUrl("");
    setNotice("");
  }

  function updateBlock(index: number, block: DocumentBlock) {
    updateLayout({ ...layout, blocks: layout.blocks.map((current, position) => position === index ? block : current) });
  }

  function recordImageInteraction() {
    setUndoStack((history) => [...history.slice(-19), layout]);
  }

  function updateImageInteraction(index: number, block: ImageBlock) {
    setLayout((current) => ({
      ...current,
      blocks: current.blocks.map((item, position) => position === index ? block : item),
    }));
    setPreviewUrl("");
    setNotice("");
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= layout.blocks.length) return;
    const blocks = [...layout.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    updateLayout({ ...layout, blocks });
    setOpenBlockMenuIndex(null);
  }

  function addBlock(block: DocumentBlock) {
    updateLayout({ ...layout, blocks: [...layout.blocks, block] });
    setOpenBlockMenuIndex(null);
    setOpenToolPanel(null);
  }

  const closeBlockMenu = useCallback(() => setOpenBlockMenuIndex(null), []);
  const toggleBlockMenu = useCallback((index: number) => {
    setOpenBlockMenuIndex((current) => current === index ? null : index);
    setOpenToolPanel(null);
  }, []);

  function toggleToolPanel(panel: "logo" | "pageSetup") {
    setOpenToolPanel((current) => current === panel ? null : panel);
    setOpenBlockMenuIndex(null);
  }

  function addField(field: string) {
    addBlock({ type: "field", field, label: `${DOCUMENT_FORMAT_FIELDS[selectedType ?? "MONTHLY_DTR"].find((item) => item.field === field)?.label ?? field}:` });
  }

  function changeStyle(index: number, change: Partial<NonNullable<Extract<DocumentBlock, { type: "text" }>["style"]>>) {
    const block = layout.blocks[index];
    if (!block || (block.type !== "text" && block.type !== "heading" && block.type !== "field" && block.type !== "table")) return;
    updateBlock(index, { ...block, style: { ...("style" in block ? block.style : {}), ...change } });
  }

  async function saveDraft() {
    if (!selectedType) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest<FormatSummary>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${selectedType}`,
        { method: "PUT", body: { layout } },
      );
      setSummary(response.data);
      const savedLayout = response.data.draft?.layout ?? layout;
      setLayout(savedLayout);
      setBaseline(savedLayout);
      setNotice("Draft saved. Draft formats are not used in report PDFs.");
      await loadSummaries();
    } catch (saveError) {
      setError(messageFor(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function preview() {
    if (!selectedType) return;
    setPreviewing(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${selectedType}/preview`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-TernSkool-Request": "1",
        },
        body: JSON.stringify({ layout }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        throw new Error(errorResponse(body));
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "The preview could not be generated. Please try again.");
    } finally {
      setPreviewing(false);
    }
  }

  async function publish() {
    if (!selectedType || !summary?.draft) {
      setError("Save the layout as a draft before publishing.");
      return;
    }
    setPublishing(true);
    setError("");
    try {
      const response = await apiRequest<FormatSummary>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${selectedType}/publish`,
        { method: "POST", body: { draftId: summary.draft.id } },
      );
      setSummary(response.data);
      const currentLayout = response.data.draft?.layout ?? response.data.published?.layout ?? layout;
      setLayout(currentLayout);
      setBaseline(currentLayout);
      setPublishConfirm(false);
      setNotice("Format published. Future PDFs use this immutable published version.");
      await loadSummaries();
    } catch (publishError) {
      setError(messageFor(publishError));
    } finally {
      setPublishing(false);
    }
  }

  function addLogo(files: FileMetadataDto[]) {
    const added = files.filter((file) => !logoUploads.some((current) => current.id === file.id));
    setLogoUploads(files);
    if (added.length) updateLayout({
      ...layout,
      blocks: [...layout.blocks, ...added.map((file) => ({
        type: "image" as const, assetId: file.id, width: 180, height: 90, alt: file.originalName,
      }))],
    });
  }

  if (editorType) {
    const type = selectedType ?? editorType;
    const pageTitle = `${DOCUMENT_FORMAT_LABELS[type]} format`;
    return (
      <section aria-labelledby="document-format-heading" className="min-w-0 w-full space-y-5">
        <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <a href={settingsHref} aria-label="Back to classroom settings" title="Back to classroom settings" onClick={closeEditor}
              className="mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
              <FormatIcon name="back" />
            </a>
            <div className="min-w-0">
              <h1 id="document-format-heading" className="ui-heading-1 min-w-0 break-words text-slate-950">{pageTitle}</h1>
              <p className="ui-description mt-2 break-words text-slate-700">Build and preview the layout used for future PDFs.</p>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:max-w-[44rem] lg:justify-end">
            <Button type="button" variant="secondary" className="w-full sm:w-auto" loading={previewing}
              disabled={editorLoading || saving || publishing} onClick={() => void preview()}>Preview PDF</Button>
            <Button type="button" variant="secondary" className="w-full sm:w-auto" loading={saving}
              disabled={editorDisabled || editorLoading || previewing || publishing || (!isDirty && Boolean(summary?.draft))}
              onClick={() => void saveDraft()}>Save draft</Button>
            <Button type="button" className="w-full sm:w-auto" loading={publishing}
              disabled={editorDisabled || editorLoading || saving || previewing || !summary?.draft || !summary.draft.layout.blocks.length}
              onClick={() => setPublishConfirm(true)}>Publish format</Button>
          </div>
        </header>

        <div aria-live="polite" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="font-medium text-slate-800">{summary?.draft ? `Draft v${summary.draft.versionNo}` : "No saved draft"}</span>
          {summary?.published && <span>Published v{summary.published.versionNo}</span>}
          <span role="status" className={isDirty ? "font-medium text-amber-800" : "text-slate-500"}>{isDirty ? "Unsaved changes" : "All changes saved"}</span>
          {editorDisabled && <span className="font-medium text-slate-700">Archived classroom · read-only</span>}
        </div>

        <div className="min-w-0 space-y-4">
          {error && <Alert error>{error}</Alert>}
          {notice && <Alert>{notice}</Alert>}
          {editorLoading ? <p role="status" className="py-8 text-center text-slate-600">Loading document format…</p> : (
            <>
              <Card className="min-w-0 space-y-3">
                <div className="grid min-w-0 grid-cols-2 items-start gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7"
                    role="group" aria-label="Document tools">
                    <FormatToolButton icon="text" label="Add text" disabled={editorDisabled}
                      onClick={() => addBlock({ type: "text", text: "Enter text here.", style: { fontSize: 12 } })} />
                    <FormatToolButton icon="heading" label="Add heading" disabled={editorDisabled}
                      onClick={() => addBlock({ type: "heading", text: "Heading", level: 1 })} />
                    <Card role="group" aria-label="Insert field"
                      className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2 shadow-none">
                      <Select label="Insert field" labelLayout="inline" value="" disabled={editorDisabled} className="w-full min-w-0"
                        onChange={(event) => { if (event.target.value) addField(event.target.value); }}>
                        <option value="">Choose field…</option>
                        {DOCUMENT_FORMAT_FIELDS[type].map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
                      </Select>
                    </Card>
                    <FormatToolButton icon="table" label="Add table" disabled={editorDisabled}
                      onClick={() => addBlock(defaultTable(type))} />
                    <FormatToolButton icon="image" label="Add image/logo" disabled={editorDisabled}
                      expanded={openToolPanel === "logo"} controls={openToolPanel === "logo" ? "format-logo-upload" : undefined}
                      onClick={() => toggleToolPanel("logo")} />
                    <FormatToolButton icon="undo" label="Undo" disabled={editorDisabled || !undoStack.length} onClick={() => {
                      const previous = undoStack.at(-1);
                      if (!previous) return;
                      setUndoStack(undoStack.slice(0, -1));
                      setLayout(previous);
                      setPreviewUrl("");
                    }} />
                    <FormatToolButton icon="pageSetup" label="Page setup" disabled={editorDisabled}
                      expanded={openToolPanel === "pageSetup"} controls={openToolPanel === "pageSetup" ? "format-page-setup" : undefined}
                      onClick={() => toggleToolPanel("pageSetup")} />
                </div>
                {openToolPanel === "logo" && (
                    <section id="format-logo-upload" aria-label="Add image/logo" className="min-w-0 border-t border-slate-200 pt-3">
                      <p className="mb-3 text-sm text-slate-600">Choose a JPEG or PNG logo to place it on the report page.</p>
                      <FileUpload purpose="DOCUMENT_FORMAT_LOGO" parentId={classroomId} value={logoUploads}
                        onChange={addLogo} showUploadedFiles={false} deleteOnRemove={false} disabled={editorDisabled} />
                    </section>
                )}
                {openToolPanel === "pageSetup" && (
                    <section id="format-page-setup" aria-label="Page setup" className="grid min-w-0 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
                      <Select label="Paper size" value={layout.pageSize} disabled={editorDisabled}
                        onChange={(event) => updateLayout(fitPositionedImages({ ...layout, pageSize: event.target.value as DocumentLayout["pageSize"] }))}>
                        <option value="LETTER">Letter</option><option value="A4">A4</option>
                      </Select>
                      <Input label="Margins (points)" type="number" min={24} max={96} value={layout.margin} disabled={editorDisabled}
                        onChange={(event) => updateLayout(fitPositionedImages({ ...layout, margin: Number(event.target.value) || 24 }))} />
                    </section>
                )}
              </Card>

              <section aria-label="Printable page workspace" className="min-w-0 overflow-auto rounded-xl border border-slate-300 bg-slate-200 p-2 sm:p-4">
                <section
                    ref={printablePageRef}
                    aria-label="Printable page editor"
                    className={`relative mx-auto min-h-[1056px] w-full space-y-3 border border-slate-300 bg-white p-5 shadow-sm sm:p-10 ${layout.pageSize === "A4" ? "min-h-[1123px] max-w-[794px]" : "max-w-[816px]"}`}
                    style={{ height: layout.pageSize === "A4" ? "1123px" : "1056px" }}
                >
                    {layout.blocks.length === 0 && (
                      <p className="py-24 text-center text-sm text-slate-500">
                        Your page is blank. Add a heading or text, then insert report fields or a table. Use Add image/logo to place a logo on the page.
                      </p>
                    )}
                    {layout.blocks.map((block, index) => {
                      const pagePoints = documentPagePoints(layout.pageSize);
                      const positionedImage = block.type === "image" && block.x !== undefined && block.y !== undefined
                        ? block
                        : null;
                      const placedImage = positionedImage !== null;
                      const blockStyle: CSSProperties | undefined = positionedImage ? {
                        position: "absolute",
                        left: `${(positionedImage.x ?? 0) / pagePoints.width * 100}%`,
                        top: `${(positionedImage.y ?? 0) / pagePoints.height * 100}%`,
                        width: `${(positionedImage.width ?? 180) / pagePoints.width * 100}%`,
                        height: `${(positionedImage.height ?? 90) / pagePoints.height * 100}%`,
                        margin: 0,
                        padding: 0,
                        zIndex: openBlockMenuIndex === index ? 20 : 10,
                      } : undefined;
                      return (
                      <article key={`${block.type}-${index}`} style={blockStyle}
                        className={`group relative min-w-0 rounded-lg border border-transparent p-2 pr-12 hover:border-slate-200 hover:bg-slate-50 focus-within:border-blue-200 sm:p-3 sm:pr-14 ${placedImage ? "m-0 p-0 pr-0" : ""}`}>
                        {(block.type === "text" || block.type === "heading") && (
                          <InlineTextBlock
                            label={block.type === "heading" ? "Heading block text" : "Text block content"}
                            value={block.text}
                            placeholder={block.type === "heading" ? "Type a heading…" : "Type your text…"}
                            disabled={editorDisabled}
                            style={styleForBlock(block)}
                            onChange={(text) => updateBlock(index, { ...block, text })}
                          />
                        )}
                        {block.type === "field" && (
                          <p className="min-h-8 py-1" style={styleForBlock(block)}>
                            {block.label && <span>{block.label} </span>}
                            <span className="rounded-sm border-b border-dashed border-slate-500 px-1 text-slate-600">
                              [{labelForField(block.field)}]
                            </span>
                          </p>
                        )}
                        {block.type === "image" && (
                          <MovableDocumentImage
                            block={block}
                            blockNumber={index + 1}
                            pageRef={printablePageRef}
                            pageSize={layout.pageSize}
                            margin={layout.margin}
                            disabled={editorDisabled}
                            placed={placedImage}
                            onInteractionStart={recordImageInteraction}
                            onChange={(next) => updateImageInteraction(index, next)}
                          />
                        )}
                        {block.type === "table" && (
                          <TablePreview
                            block={block}
                            disabled={editorDisabled}
                            onChange={(next) => updateBlock(index, next)}
                          />
                        )}
                        <BlockSettingsMenu
                          block={block}
                          index={index}
                          blockCount={layout.blocks.length}
                          type={type}
                          pageSize={layout.pageSize}
                          margin={layout.margin}
                          disabled={editorDisabled}
                          isOpen={openBlockMenuIndex === index}
                          onToggle={() => toggleBlockMenu(index)}
                          onClose={closeBlockMenu}
                          onStyleChange={(change) => changeStyle(index, change)}
                          onBlockChange={(next) => updateBlock(index, next)}
                          onMove={(direction) => moveBlock(index, direction)}
                          onRemove={() => {
                            updateLayout({ ...layout, blocks: layout.blocks.filter((_, position) => position !== index) });
                            closeBlockMenu();
                          }}
                        />
                      </article>
                    ); })}
                </section>
                {previewUrl && <iframe title="Document format sample preview" src={previewUrl} className="mx-auto mt-5 h-[32rem] w-full max-w-[816px] rounded-lg border border-slate-300 bg-white" />}
              </section>
            </>
          )}
        </div>
        <ConfirmDialog
          open={publishConfirm}
          title="Publish this document format?"
          description="This creates a published version for new PDFs. Existing reports keep the format they were generated with."
          confirmLabel="Publish format"
          loading={publishing}
          onClose={() => { if (!publishing) setPublishConfirm(false); }}
          onConfirm={() => void publish()}
        />
        <ConfirmDialog
          open={closeConfirm}
          title="Discard unsaved format changes?"
          description="Your current layout changes have not been saved."
          confirmLabel="Discard changes"
          destructive
          onClose={() => setCloseConfirm(false)}
          onConfirm={() => {
            setCloseConfirm(false);
            skipUnloadWarning.current = true;
            window.location.assign(settingsHref);
          }}
        />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="ui-heading-2 text-slate-950">
          Document formats
          {missingFormatCount > 0 && (
            <span aria-label="Required document formats need to be published" className="ml-2 inline-grid size-6 place-items-center rounded-full bg-red-100 text-base font-bold leading-none text-red-700">!</span>
          )}
        </h2>
        <p className="mt-1 text-sm text-slate-600">Choose how your Monthly DTR and Weekly Accomplishment Report PDFs should look.</p>
        {missingFormatCount > 0 && (
          <p className="mt-2 text-sm font-medium text-red-700" role="status">
            Publish the required formats here before Interns can generate or submit weekly reports.
          </p>
        )}
      </div>
      {loading ? <p role="status" className="text-sm text-slate-600">Loading document formats…</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {DOCUMENT_FORMAT_TYPES.map((type) => {
            const value = summaries[type];
            return (
              <Card key={type} className="space-y-3">
                <h3 className="ui-heading-3 text-slate-950">{DOCUMENT_FORMAT_LABELS[type]} format</h3>
                <div className="flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                    {value?.draft ? `Draft v${value.draft.versionNo}` : "No draft"}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                    {value?.published ? `Published v${value.published.versionNo}` : "No published format"}
                  </span>
                </div>
                <p className="text-sm text-slate-600">Drafts stay private until published. Existing reports keep their original format.</p>
                {disabled ? (
                  <Button type="button" variant="secondary" disabled>{value?.draft || value?.published ? "Edit format" : "Create format"}</Button>
                ) : (
                  <a
                    className="inline-flex min-h-10 max-w-full items-center justify-center whitespace-normal rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-sm font-semibold text-slate-900 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    href={`/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats/${type}`}
                  >
                    {value?.draft || value?.published ? "Edit format" : "Create format"}
                  </a>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

type FormatIconName = "text" | "heading" | "table" | "undo" | "image" | "pageSetup" | "chevron" | "more" | "trash" | "back" | "resize";

function FormatIcon({ name }: { name: FormatIconName }) {
  let shape: ReactNode;
  switch (name) {
    case "back":
      shape = <path d="M19 12H5m7 7-7-7 7-7" />;
      break;
    case "resize":
      shape = <path d="M4 20 20 4m-9 0h9v9m-16-9v5m16 11h-5" />;
      break;
    case "text":
      shape = <path d="M4 6h16M4 12h16M4 18h10" />;
      break;
    case "heading":
      shape = <path d="M5 5v14M19 5v14M5 12h14" />;
      break;
    case "table":
      shape = <><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M3.5 10h17M9 4.5v15M15 4.5v15" /></>;
      break;
    case "undo":
      shape = <path d="M9 14 4 9l5-5M4.5 9H14a5.5 5.5 0 0 1 0 11h-2" />;
      break;
    case "image":
      shape = <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m20.5 15-5-5L6 19.5" /></>;
      break;
    case "pageSetup":
      shape = <><path d="M6 3.5h8l4 4v13H6z" /><path d="M14 3.5v4h4M9 12h6M9 16h6" /></>;
      break;
    case "chevron":
      shape = <path d="m7 10 5 5 5-5" />;
      break;
    case "more":
      shape = <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></>;
      break;
    case "trash":
      shape = <><path d="M4 7h16M10 11v6M14 11v6M5.5 7l1 13h11l1-13M9 7V4h6v3" /></>;
      break;
  }
  return (
    <svg aria-hidden="true" className="size-4 shrink-0" fill="none" viewBox="0 0 24 24"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
      {shape}
    </svg>
  );
}

function FormatToolButton({
  icon,
  label,
  disabled,
  onClick,
  expanded,
  controls,
}: {
  icon: FormatIconName;
  label: string;
  disabled: boolean;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      title={label}
      disabled={disabled}
      className="w-full min-w-0 justify-start gap-2 px-3 text-left"
      onClick={onClick}
    >
      <FormatIcon name={icon} />
      <span>{label}</span>
    </Button>
  );
}

type StyleChange = { fontSize?: number; bold?: boolean; italic?: boolean; underline?: boolean; align?: "left" | "center" | "right" };

function styleForBlock(
  block: Extract<DocumentBlock, { type: "text" | "heading" | "field" | "table" }>,
): CSSProperties {
  const headingSize = block.type === "heading"
    ? block.level === 1 ? 22 : block.level === 2 ? 18 : 15
    : block.type === "table" ? 10 : 12;
  const style = block.style ?? {};
  return {
    fontSize: `${style.fontSize ?? headingSize}pt`,
    fontWeight: (style.bold ?? block.type === "heading") ? 700 : 400,
    fontStyle: style.italic ? "italic" : "normal",
    textDecoration: style.underline ? "underline" : "none",
    textAlign: style.align ?? "left",
    lineHeight: 1.4,
  };
}

function InlineTextBlock({
  label,
  value,
  placeholder,
  disabled,
  style,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  style: CSSProperties;
  onChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.max(input.scrollHeight, 32)}px`;
  }, [value]);

  return (
    <textarea
      ref={inputRef}
      aria-label={label}
      rows={1}
      maxLength={4_000}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      className="block min-h-8 w-full resize-none overflow-hidden rounded border border-transparent bg-transparent px-1 py-1 text-slate-950 outline-none transition hover:border-slate-300 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed"
      style={style}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function MovableDocumentImage({
  block,
  blockNumber,
  pageRef,
  pageSize,
  margin,
  disabled,
  placed,
  onInteractionStart,
  onChange,
}: {
  block: ImageBlock;
  blockNumber: number;
  pageRef: { current: HTMLElement | null };
  pageSize: DocumentLayout["pageSize"];
  margin: number;
  disabled: boolean;
  placed: boolean;
  onInteractionStart: () => void;
  onChange: (block: ImageBlock) => void;
}) {
  type Interaction = {
    mode: "move" | "resize";
    pointerId: number;
    clientX: number;
    clientY: number;
    scale: number;
    start: ImageGeometry;
    recorded: boolean;
  };
  const imageRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const pagePoints = documentPagePoints(pageSize);

  function currentGeometry(): ImageGeometry {
    const pageBounds = pageRef.current?.getBoundingClientRect();
    const imageBounds = imageRef.current?.getBoundingClientRect();
    const scale = pageBounds && pageBounds.width > 0 ? pageBounds.width / pagePoints.width : 4 / 3;
    return fitImageGeometry({
      x: block.x ?? (pageBounds && imageBounds ? Math.round((imageBounds.left - pageBounds.left) / scale) : margin),
      y: block.y ?? (pageBounds && imageBounds ? Math.round((imageBounds.top - pageBounds.top) / scale) : margin),
      width: block.width ?? 180,
      height: block.height ?? 90,
    }, pageSize, margin);
  }

  function beginInteraction(mode: Interaction["mode"], event: ReactPointerEvent<HTMLElement>) {
    if (disabled || event.button !== 0 || !pageRef.current || !imageRef.current) return;
    event.preventDefault();
    const pageBounds = pageRef.current.getBoundingClientRect();
    const scale = pageBounds.width > 0 ? pageBounds.width / pagePoints.width : 4 / 3;
    interactionRef.current = {
      mode,
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      scale,
      start: currentGeometry(),
      recorded: false,
    };
    imageRef.current.setPointerCapture?.(event.pointerId);
  }

  function movePointer(event: ReactPointerEvent<HTMLElement>) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    const deltaX = (event.clientX - interaction.clientX) / interaction.scale;
    const deltaY = (event.clientY - interaction.clientY) / interaction.scale;
    if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 1) return;
    if (!interaction.recorded) {
      onInteractionStart();
      interaction.recorded = true;
    }
    const next = fitImageGeometry(interaction.mode === "move"
      ? { ...interaction.start, x: interaction.start.x + deltaX, y: interaction.start.y + deltaY }
      : { ...interaction.start, width: interaction.start.width + deltaX, height: interaction.start.height + deltaY },
    pageSize, margin);
    onChange({ ...block, ...next });
  }

  function endPointer(event: ReactPointerEvent<HTMLElement>) {
    if (interactionRef.current?.pointerId === event.pointerId) interactionRef.current = null;
  }

  function moveByKeyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (disabled || event.target !== event.currentTarget) return;
    const step = event.shiftKey ? 10 : 1;
    const delta = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    onInteractionStart();
    const geometry = currentGeometry();
    onChange({ ...block, ...fitImageGeometry({
      ...geometry,
      x: geometry.x + delta.x,
      y: geometry.y + delta.y,
    }, pageSize, margin) });
  }

  function resizeByKeyboard(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    const step = event.shiftKey ? 10 : 1;
    const delta = {
      ArrowLeft: { width: -step, height: 0 },
      ArrowRight: { width: step, height: 0 },
      ArrowUp: { width: 0, height: -step },
      ArrowDown: { width: 0, height: step },
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    const geometry = currentGeometry();
    onInteractionStart();
    onChange({ ...block, ...fitImageGeometry({
      ...geometry,
      width: geometry.width + delta.width,
      height: geometry.height + delta.height,
    }, pageSize, margin) });
  }

  return (
    <div
      ref={imageRef}
      role="group"
      aria-label={`Image ${blockNumber}; drag to move or use arrow keys. Hold Shift to move farther.`}
      aria-disabled={disabled}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      tabIndex={0}
      className={`relative touch-none ${placed ? "h-full w-full" : "w-fit"} ${disabled ? "cursor-default" : "cursor-move focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"}`}
      style={placed ? undefined : { width: `${block.width ?? 180}pt`, height: `${block.height ?? 90}pt` }}
      onPointerDown={(event) => beginInteraction("move", event)}
      onPointerMove={movePointer}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onKeyDown={moveByKeyboard}
    >
      <img
        src={`/api/v1/files/${encodeURIComponent(block.assetId)}/download?inline=1`}
        alt={block.alt ?? ""}
        draggable={false}
        className="block h-full w-full select-none object-contain object-left-top"
      />
      {!disabled && (
        <button
          type="button"
          aria-label={`Resize image ${blockNumber}; use arrow keys to resize`}
          title="Drag to resize; use arrow keys to adjust"
          className="absolute -bottom-1 -right-1 z-20 grid size-7 touch-none cursor-nwse-resize place-items-center rounded border border-blue-700 bg-white text-blue-800 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          onPointerDown={(event) => {
            event.stopPropagation();
            beginInteraction("resize", event);
          }}
          onKeyDown={resizeByKeyboard}
        >
          <FormatIcon name="resize" />
        </button>
      )}
    </div>
  );
}

function labelForField(field: string): string {
  const fields = [
    ...Object.values(DOCUMENT_FORMAT_FIELDS).flat(),
    ...Object.values(DOCUMENT_REPEAT_FIELDS).flat(),
  ];
  return fields.find((item) => item.field === field)?.label ?? field;
}

function BlockSettingsMenu({
  block,
  index,
  blockCount,
  type,
  pageSize,
  margin,
  disabled,
  isOpen,
  onToggle,
  onClose,
  onStyleChange,
  onBlockChange,
  onMove,
  onRemove,
}: {
  block: DocumentBlock;
  index: number;
  blockCount: number;
  type: DocumentFormatType;
  pageSize: DocumentLayout["pageSize"];
  margin: number;
  disabled: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onStyleChange: (change: StyleChange) => void;
  onBlockChange: (block: DocumentBlock) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsId = `document-block-settings-${index}`;
  const title = block.type === "field"
    ? `${labelForField(block.field)} field`
    : block.type === "image" ? "Logo" : block.type === "table" ? "Table" : block.type === "heading" ? "Heading" : "Text";

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !settingsRef.current?.contains(target)) {
        onClose();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? settingsId : undefined}
        aria-label={`More options for ${block.type} block ${index + 1}`}
        title="More options"
        onClick={onToggle}
        className="absolute right-2 top-2 grid size-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        <FormatIcon name="more" />
      </button>
      {isOpen && <div
        ref={settingsRef}
        id={settingsId}
        role="region"
        aria-label={`${title} settings`}
        className="mt-3 space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-3 text-left sm:p-4"
      >
        <h3 className="ui-heading-3 text-slate-950">{title} settings</h3>
        {(block.type === "text" || block.type === "heading" || block.type === "field" || block.type === "table") && (
          <StyleTools
            block={block}
            defaultFontSize={block.type === "heading" ? block.level === 1 ? 22 : block.level === 2 ? 18 : 15 : block.type === "table" ? 10 : 12}
            disabled={disabled}
            showUnderline={block.type !== "table"}
            showAlignment={block.type !== "table"}
            onChange={onStyleChange}
          />
        )}
        {block.type === "heading" && (
          <Select label="Heading style" value={String(block.level)} disabled={disabled}
            onChange={(event) => onBlockChange({ ...block, level: Number(event.target.value) as 1 | 2 | 3 })}>
            <option value="1">Large heading</option><option value="2">Medium heading</option><option value="3">Small heading</option>
          </Select>
        )}
        {block.type === "field" && (
          <>
            <Select label="Report field" value={block.field} disabled={disabled}
              onChange={(event) => onBlockChange({ ...block, field: event.target.value })}>
              {DOCUMENT_FORMAT_FIELDS[type].map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
            </Select>
            <Input label="Label before field" value={block.label ?? ""} disabled={disabled}
              onChange={(event) => onBlockChange({ ...block, label: event.target.value || undefined })} />
          </>
        )}
        {block.type === "image" && (
          <>
            <Input label="Alternative text" value={block.alt ?? ""} disabled={disabled}
              onChange={(event) => onBlockChange({ ...block, alt: event.target.value || undefined })} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Width (pt)" type="number" min={24} max={480} value={block.width ?? 180} disabled={disabled}
                onChange={(event) => {
                  const width = Number(event.target.value) || 24;
                  onBlockChange(block.x !== undefined && block.y !== undefined
                    ? { ...block, ...fitImageGeometry({ x: block.x, y: block.y, width, height: block.height ?? 90 }, pageSize, margin) }
                    : { ...block, width: Math.max(24, Math.min(480, Math.round(width))) });
                }} />
              <Input label="Height (pt)" type="number" min={24} max={240} value={block.height ?? 90} disabled={disabled}
                onChange={(event) => {
                  const height = Number(event.target.value) || 24;
                  onBlockChange(block.x !== undefined && block.y !== undefined
                    ? { ...block, ...fitImageGeometry({ x: block.x, y: block.y, width: block.width ?? 180, height }, pageSize, margin) }
                    : { ...block, height: Math.max(24, Math.min(240, Math.round(height))) });
                }} />
            </div>
          </>
        )}
        {block.type === "table" && (
          <TableEditor type={type} block={block} disabled={disabled} onChange={onBlockChange} />
        )}
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
          <Button type="button" variant="secondary" disabled={disabled || index === 0} onClick={() => { onMove(-1); onClose(); }}>Move up</Button>
          <Button type="button" variant="secondary" disabled={disabled || index === blockCount - 1} onClick={() => { onMove(1); onClose(); }}>Move down</Button>
          <Button type="button" variant="danger" disabled={disabled} onClick={onRemove}>Remove</Button>
        </div>
      </div>}
    </>
  );
}

function TablePreview({
  block,
  disabled,
  onChange,
}: {
  block: Extract<DocumentBlock, { type: "table" }>;
  disabled: boolean;
  onChange: (block: Extract<DocumentBlock, { type: "table" }>) => void;
}) {
  const rows = block.repeat
    ? [block.columns.map((column) => column.field ? `{{ ${labelForField(column.field)} }}` : "{{ Choose field }}")]
    : block.rows?.length ? block.rows : [block.columns.map(() => "")];

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] table-fixed border-collapse text-left" style={{
        fontSize: `${block.style?.fontSize ?? 10}pt`,
        fontWeight: block.style?.bold ? 700 : 400,
        fontStyle: block.style?.italic ? "italic" : "normal",
      }}>
        <thead>
          <tr>
            {block.columns.map((column, index) => (
              <th key={`${column.header}-${index}`} scope="col" className="border border-slate-500 bg-slate-100 px-2 py-2 font-semibold">
                {column.header || `Column ${index + 1}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {block.columns.map((_, columnIndex) => {
                const value = row[columnIndex] ?? "";
                return (
                  <td key={columnIndex} className="border border-slate-400 px-2 py-2 align-top">
                    {block.repeat ? (
                      <span className="break-words text-slate-600">{value}</span>
                    ) : (
                      <input
                        aria-label={`Row ${rowIndex + 1}, column ${columnIndex + 1} content`}
                        placeholder="Click to type"
                        value={value}
                        disabled={disabled}
                        className="w-full min-w-20 border-0 bg-transparent p-0 text-slate-950 outline-none placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500"
                        onChange={(event) => {
                          const nextRows = rows.map((current) => [...current]);
                          const nextRow = nextRows[rowIndex];
                          if (!nextRow) return;
                          nextRow[columnIndex] = event.target.value;
                          onChange({ ...block, rows: nextRows });
                        }}
                      />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {block.repeat && <p className="mt-2 text-xs text-slate-500">Bracketed values are filled from each report when the PDF is generated.</p>}
    </div>
  );
}

function StyleTools({ block, defaultFontSize, disabled, showUnderline, showAlignment, onChange }: {
  block: Extract<DocumentBlock, { type: "text" | "heading" | "field" | "table" }>;
  defaultFontSize: number;
  disabled: boolean;
  showUnderline: boolean;
  showAlignment: boolean;
  onChange: (change: StyleChange) => void;
}) {
  const style = block.style ?? {};
  const properties = showUnderline ? ["bold", "italic", "underline"] as const : ["bold", "italic"] as const;
  return (
    <div className="space-y-3">
      <Select label="Font size" value={String(style.fontSize ?? defaultFontSize)} disabled={disabled} onChange={(event) => onChange({ fontSize: Number(event.target.value) })}>
        {[8, 10, 12, 14, 16, 18, 22, 26, 30, 36].map((size) => <option key={size} value={size}>{size} pt</option>)}
      </Select>
      {properties.map((property) => (
        <label key={property} className="flex items-center gap-2 pb-2 text-sm capitalize">
          <input type="checkbox" checked={Boolean(style[property])} disabled={disabled} onChange={(event) => onChange({ [property]: event.target.checked })} />
          {property}
        </label>
      ))}
      {showAlignment && (
        <Select label="Alignment" value={style.align ?? "left"} disabled={disabled} onChange={(event) => onChange({ align: event.target.value as "left" | "center" | "right" })}>
          <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
        </Select>
      )}
    </div>
  );
}

function TableEditor({ type, block, disabled, onChange }: {
  type: DocumentFormatType;
  block: Extract<DocumentBlock, { type: "table" }>;
  disabled: boolean;
  onChange: (block: Extract<DocumentBlock, { type: "table" }>) => void;
}) {
  const repeats = type === "MONTHLY_DTR" ? ["monthly.attendance"] : ["weekly.days"];
  const fields = DOCUMENT_REPEAT_FIELDS[block.repeat ?? repeats[0] ?? ""];
  function updateColumn(index: number, next: { header: string; field?: string }) {
    onChange({ ...block, columns: block.columns.map((column, position) => position === index ? next : column) });
  }
  function removeColumn(index: number) {
    onChange({
      ...block,
      columns: block.columns.filter((_, columnIndex) => columnIndex !== index),
      ...(block.rows ? { rows: block.rows.map((row) => row.filter((_, columnIndex) => columnIndex !== index)) } : {}),
    });
  }
  function addColumn() {
    onChange({
      ...block,
      columns: [...block.columns, { header: `Column ${block.columns.length + 1}`, ...(block.repeat ? { field: fields?.[0]?.field } : {}) }],
      ...(block.rows ? { rows: block.rows.map((row) => [...row, ""]) } : {}),
    });
  }
  return (
    <div className="space-y-3">
      <Select label="Repeating row source" value={block.repeat ?? "none"} disabled={disabled} onChange={(event) => {
        if (event.target.value === "none") onChange({ ...block, repeat: undefined, columns: block.columns.map(({ header }) => ({ header })) });
        else onChange({ ...block, repeat: event.target.value as Extract<DocumentBlock, { type: "table" }>["repeat"] });
      }}>
        <option value="none">Static empty table</option>
        {repeats.map((repeat) => <option key={repeat} value={repeat}>{repeat === "weekly.days" ? "Weekly daily entries" : "Monthly attendance"}</option>)}
      </Select>
      <div className="space-y-2">
        {block.columns.map((column, index) => (
          <div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <Input label={`Column ${index + 1} header`} value={column.header} disabled={disabled} onChange={(event) => updateColumn(index, { ...column, header: event.target.value })} />
            {block.repeat ? (
              <Select label="Bound row field" value={column.field ?? ""} disabled={disabled} onChange={(event) => updateColumn(index, { ...column, field: event.target.value })}>
                {fields?.map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
              </Select>
            ) : <span className="self-center text-sm text-slate-500">Static cells are blank</span>}
            <Button
              type="button"
              variant="danger"
              aria-label={`Delete column ${index + 1}`}
              title="Delete column"
              className="size-10 min-h-10 min-w-10 shrink-0 p-2"
              disabled={disabled || block.columns.length <= 1}
              onClick={() => removeColumn(index)}
            >
              <FormatIcon name="trash" />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={disabled || block.columns.length >= 8} onClick={addColumn}>Add column</Button>
        {!block.repeat && <Button type="button" variant="secondary" disabled={disabled || (block.rows?.length ?? 0) >= 20} onClick={() => onChange({
          ...block,
          rows: [...(block.rows ?? []), block.columns.map(() => "")],
        })}>Add row</Button>}
      </div>
    </div>
  );
}
