import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import tesseract from "node-tesseract-ocr";

// pdf-to-img is ESM-only and uses top-level await. Node 20 refuses to
// require() such a graph, and TypeScript's `module: commonjs` rewrites a
// plain `await import("pdf-to-img")` back to require() too. Wrapping the
// import() in a `new Function` keeps the string hidden from the TS compiler,
// so Node's native dynamic import runs at runtime.
const importEsm = new Function("m", "return import(m)") as (
  m: string
) => Promise<{ pdf: (src: string, opts?: { scale?: number }) => Promise<AsyncIterable<Buffer>> }>;

export interface OcrPage {
  pageNo: number;
  text: string;
}

/**
 * OCR a specific subset of pages of a PDF. We rasterize each page to a PNG
 * with pdf-to-img (poppler under the hood) and then run tesseract on it.
 * Scratch files live in a per-run temp dir and are cleaned up at the end.
 */
export async function ocrPages(
  pdfPath: string,
  pageNos: number[]
): Promise<OcrPage[]> {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "vl-ocr-"));
  try {
    const { pdf } = await importEsm("pdf-to-img");
    const doc = await pdf(pdfPath, { scale: 2 });
    const wanted = new Set(pageNos);
    const out: OcrPage[] = [];
    let i = 0;
    for await (const png of doc) {
      i += 1;
      if (!wanted.has(i)) continue;
      const imgPath = path.join(scratch, `p${i}.png`);
      await fs.writeFile(imgPath, png);
      try {
        const text = await tesseract.recognize(imgPath, {
          lang: "eng",
          oem: 1,
          psm: 3,
        });
        out.push({ pageNo: i, text: text.trim() });
      } catch (err) {
        console.error("[ocr] page failed", i, err);
        out.push({ pageNo: i, text: "" });
      }
    }
    return out;
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}
