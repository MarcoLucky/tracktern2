import { PDFDocument } from "pdf-lib";
import { RequestError } from "@/server/http";

function invalid() {
  return new RequestError(415, "INVALID_REPORT_IMAGE", "Choose a valid JPEG or PNG image up to 4096 pixels per side and 4 megapixels.");
}
function dimensions(width: number, height: number) {
  if (!width || !height || width > 4096 || height > 4096 || width * height > 4_194_304) throw invalid();
}

export async function validateReportImage(bytes: Uint8Array, mime: string) {
  try {
    const pdf = await PDFDocument.create();
    if (mime === "image/png") {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const width = view.getUint32(16), height = view.getUint32(20);
      dimensions(width, height);
      // Bound inflate before passing IDAT data to the PDF renderer. Accept static,
      // non-interlaced 8-bit PNGs produced by the editor.
      if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 || bytes[24] !== 8 || bytes[28] !== 0) throw invalid();
      const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
      if (!channels[bytes[25]]) throw invalid();
      const expected = height * (width * channels[bytes[25]] + 1);
      const parts: ArrayBuffer[] = [];
      let end = false;
      for (let offset = 8; offset + 12 <= bytes.length;) {
        const length = view.getUint32(offset), type = view.getUint32(offset + 4);
        if (offset + 12 + length > bytes.length || [0x6163544c, 0x69434350, 0x7a545874, 0x69545874].includes(type) || (type === 0x49484452 && offset !== 8)) throw invalid();
        if (type === 0x49444154) parts.push(Uint8Array.from(bytes.subarray(offset + 8, offset + 8 + length)).buffer);
        offset += 12 + length;
        if (type === 0x49454e44) { end = offset === bytes.length; break; }
      }
      if (!end || !parts.length) throw invalid();
      const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
      let decoded = 0;
      for (; ;) {
        const { done, value } = await reader.read();
        if (done) break;
        decoded += value.byteLength;
        if (decoded > expected) { await reader.cancel(); throw invalid(); }
      }
      if (decoded !== expected) throw invalid();
      await pdf.embedPng(bytes);
    } else if (mime === "image/jpeg") {
      if (bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) throw invalid();
      const image = await pdf.embedJpg(bytes);
      dimensions(image.width, image.height);
    } else throw invalid();
  } catch { throw invalid(); }
}
