import type { ParsedPage } from "./parse";

export interface Chunk {
  ord: number;
  text: string;
  pageFrom: number;
  pageTo: number;
  charFrom: number;
  charTo: number;
  source: "text" | "ocr";
}

/**
 * Chunk pages into ~800-token windows with ~100-token overlap. We approximate
 * tokens as 4 chars, which is close enough for English prose and avoids a
 * dependency on a tokenizer binary.
 *
 * Each chunk carries page bounds and absolute char offsets so citations can
 * point to a real place inside the document version.
 */
export function chunkPages(pages: ParsedPage[]): Chunk[] {
  const APPROX_TOKENS = 800;
  const OVERLAP_TOKENS = 100;
  const CHARS_PER_TOKEN = 4;
  const WINDOW = APPROX_TOKENS * CHARS_PER_TOKEN;
  const OVERLAP = OVERLAP_TOKENS * CHARS_PER_TOKEN;

  // Build one flat buffer plus a map from absolute char offset → page number.
  let full = "";
  const pageByOffset: { start: number; end: number; pageNo: number; source: "text" | "ocr" }[] = [];
  for (const p of pages) {
    const start = full.length;
    full += p.text + "\n\n";
    pageByOffset.push({ start, end: full.length, pageNo: p.pageNo, source: p.source });
  }

  const chunks: Chunk[] = [];
  let ord = 0;
  let cursor = 0;
  while (cursor < full.length) {
    const end = Math.min(cursor + WINDOW, full.length);
    let cut = end;
    if (end < full.length) {
      // Prefer a paragraph or sentence boundary within the last 20% of the window.
      const tail = full.slice(cursor + Math.floor(WINDOW * 0.8), end);
      const para = tail.lastIndexOf("\n\n");
      const sent = Math.max(tail.lastIndexOf(". "), tail.lastIndexOf("? "), tail.lastIndexOf("! "));
      const pick = para >= 0 ? para : sent;
      if (pick >= 0) cut = cursor + Math.floor(WINDOW * 0.8) + pick;
    }
    const slice = full.slice(cursor, cut).trim();
    if (slice.length > 0) {
      const pageFrom = pageAt(pageByOffset, cursor);
      const pageTo = pageAt(pageByOffset, cut - 1);
      const source = anyOcrBetween(pageByOffset, cursor, cut) ? "ocr" : "text";
      chunks.push({
        ord: ord++,
        text: slice,
        pageFrom,
        pageTo,
        charFrom: cursor,
        charTo: cut,
        source,
      });
    }
    if (cut >= full.length) break;
    cursor = Math.max(cut - OVERLAP, cursor + 1);
  }
  return chunks;
}

function pageAt(
  map: { start: number; end: number; pageNo: number }[],
  offset: number
): number {
  for (const m of map) if (offset >= m.start && offset < m.end) return m.pageNo;
  return map[map.length - 1]?.pageNo ?? 1;
}

function anyOcrBetween(
  map: { start: number; end: number; source: "text" | "ocr" }[],
  from: number,
  to: number
): boolean {
  for (const m of map) {
    if (m.end <= from) continue;
    if (m.start >= to) break;
    if (m.source === "ocr") return true;
  }
  return false;
}
