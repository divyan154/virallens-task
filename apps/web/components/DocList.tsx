"use client";
import { useRef, useState } from "react";
import type { DocumentSummary } from "@virallens/shared";

export function DocList({ docs, onChanged }: { docs: DocumentSummary[]; onChanged: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setErr(null);
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        const r = await fetch("/api/documents", {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({ error: "upload_failed" }));
          setErr(uploadError(j.error, j.detail));
          break;
        }
      }
      onChanged();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function del(id: string, name: string) {
    if (!confirm(`Delete “${name}” and all its data? This cannot be undone.`)) return;
    await fetch(`/api/documents/${id}`, { method: "DELETE", credentials: "include" });
    onChanged();
  }

  return (
    <div>
      <label
        className="mb-3 flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-ink-200 px-3 py-4 text-center text-xs text-ink-500 hover:border-brand/60 hover:text-brand"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          upload(e.dataTransfer.files);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          multiple
          accept=".pdf,.docx,.txt,.md"
          onChange={(e) => upload(e.target.files)}
        />
        {busy ? "Uploading…" : "Drop files or click to upload"}
        <span className="mt-1 text-[10px] text-ink-300">PDF · DOCX · TXT · MD · up to 50 MB</span>
      </label>
      {err && <p className="mb-2 text-xs text-red-600">{err}</p>}

      <ul className="space-y-2">
        {docs.length === 0 && <li className="text-xs text-ink-500">No documents yet.</li>}
        {docs.map((d) => (
          <li key={d.id} className="rounded border border-ink-200 p-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{d.name}</div>
                <div className="mt-0.5 text-[11px] text-ink-500">
                  {d.versions.length} version{d.versions.length !== 1 && "s"}
                  {d.currentVersion && <> · active v{d.currentVersion.versionNo}</>}
                </div>
              </div>
              <button
                onClick={() => del(d.id, d.name)}
                className="text-[11px] text-ink-300 hover:text-red-500"
                title="Delete document"
              >
                Delete
              </button>
            </div>
            <ul className="mt-1.5 space-y-0.5">
              {d.versions.slice(0, 3).map((v) => (
                <li key={v.id} className="flex items-center justify-between text-[11px] text-ink-500">
                  <span>v{v.versionNo} · {statusLabel(v.status)}</span>
                  <span>
                    {v.usedOcr && <span className="mr-2 rounded bg-amber-100 px-1 text-amber-700">OCR</span>}
                    {v.status === "ready" && <>{v.chunkCount} chunks</>}
                    {v.status === "failed" && <span className="text-red-500">{v.statusError?.slice(0,60)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function statusLabel(s: string): string {
  switch (s) {
    case "pending": return "queued";
    case "parsing": return "parsing";
    case "embedding": return "embedding";
    case "ready": return "ready";
    case "failed": return "failed";
    default: return s;
  }
}

function uploadError(code: string | undefined, detail?: string): string {
  switch (code) {
    case "unsupported_type": return `Unsupported file type ${detail ?? ""}. Use PDF, DOCX, TXT, or MD.`;
    case "no_file": return "No file selected.";
    default: return "Upload failed. Try again.";
  }
}
