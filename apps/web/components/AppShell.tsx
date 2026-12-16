"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ChatSessionSummary, DocumentSummary } from "@virallens/shared";
import { DocList } from "./DocList";
import { ChatPane } from "./ChatPane";

export function AppShell({ email }: { email: string }) {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);

  async function refreshDocs() {
    const r = await fetch("/api/documents", { credentials: "include" });
    if (r.ok) {
      const j = await r.json();
      setDocs(j.documents);
    }
  }
  async function refreshSessions() {
    const r = await fetch("/api/chat/sessions", { credentials: "include" });
    if (r.ok) {
      const j = await r.json();
      setSessions(j.sessions);
      if (!activeSession && j.sessions.length > 0) setActiveSession(j.sessions[0].id);
    }
  }

  useEffect(() => {
    refreshDocs();
    refreshSessions();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll while any doc is still being processed.
  useEffect(() => {
    const anyPending = docs.some((d) =>
      d.versions.some((v) => v.status !== "ready" && v.status !== "failed")
    );
    if (!anyPending) return;
    const t = setInterval(refreshDocs, 2000);
    return () => clearInterval(t);
  }, [docs]);

  async function newChat() {
    const r = await fetch("/api/chat/sessions", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "New chat" }),
    });
    const j = await r.json();
    setSessions((s) => [j.session, ...s]);
    setActiveSession(j.session.id);
  }

  async function deleteSession(id: string) {
    await fetch(`/api/chat/sessions/${id}`, { method: "DELETE", credentials: "include" });
    setSessions((s) => s.filter((x) => x.id !== id));
    if (activeSession === id) setActiveSession(null);
  }

  async function signOut() {
    await fetch("/auth/logout", { method: "POST", credentials: "include" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="grid h-screen grid-cols-[320px_1fr] bg-ink-50">
      <aside className="flex min-h-0 flex-col border-r border-ink-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="text-sm font-semibold">ViralLens</div>
          <button className="btn btn-ghost text-xs" onClick={signOut}>Sign out</button>
        </div>
        <div className="truncate px-4 pb-3 text-xs text-ink-500">{email}</div>

        <div className="border-t border-ink-200 px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Documents</h2>
          </div>
          <DocList docs={docs} onChanged={refreshDocs} />
        </div>

        <div className="mt-2 border-t border-ink-200 px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Chats</h2>
            <button className="btn btn-ghost text-xs" onClick={newChat}>+ New</button>
          </div>
          <ul className="space-y-1">
            {sessions.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => setActiveSession(s.id)}
                  className={`group flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm ${
                    activeSession === s.id ? "bg-brand-soft text-brand" : "hover:bg-ink-100"
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  <span
                    className="ml-2 cursor-pointer text-[11px] text-ink-300 opacity-0 group-hover:opacity-100 hover:text-red-500"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSession(s.id);
                    }}
                  >
                    ✕
                  </span>
                </button>
              </li>
            ))}
            {sessions.length === 0 && (
              <li className="text-xs text-ink-500">No chats yet. Start one.</li>
            )}
          </ul>
        </div>
      </aside>

      <section className="min-h-0">
        {activeSession ? (
          <ChatPane
            key={activeSession}
            sessionId={activeSession}
            onFirstMessage={(title) => {
              setSessions((all) =>
                all.map((s) => (s.id === activeSession ? { ...s, title } : s))
              );
            }}
            hasReadyDocs={docs.some((d) => d.currentVersion)}
          />
        ) : (
          <EmptyChat onNew={newChat} hasReadyDocs={docs.some((d) => d.currentVersion)} />
        )}
      </section>
    </div>
  );
}

function EmptyChat({ onNew, hasReadyDocs }: { onNew: () => void; hasReadyDocs: boolean }) {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="text-center">
        <h2 className="text-xl font-semibold">Chat with your documents</h2>
        <p className="mt-2 max-w-sm text-sm text-ink-500">
          {hasReadyDocs
            ? "Start a new chat. Answers come only from your uploads, with citations."
            : "Upload a PDF, DOCX, TXT or MD on the left to get started."}
        </p>
        <button className="btn btn-primary mt-4" onClick={onNew}>Start a chat</button>
      </div>
    </div>
  );
}
