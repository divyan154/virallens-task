import fs from "node:fs/promises";
import mammoth from "mammoth";

// pdfjs-dist ships only a .mjs legacy build. Node refuses to require() an
// ESM graph that uses top-level await, and TypeScript's `module: commonjs`
// rewrites a plain `await import()` back to require() — defeating the point.
// Wrapping import() in a Function hides it from the TS compiler so Node's
// native ESM loader runs at runtime. Same trick as in ingest/ocr.ts.
const importEsm = new Function("m", "return import(m)") as (
  m: string
) => Promise<any>;

export interface ParsedPage {
  pageNo: number;
  text: string;
  source: "text" | "ocr";
}

export interface ParseResult {
  pages: ParsedPage[];
  usedOcr: boolean;
}

const MIN_TEXT_CHARS_PER_PAGE = 100;

/**
 * Parse a file into per-page text. For PDFs we try the text layer first
 * (fast, exact), then fall back to OCR for pages whose text layer is empty
 * or nearly empty (`< MIN_TEXT_CHARS_PER_PAGE`).
 *
 * The heuristic is per-page, not whole-doc, so a report with a few scanned
 * appendix pages gets exact text everywhere else and OCR only where needed.
 */
export async function parseFile(
  filePath: string,
  mime: string,
  filename: string
): Promise<ParseResult> {
  const ext = filename.toLowerCase().split(".").pop() ?? "";

  if (mime === "application/pdf" || ext === "pdf") {
    return parsePdf(filePath);
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === "docx"
  ) {
    const buf = await fs.readFile(filePath);
    const { value } = await mammoth.extractRawText({ buffer: buf });
    return { pages: [{ pageNo: 1, text: value, source: "text" }], usedOcr: false };
  }
  if (mime.startsWith("text/") || ext === "txt" || ext === "md") {
    const text = await fs.readFile(filePath, "utf8");
    return { pages: [{ pageNo: 1, text, source: "text" }], usedOcr: false };
  }
  throw new Error(`unsupported file type: ${mime || ext}`);
}

async function parsePdf(filePath: string): Promise<ParseResult> {
  // pdfjs-dist ships as an ESM module in v4; use the legacy build for Node.
  const pdfjs: any = await importEsm("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await fs.readFile(filePath));
  const doc = await pdfjs.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
  }).promise;

  const pages: ParsedPage[] = [];
  const ocrNeeded: number[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((it: any) => ("str" in it ? it.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length >= MIN_TEXT_CHARS_PER_PAGE) {
      pages.push({ pageNo: i, text, source: "text" });
    } else {
      ocrNeeded.push(i);
      pages.push({ pageNo: i, text: "", source: "ocr" }); // placeholder
    }
    page.cleanup();
  }

  let usedOcr = false;
  if (ocrNeeded.length > 0) {
    const { ocrPages } = await import("./ocr");
    const ocrResults = await ocrPages(filePath, ocrNeeded);
    for (const r of ocrResults) {
      const idx = pages.findIndex((p) => p.pageNo === r.pageNo);
      if (idx >= 0) pages[idx] = { pageNo: r.pageNo, text: r.text, source: "ocr" };
    }
    usedOcr = ocrResults.some((r) => r.text.length > 0);
  }

  await doc.destroy();
  // Drop pages that still have no text (e.g. a truly blank scanned page).
  const filtered = pages.filter((p) => p.text.trim().length > 20);
  return { pages: filtered, usedOcr };
}
