import { z } from "zod";
import { RequestError } from "@/server/http";
import {
  DOCUMENT_FORMAT_FIELDS,
  DOCUMENT_FORMAT_TYPES,
  DOCUMENT_REPEAT_FIELDS,
  type DocumentFormatType,
} from "@/shared/document-formats";

export {
  DOCUMENT_FORMAT_FIELDS,
  DOCUMENT_FORMAT_TYPES,
  DOCUMENT_REPEAT_FIELDS,
  type DocumentFormatType,
} from "@/shared/document-formats";

const unsafeMarkup = /<\/?\s*[a-z][^>]*>|javascript\s*:|data\s*:\s*text\/html|on[a-z]+\s*=/i;
const safeText = z.string().max(4_000).refine((value) => !unsafeMarkup.test(value), "HTML and executable content are not allowed.");
const styleSchema = z.object({
  fontSize: z.number().int().min(8).max(36).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
}).strict();

const textBlock = z.object({
  type: z.literal("text"),
  text: safeText,
  style: styleSchema.optional(),
}).strict();

const headingBlock = z.object({
  type: z.literal("heading"),
  text: safeText,
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  style: styleSchema.optional(),
}).strict();

const fieldBlock = z.object({
  type: z.literal("field"),
  field: z.string().min(1).max(100),
  label: safeText.optional(),
  style: styleSchema.optional(),
}).strict();

const imageBlock = z.object({
  type: z.literal("image"),
  assetId: z.string().uuid(),
  width: z.number().int().min(24).max(480).optional(),
  height: z.number().int().min(24).max(240).optional(),
  x: z.number().int().min(0).optional(),
  y: z.number().int().min(0).optional(),
  alt: safeText.optional(),
}).strict().refine((block) => (block.x === undefined) === (block.y === undefined), {
  message: "Image placement must include both coordinates.",
  path: ["x"],
});

const tableColumn = z.object({
  header: safeText,
  field: z.string().min(1).max(100).optional(),
}).strict();

const tableBlock = z.object({
  type: z.literal("table"),
  repeat: z.enum(["monthly.attendance", "weekly.days"]).optional(),
  columns: z.array(tableColumn).min(1).max(8),
  rows: z.array(z.array(safeText).max(8)).max(20).optional(),
  style: styleSchema.optional(),
}).strict();

const blockSchema = z.discriminatedUnion("type", [textBlock, headingBlock, fieldBlock, imageBlock, tableBlock]);
const pageSchema = z.object({
  pageSize: z.enum(["LETTER", "A4"]),
  margin: z.number().int().min(24).max(96),
  blocks: z.array(blockSchema).max(40),
}).strict();

export type DocumentBlock = z.infer<typeof blockSchema>;
export type DocumentLayout = z.infer<typeof pageSchema>;

const scalarFields = Object.fromEntries(
  DOCUMENT_FORMAT_TYPES.map((type) => [type, new Set(DOCUMENT_FORMAT_FIELDS[type].map(({ field }) => field))]),
) as Record<DocumentFormatType, Set<string>>;

export function validateDocumentLayout(type: DocumentFormatType, value: unknown): DocumentLayout {
  const parsed = pageSchema.safeParse(value);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.map(String).join(".") || "_form";
      fields[path] ??= issue.message;
    }
    throw new RequestError(422, "INVALID_DOCUMENT_LAYOUT", "Please check the document layout.", fields);
  }

  for (const [index, block] of parsed.data.blocks.entries()) {
    if (block.type === "image" && block.x !== undefined && block.y !== undefined) {
      const [pageWidth, pageHeight] = parsed.data.pageSize === "A4" ? [595, 842] : [612, 792];
      const width = block.width ?? 180;
      const height = block.height ?? 90;
      if (block.x < parsed.data.margin || block.y < parsed.data.margin
        || block.x + width > pageWidth - parsed.data.margin
        || block.y + height > pageHeight - parsed.data.margin) {
        throw new RequestError(422, "INVALID_DOCUMENT_LAYOUT", "Place and size each image within the printable page area.", {
          [`blocks.${index}.x`]: "The image must remain within the page margins.",
          [`blocks.${index}.y`]: "The image must remain within the page margins.",
        });
      }
    }
    if (block.type === "field" && !scalarFields[type].has(block.field)) {
      throw new RequestError(422, "INVALID_DOCUMENT_FIELD", "This field is not available for the selected document type.", {
        [`blocks.${index}.field`]: "Choose a field from this document type's catalog.",
      });
    }
    if (block.type === "table") {
      const expectedRows = block.repeat ? block.repeat === "weekly.days" ? "weekly.days" : "monthly.attendance" : null;
      if (expectedRows && (type === "WEEKLY_ACCOMPLISHMENT") !== (expectedRows === "weekly.days")) {
        throw new RequestError(422, "INVALID_DOCUMENT_FIELD", "This repeating row is not available for the selected document type.", {
          [`blocks.${index}.repeat`]: "Choose a repeating row from this document type's catalog.",
        });
      }
      if (block.rows?.some((row) => row.length !== block.columns.length)) {
        throw new RequestError(422, "INVALID_DOCUMENT_LAYOUT", "Each table row must match the number of columns.", {
          [`blocks.${index}.rows`]: "Add one cell for each table column.",
        });
      }
      if (block.repeat) {
        const allowed = new Set((DOCUMENT_REPEAT_FIELDS[block.repeat] ?? []).map(({ field }) => field));
        if (block.columns.some((column) => !column.field || !allowed.has(column.field))) {
          throw new RequestError(422, "INVALID_DOCUMENT_FIELD", "Choose allowed fields for each repeating table column.", {
            [`blocks.${index}.columns`]: "Every repeating column must use an allowed row field.",
          });
        }
      } else if (block.columns.some((column) => column.field)) {
        throw new RequestError(422, "INVALID_DOCUMENT_FIELD", "Bound columns require a repeating table.", {
          [`blocks.${index}.columns`]: "Remove bound fields or choose a repeating row.",
        });
      }
    }
  }
  return parsed.data;
}

export function collectDocumentAssetIds(layout: DocumentLayout): string[] {
  return [...new Set(layout.blocks.flatMap((block) => block.type === "image" ? [block.assetId] : []))];
}

export function blankDocumentLayout(): DocumentLayout {
  return { pageSize: "LETTER", margin: 48, blocks: [] };
}
