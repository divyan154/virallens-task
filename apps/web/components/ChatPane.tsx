"use client";
import { useEffect, useRef, useState } from "react";
import type { ChatCitation, ChatMessage } from "@virallens/shared";
import { CitationChip, CitationDrawer } from "./CitationChip";

interface Props {
  sessionId: string;
  onFirstMessage: (title: string) => void;
  hasReadyDocs: boolean;
}

interface StreamingState {
  content: string;
  sources: ChatCitation[];
  citedIndexes: number[];
}

export function ChatPane({ sessionId, onFirstMessage, hasReadyDocs }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const [drawer, setDrawer] = useState<ChatCitation | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await fetch(`/api/chat/sessions/${sessionId}/messages`, { credentials: "include" });
      if (!r.ok) return;
      const j = await r.json();
      if (alive) setMessages(j.messages);
    })();
    return () => { alive = false; };
  }, [sessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content || streaming) return;
    setInput("");
    const isFirst = messages.length === 0;

    // Optimistic user message.
    const optimistic: ChatMessage = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content,
      createdAt: new Date().toISOString(),
      citations: [],
    };
    setMessages((m) => [...m, optimistic]);
    setStreaming({ content: "", sources: [], citedIndexes: [] });

    try {
      const r = await fetch(`/api/chat/sessions/${sessionId}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!r.ok || !r.body) throw new Error("stream failed");

      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let state: StreamingState = { content: "", sources: [], citedIndexes: [] };
      let done = false;

      while (!done) {
        const { value, done: finished } = await reader.read();
        done = finished;
        if (value) buffer += decoder.decode(value, { stream: true });

        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const raw = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const ev = parseSse(raw);
          if (!ev) continue;
          if (ev.event === "sources") {
            state = { ...state, sources: ev.data as ChatCitation[] };
            setStreaming({ ...state });
          } else if (ev.event === "delta") {
            state = { ...state, content: state.content + (ev.data as string) };
            setStreaming({ ...state });
          } else if (ev.event === "done") {
            const payload = ev.data as { assistantMessageId: string; createdAt: string; citedIndexes: number[]; citations: ChatCitation[] };
            setStreaming(null);
            setMessages((prev) => [
              ...prev.filter((m) => m.id !== optimistic.id),
              { ...optimistic, id: `u-${payload.assistantMessageId}` },
              {
                id: payload.assistantMessageId,
                role: "assistant",
                content: state.content,
                createdAt: payload.createdAt,
                citations: payload.citations,
              },
            ]);
            if (isFirst) {
              onFirstMessage(content.slice(0, 60));
            }
          } else if (ev.event === "error") {
            throw new Error((ev.data as any).message || "stream failed");
          }
        }
      }
    } catch (err) {
      setStreaming(null);
      setMessages((m) => [
        ...m,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: "Sorry — the request failed. Try again.",
          createdAt: new Date().toISOString(),
          citations: [],
        },
      ]);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && !streaming && (
            <div className="rounded-lg border border-dashed border-ink-200 p-6 text-center text-sm text-ink-500">
              {hasReadyDocs
                ? "Ask something about your documents. Every answer will cite the source."
                : "Upload a document on the left first. Answers only come from your uploads."}
            </div>
          )}
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} onOpenCitation={setDrawer} />
          ))}
          {streaming && (
            <MessageBubble
              message={{
                id: "streaming",
                role: "assistant",
                content: streaming.content || "…",
                createdAt: new Date().toISOString(),
                citations: streaming.sources,
              }}
              onOpenCitation={setDrawer}
              streaming
            />
          )}
          <div ref={endRef} />
        </div>
      </div>

      <form onSubmit={send} className="border-t border-ink-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-3xl gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(e as any);
              }
            }}
            placeholder={hasReadyDocs ? "Ask about your documents…" : "Upload a document first"}
            className="input min-h-[48px] max-h-40 flex-1 resize-y"
            disabled={!!streaming}
          />
          <button className="btn btn-primary" disabled={!input.trim() || !!streaming}>
            Send
          </button>
        </div>
      </form>

      {drawer && <CitationDrawer citation={drawer} onClose={() => setDrawer(null)} />}
    </div>
  );
}

function MessageBubble({
  message,
  onOpenCitation,
  streaming,
}: {
  message: ChatMessage;
  onOpenCitation: (c: ChatCitation) => void;
  streaming?: boolean;
}) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`${
          isUser ? "bg-brand text-white" : "bg-white border border-ink-200"
        } max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap`}
      >
        {renderWithCitations(message.content, message.citations, onOpenCitation)}
        {streaming && <span className="ml-1 animate-pulse">▌</span>}
        {!isUser && message.citations.length > 0 && !streaming && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink-100 pt-2">
            {message.citations.map((c, i) => (
              <CitationChip key={c.chunkId} index={i + 1} citation={c} onClick={() => onOpenCitation(c)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function renderWithCitations(
  text: string,
  citations: ChatCitation[],
  onClick: (c: ChatCitation) => void
): React.ReactNode {
  if (citations.length === 0) return text;
  const parts: React.ReactNode[] = [];
  const re = /\[([0-9](?:\s*,\s*[0-9])*)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const nums = m[1].split(",").map((s) => Number(s.trim()));
    for (const n of nums) {
      const c = citations[n - 1];
      if (c) {
        parts.push(
          <button
            key={`c-${key++}`}
            onClick={() => onClick(c)}
            className="mx-0.5 inline-flex items-center rounded bg-brand/15 px-1 text-[10px] font-semibold text-brand hover:bg-brand/25"
          >
            {n}
          </button>
        );
      } else {
        parts.push(
          <span key={`g-${key++}`} className="mx-0.5 rounded bg-ink-100 px-1 text-[10px] text-ink-500">
            source removed
          </span>
        );
      }
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function parseSse(raw: string): { event: string; data: any } | null {
  const lines = raw.split("\n");
  let event = "message";
  let data = "";
  for (const line of lines) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!data) return null;
  try {
    return { event, data: JSON.parse(data) };
  } catch {
    return null;
  }
}
