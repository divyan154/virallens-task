import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { createCanvas } from "canvas";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// Import the COMPILED CommonJS output so the test runs against exactly what
// `node dist/index.js` runs in the container. Importing the .ts source would
// pass under vitest's ESM loader while the shipped build still crashed.
// `pretest` runs tsc so the dist/ files are always fresh.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { parseFile } = require(path.join(
  __dirname,
  "..",
  "..",
  "dist",
  "ingest",
  "parse.js"
)) as typeof import("./parse");

const SCAN_TEXT = "Scanned ViralLens document";

// Guard the OCR test on an actual tesseract binary being on the host. In CI /
// Docker the Dockerfile installs tesseract-ocr; on a bare dev box we skip it
// rather than dress up the failure.
let hasTesseract = false;
try {
  execSync("tesseract --version", { stdio: "ignore" });
  hasTesseract = true;
} catch {
  hasTesseract = false;
}

describe("parseFile", () => {
  let scratch = "";

  beforeAll(async () => {
    scratch = await fs.mkdtemp(path.join(os.tmpdir(), "vl-parse-test-"));
  });
  afterAll(async () => {
    await fs.rm(scratch, { recursive: true, force: true });
  });

  it("extracts text from a text-layer PDF without tripping the pdfjs ESM loader", async () => {
    const pdf = await textLayerPdf([
      "ViralLens test document",
      "Section 1: The quick brown fox jumps over the lazy dog.",
      "Section 2: Monosodium glutamate is sometimes added to broth.",
    ]);
    const file = path.join(scratch, "text.pdf");
    await fs.writeFile(file, pdf);

    const result = await parseFile(file, "application/pdf", "text.pdf");
    expect(result.usedOcr).toBe(false);
    expect(result.pages.length).toBeGreaterThan(0);
    expect(result.pages[0].source).toBe("text");
    expect(result.pages[0].text.toLowerCase()).toContain("quick brown fox");
  });

  it.skipIf(!hasTesseract)(
    "falls back to OCR on a scanned PDF and recovers text",
    async () => {
      const pdf = await scannedPdf(SCAN_TEXT);
      const file = path.join(scratch, "scan.pdf");
      await fs.writeFile(file, pdf);

      const result = await parseFile(file, "application/pdf", "scan.pdf");
      expect(result.usedOcr).toBe(true);
      expect(result.pages.length).toBeGreaterThan(0);
      expect(result.pages[0].source).toBe("ocr");
      // Tesseract isn't perfect, but it ought to catch the first word.
      expect(result.pages[0].text.toLowerCase()).toContain("scanned");
    },
    30_000
  );
});

async function textLayerPdf(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  let y = 740;
  for (const line of lines) {
    page.drawText(line, { x: 60, y, size: 14, font, color: rgb(0, 0, 0) });
    y -= 24;
  }
  return doc.save();
}

async function scannedPdf(text: string): Promise<Uint8Array> {
  const W = 1200;
  const H = 400;
  const cvs = createCanvas(W, H);
  const ctx = cvs.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "black";
  ctx.font = "bold 72px sans-serif";
  ctx.fillText(text, 40, 220);
  const png = cvs.toBuffer("image/png");

  const doc = await PDFDocument.create();
  const img = await doc.embedPng(png);
  const page = doc.addPage([W, H]);
  page.drawImage(img, { x: 0, y: 0, width: W, height: H });
  return doc.save();
}
