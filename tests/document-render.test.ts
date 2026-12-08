import { readFile } from "node:fs/promises";
import { PDFDocument, PDFPage } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { validateDocumentLayout } from "../src/server/documents/layout";
import { renderDocumentPdf } from "../src/server/documents/render";

const logoAssetId = "a0a00000-0000-4000-8000-000000000001";

describe("document format validation", () => {
  it("rejects unsafe markup and fields outside the selected format catalog", () => {
    expect(() => validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      pageSize: "LETTER",
      margin: 48,
      blocks: [{ type: "text", text: "<script>alert(1)</script>" }],
    })).toThrow();

    expect(() => validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      pageSize: "LETTER",
      margin: 48,
      blocks: [{ type: "field", field: "attendance.secret" }],
    })).toThrow();
  });

  it("rejects partial or out-of-page image placement coordinates", () => {
    const base = {
      pageSize: "LETTER",
      margin: 48,
      blocks: [{ type: "image", assetId: logoAssetId, width: 120, height: 60 }],
    };
    expect(() => validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      ...base,
      blocks: [{ ...base.blocks[0], x: 80 }],
    })).toThrow();
    expect(() => validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      ...base,
      blocks: [{ ...base.blocks[0], x: 450, y: 80 }],
    })).toThrow();
    expect(validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      ...base,
      blocks: [{ ...base.blocks[0], x: 80, y: 100 }],
    }).blocks[0]).toMatchObject({ type: "image", x: 80, y: 100 });
  });
});

describe("Worker-compatible document PDF renderer", () => {
  it("renders a positioned image at its saved page coordinates", async () => {
    const logoBytes = new Uint8Array(await readFile(new URL("../public/images/header.png", import.meta.url)));
    const spy = vi.spyOn(PDFPage.prototype, "drawImage");
    try {
      await renderDocumentPdf(validateDocumentLayout("MONTHLY_DTR", {
        pageSize: "LETTER",
        margin: 48,
        blocks: [{ type: "image", assetId: logoAssetId, width: 120, height: 60, x: 80, y: 100 }],
      }), { fields: {}, repeats: {} }, async () => ({ mimeType: "image/png", bytes: logoBytes }));
      const document = await PDFDocument.create();
      const image = await document.embedPng(logoBytes);
      const scaled = image.scaleToFit(120, 60);
      expect(spy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        x: 80,
        y: 792 - 100 - scaled.height,
        width: scaled.width,
        height: scaled.height,
      }));
    } finally {
      spy.mockRestore();
    }
  });

  it("renders a logo, styled fields and a paginated repeating table into a readable PDF", async () => {
    const logoBytes = new Uint8Array(await readFile(new URL("../public/images/header.png", import.meta.url)));
    const activities = "Prepared the weekly deliverables and documented the results. ".repeat(200);
    const layout = validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
      pageSize: "LETTER",
      margin: 48,
      blocks: [
        { type: "heading", level: 1, text: "Weekly accomplishment report" },
        { type: "field", field: "week.label", label: "Week:", style: { bold: true, align: "center" } },
        { type: "image", assetId: logoAssetId, width: 120, height: 60, alt: "TernSkool logo" },
        {
          type: "table",
          repeat: "weekly.days",
          columns: [
            { header: "Date", field: "day.date" },
            { header: "Title", field: "day.title" },
            { header: "Activities", field: "day.activities" },
          ],
        },
      ],
    });

    const pdfBytes = await renderDocumentPdf(layout, {
      fields: { "week.label": "November 16–22, 2026" },
      repeats: {
        "weekly.days": [
          { "day.date": "2026-11-16", "day.title": "Planning", "day.activities": activities },
        ],
      },
    }, async (assetId) => {
      expect(assetId).toBe(logoAssetId);
      return { mimeType: "image/png", bytes: logoBytes };
    });

    const pdf = await PDFDocument.load(pdfBytes);
    expect(pdf.getTitle()).toBe("TernSkool report");
    expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(pdf.getPageCount()).toBeLessThanOrEqual(20);
  });

  it("embeds daily image attachments in the weekly attachment table cell", async () => {
    const imageBytes = new Uint8Array(await readFile(new URL("../public/images/header.png", import.meta.url)));
    const spy = vi.spyOn(PDFPage.prototype, "drawImage");
    try {
      await renderDocumentPdf(validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", {
        pageSize: "LETTER",
        margin: 48,
        blocks: [{
          type: "table",
          repeat: "weekly.days",
          columns: [
            { header: "Date", field: "day.date" },
            { header: "Image", field: "day.attachmentNames" },
          ],
        }],
      }), {
        fields: {},
        repeats: {
          "weekly.days": [{
            "day.date": "2026-11-23",
            "day.attachmentNames": "",
            "day.attachmentImages": [{ id: "daily-image-a", mimeType: "image/png", bytes: imageBytes }],
          }],
        },
      }, async () => {
        throw new Error("No document logo is expected.");
      });

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0]?.[0]).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
    } finally {
      spy.mockRestore();
    }
  });
});
