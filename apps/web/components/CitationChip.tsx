"use client";
import type { ChatCitation } from "@virallens/shared";

export function CitationChip({
  index,
  citation,
  onClick,
}: {
  index: number;
  citation: ChatCitation;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1 rounded-full border border-ink-200 bg-ink-50 px-2 py-0.5 text-[11px] hover:border-brand hover:text-brand"
      title={`${citation.documentName} · v${citation.versionNo} · p.${citation.pageFrom}`}
    >
      <span className="rounded bg-brand/15 px-1 text-[10px] font-semibold text-brand">{index}</span>
      <span className="max-w-[160px] truncate">{citation.documentName}</span>
      <span className="text-ink-500">p.{citation.pageFrom}</span>
      {citation.source === "ocr" && (
        <span className="rounded bg-amber-100 px-1 text-[9px] text-amber-700">OCR</span>
      )}
    </button>
  );
}

export function CitationDrawer({
  citation,
  onClose,
}: {
  citation: ChatCitation;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="flex-1 bg-black/20" onClick={onClose} />
      <aside className="w-[420px] overflow-y-auto bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">{citation.documentName}</div>
            <div className="text-xs text-ink-500">
              v{citation.versionNo} · page {citation.pageFrom}
              {citation.pageTo !== citation.pageFrom && `–${citation.pageTo}`}
              {citation.source === "ocr" && (
                <span className="ml-2 rounded bg-amber-100 px-1 py-0.5 text-[10px] text-amber-700">
                  Extracted via OCR
                </span>
              )}
            </div>
          </div>
          <button className="btn btn-ghost text-xs" onClick={onClose}>Close</button>
        </div>
        <div className="whitespace-pre-wrap rounded border border-ink-200 bg-ink-50 p-3 text-sm leading-relaxed">
          {citation.snippet}
        </div>
      </aside>
    </div>
  );
}
