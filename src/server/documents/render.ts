import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { DocumentBlock, DocumentLayout } from "./layout";

type PdfValue = string | number | null | undefined;
export type DocumentInlineImage = {
  id: string;
  mimeType: string;
  bytes: Uint8Array;
};
type DocumentRepeatValue = PdfValue | DocumentInlineImage[];
export type DocumentRenderData = {
  fields: Record<string, PdfValue>;
  repeats: Record<string, Array<Record<string, DocumentRepeatValue>>>;
};

export type DocumentImageAsset = {
  mimeType: string;
  bytes: Uint8Array;
};

export type DocumentAssetLoader = (assetId: string) => Promise<DocumentImageAsset>;

const MAX_PAGES = 20;
const TABLE_PADDING = 5;
const IMAGE_THUMBNAIL_SIZE = 48;
const IMAGE_THUMBNAIL_GAP = 4;

function printableText(value: PdfValue): string {
  const text = value === null || value === undefined ? "" : String(value);
  const punctuation: Record<string, string> = {
    "\u2013": "-",
    "\u2014": "-",
    "\u2018": "'",
    "\u2019": "'",
    "\u201c": "\"",
    "\u201d": "\"",
    "\u2026": "...",
    "\u2022": "*",
    "\u00a0": " ",
  };
  return [...text.normalize("NFC")].map((character) => {
    if (character === "\n" || character === "\t") return character;
    if (punctuation[character]) return punctuation[character];
    const code = character.codePointAt(0) ?? 0;
    return code >= 32 && code <= 255 ? character : "?";
  }).join("");
}

function widthOf(font: PDFFont, text: string, fontSize: number): number {
  return font.widthOfTextAtSize(text, fontSize);
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const output: string[] = [];
  for (const paragraph of printableText(text).split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      output.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && widthOf(font, candidate, fontSize) > maxWidth) {
        output.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    output.push(line);
  }
  return output;
}

function fontFor(fonts: Record<string, PDFFont>, style: { bold?: boolean; italic?: boolean }): PDFFont {
  if (style.bold && style.italic) return fonts.boldItalic;
  if (style.bold) return fonts.bold;
  if (style.italic) return fonts.italic;
  return fonts.normal;
}

function scalarText(data: DocumentRenderData, field: string): string {
  return printableText(data.fields[field]);
}

function fieldText(data: DocumentRenderData, field: string, label?: string): string {
  const value = scalarText(data, field);
  return label ? `${printableText(label)} ${value}` : value;
}

function pageSize(layout: DocumentLayout): [number, number] {
  return layout.pageSize === "A4" ? PageSizes.A4 : PageSizes.Letter;
}

function embedRasterImage(document: PDFDocument, asset: DocumentImageAsset): Promise<PDFImage> {
  if (asset.mimeType === "image/png") return document.embedPng(asset.bytes);
  if (asset.mimeType === "image/jpeg") return document.embedJpg(asset.bytes);
  throw new Error("Unsupported document image format.");
}

export async function renderDocumentPdf(
  layout: DocumentLayout,
  data: DocumentRenderData,
  loadAsset: DocumentAssetLoader,
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle("TernSkool report");
  document.setProducer("TernSkool Worker PDF renderer");
  const fonts = {
    normal: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
    italic: await document.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await document.embedFont(StandardFonts.HelveticaBoldOblique),
  };
  const [pageWidth, pageHeight] = pageSize(layout);
  const margin = layout.margin;
  const contentWidth = pageWidth - margin * 2;
  const assets = new Map<string, PDFImage>();
  const inlineImages = new Map<string, PDFImage>();

  for (const block of layout.blocks) {
    if (block.type !== "image" || assets.has(block.assetId)) continue;
    const asset = await loadAsset(block.assetId);
    assets.set(block.assetId, await embedRasterImage(document, asset));
  }
  for (const row of data.repeats["weekly.days"] ?? []) {
    const rowImages = row["day.attachmentImages"];
    if (!Array.isArray(rowImages)) continue;
    for (const asset of rowImages) {
      if (inlineImages.has(asset.id)) continue;
      inlineImages.set(asset.id, await embedRasterImage(document, asset));
    }
  }

  let page: PDFPage;
  let y = 0;
  let pageCount = 0;
  const createPage = (): PDFPage => {
    if (pageCount >= MAX_PAGES) throw new Error("The generated document exceeds the page limit.");
    pageCount += 1;
    const nextPage = document.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
    return nextPage;
  };
  const ensureSpace = (height: number): void => {
    if (y - height < margin) page = createPage();
  };
  page = createPage();

  function drawTextLine(
    text: string,
    font: PDFFont,
    fontSize: number,
    align: "left" | "center" | "right",
    underline: boolean,
  ): void {
    const line = printableText(text);
    const lineWidth = widthOf(font, line, fontSize);
    const x = align === "center"
      ? margin + Math.max(0, (contentWidth - lineWidth) / 2)
      : align === "right"
        ? margin + Math.max(0, contentWidth - lineWidth)
        : margin;
    page.drawText(line, { x, y: y - fontSize, size: fontSize, font, color: rgb(0, 0, 0) });
    if (underline && lineWidth > 0) {
      page.drawLine({
        start: { x, y: y - fontSize - 1 },
        end: { x: x + lineWidth, y: y - fontSize - 1 },
        thickness: 0.6,
        color: rgb(0, 0, 0),
      });
    }
    y -= fontSize * 1.4;
  }

  function drawParagraph(text: string, style: { fontSize?: number; bold?: boolean; italic?: boolean; underline?: boolean; align?: "left" | "center" | "right" }): void {
    const fontSize = style.fontSize ?? 12;
    const font = fontFor(fonts, style);
    const lines = wrapText(text, font, fontSize, contentWidth);
    for (const line of lines) {
      ensureSpace(fontSize * 1.4);
      drawTextLine(line, font, fontSize, style.align ?? "left", style.underline ?? false);
    }
    y -= fontSize * 0.3;
  }

  type TableCell = { text: string; images: PDFImage[] };
  function tableRows(block: Extract<DocumentBlock, { type: "table" }>): TableCell[][] {
    if (!block.repeat) {
      return (block.rows ?? []).map((row) => row.map((text) => ({ text: printableText(text), images: [] })));
    }
    const source = data.repeats[block.repeat] ?? [];
    return source.map((row) => block.columns.map((column) => {
      const value = column.field ? row[column.field] : undefined;
      const text = value === null || typeof value === "undefined" || typeof value === "string" || typeof value === "number"
        ? printableText(value)
        : "";
      const rowImages = block.repeat === "weekly.days" && column.field === "day.attachmentNames"
        ? row["day.attachmentImages"]
        : undefined;
      return {
        text,
        images: Array.isArray(rowImages)
          ? rowImages.map((asset) => inlineImages.get(asset.id)).filter((image): image is PDFImage => Boolean(image))
          : [],
      };
    }));
  }

  function thumbnailRows(images: PDFImage[], cellWidth: number): number {
    if (images.length === 0) return 0;
    const usableWidth = cellWidth - TABLE_PADDING * 2;
    const imagesPerRow = Math.max(1, Math.floor((usableWidth + IMAGE_THUMBNAIL_GAP) / (IMAGE_THUMBNAIL_SIZE + IMAGE_THUMBNAIL_GAP)));
    return Math.ceil(images.length / imagesPerRow);
  }

  function drawTable(block: Extract<DocumentBlock, { type: "table" }>): void {
    const fontSize = block.style?.fontSize ?? 10;
    const font = fontFor(fonts, block.style ?? {});
    const headers = block.columns.map((column) => printableText(column.header));
    const rows = tableRows(block);
    const cellWidth = contentWidth / block.columns.length;
    const lineHeight = fontSize * 1.3;
    const maximumLinesPerPage = Math.max(1, Math.floor((pageHeight - margin * 2 - 2 * TABLE_PADDING) / lineHeight));

    const drawHeader = (): void => {
      const height = lineHeight + TABLE_PADDING * 2;
      ensureSpace(height);
      for (let column = 0; column < headers.length; column += 1) {
        const x = margin + column * cellWidth;
        page.drawRectangle({
          x, y: y - height, width: cellWidth, height,
          borderColor: rgb(0.25, 0.25, 0.25), borderWidth: 0.6,
        });
        const header = wrapText(headers[column] ?? "", fonts.bold, fontSize, cellWidth - TABLE_PADDING * 2)[0] ?? "";
        page.drawText(header, { x: x + TABLE_PADDING, y: y - TABLE_PADDING - fontSize, size: fontSize, font: fonts.bold });
      }
      y -= height;
    };

    drawHeader();
    for (const row of rows) {
      const wrapped = row.map((cell) => wrapText(cell.text, font, fontSize, cellWidth - TABLE_PADDING * 2));
      const totalLines = Math.max(1, ...wrapped.map((lines) => lines.length));
      const imageRows = Math.max(...row.map((cell) => thumbnailRows(cell.images, cellWidth)));
      const imageHeight = imageRows > 0
        ? imageRows * IMAGE_THUMBNAIL_SIZE + (imageRows - 1) * IMAGE_THUMBNAIL_GAP
        : 0;
      let offset = 0;
      while (offset < totalLines) {
        const segmentImageHeight = offset === 0 ? imageHeight : 0;
        let availableLines = Math.floor((y - margin - segmentImageHeight - TABLE_PADDING * 2) / lineHeight);
        if (availableLines < 1) {
          page = createPage();
          drawHeader();
          availableLines = Math.floor((y - margin - segmentImageHeight - TABLE_PADDING * 2) / lineHeight);
        }
        if (availableLines < 1) throw new Error("A report row is too large to fit on a page.");
        const chunkLines = Math.min(maximumLinesPerPage, availableLines);
        const linesThisPage = Math.min(chunkLines, totalLines - offset);
        const rowHeight = Math.max(linesThisPage * lineHeight, segmentImageHeight) + TABLE_PADDING * 2;
        if (y - rowHeight < margin) {
          page = createPage();
          drawHeader();
        }
        for (let column = 0; column < headers.length; column += 1) {
          const x = margin + column * cellWidth;
          const cell = row[column];
          page.drawRectangle({
            x, y: y - rowHeight, width: cellWidth, height: rowHeight,
            borderColor: rgb(0.55, 0.55, 0.55), borderWidth: 0.45,
          });
          const lines = wrapped[column] ?? [];
          for (let lineIndex = 0; lineIndex < linesThisPage; lineIndex += 1) {
            const text = lines[offset + lineIndex] ?? "";
            page.drawText(text, {
              x: x + TABLE_PADDING,
              y: y - TABLE_PADDING - fontSize - lineIndex * lineHeight,
              size: fontSize,
              font,
              color: rgb(0, 0, 0),
            });
          }
          if (offset === 0 && cell.images.length > 0) {
            const usableWidth = cellWidth - TABLE_PADDING * 2;
            const imagesPerRow = Math.max(1, Math.floor((usableWidth + IMAGE_THUMBNAIL_GAP) / (IMAGE_THUMBNAIL_SIZE + IMAGE_THUMBNAIL_GAP)));
            cell.images.forEach((image, imageIndex) => {
              const imageRow = Math.floor(imageIndex / imagesPerRow);
              const imageColumn = imageIndex % imagesPerRow;
              const boxX = x + TABLE_PADDING + imageColumn * (IMAGE_THUMBNAIL_SIZE + IMAGE_THUMBNAIL_GAP);
              const boxTop = y - TABLE_PADDING - imageRow * (IMAGE_THUMBNAIL_SIZE + IMAGE_THUMBNAIL_GAP);
              const scaled = image.scaleToFit(IMAGE_THUMBNAIL_SIZE, IMAGE_THUMBNAIL_SIZE);
              page.drawImage(image, {
                x: boxX + (IMAGE_THUMBNAIL_SIZE - scaled.width) / 2,
                y: boxTop - (IMAGE_THUMBNAIL_SIZE - scaled.height) / 2 - scaled.height,
                width: scaled.width,
                height: scaled.height,
              });
            });
          }
        }
        y -= rowHeight;
        offset += linesThisPage;
        if (offset < totalLines) {
          page = createPage();
          drawHeader();
        }
      }
    }
    y -= fontSize * 0.5;
  }

  for (const block of layout.blocks) {
    if (block.type === "text") {
      drawParagraph(block.text, block.style ?? {});
    } else if (block.type === "heading") {
      const defaultSize = block.level === 1 ? 22 : block.level === 2 ? 18 : 15;
      drawParagraph(block.text, { fontSize: defaultSize, bold: true, ...block.style });
    } else if (block.type === "field") {
      drawParagraph(fieldText(data, block.field, block.label), block.style ?? {});
    } else if (block.type === "image") {
      const image = assets.get(block.assetId);
      if (!image) continue;
      const width = block.width ?? Math.min(180, contentWidth);
      const height = block.height ?? 90;
      const scaled = image.scaleToFit(Math.min(width, contentWidth), Math.min(height, pageHeight - margin * 2));
      if (block.x !== undefined && block.y !== undefined) {
        page.drawImage(image, {
          x: block.x,
          y: pageHeight - block.y - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
        continue;
      }
      ensureSpace(scaled.height + 8);
      page.drawImage(image, { x: margin, y: y - scaled.height, width: scaled.width, height: scaled.height });
      y -= scaled.height + 8;
    } else {
      drawTable(block);
    }
  }

  return document.save({ useObjectStreams: false });
}
