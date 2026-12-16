import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool";
import { requireAuth } from "../auth/middleware";
import { retrieveForQuery } from "./retrieve";
import { citedIndexes, condenseQuery, streamAnswer } from "./answer";
import type { ChatCitation, ChatMessage, ChatSessionSummary } from "@virallens/shared";

export const chatRouter = Router();
chatRouter.use(requireAuth);

chatRouter.get("/sessions", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, title, created_at FROM chat_sessions WHERE user_id = $1 ORDER BY created_at DESC`,
    [req.userId]
  );
  const sessions: ChatSessionSummary[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    createdAt: r.created_at.toISOString(),
  }));
  res.json({ sessions });
});

chatRouter.post("/sessions", async (req, res) => {
  const title = (req.body?.title as string | undefined)?.trim() || "New chat";
  const { rows } = await pool.query(
    `INSERT INTO chat_sessions (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at`,
    [req.userId, title.slice(0, 200)]
  );
  res.json({
    session: {
      id: rows[0].id,
      title: rows[0].title,
      createdAt: rows[0].created_at.toISOString(),
    },
  });
});

chatRouter.delete("/sessions/:id", async (req, res) => {
  await pool.query(
    `DELETE FROM chat_sessions WHERE id = $1 AND user_id = $2`,
    [req.params.id, req.userId]
  );
  res.json({ ok: true });
});

chatRouter.get("/sessions/:id/messages", async (req, res) => {
  const owned = await assertOwnsSession(req.params.id, req.userId!);
  if (!owned) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const messages = await loadMessages(req.params.id);
  res.json({ messages });
});

const askSchema = z.object({
  content: z.string().min(1).max(4000),
});

chatRouter.post("/sessions/:id/messages", async (req, res) => {
  const sessionId = req.params.id;
  const userId = req.userId!;
  const owned = await assertOwnsSession(sessionId, userId);
  if (!owned) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "bad_input" });
    return;
  }

  // Save the user message first so a client crash during streaming doesn't lose it.
  const userMsg = await pool.query(
    `INSERT INTO chat_messages (session_id, role, content)
     VALUES ($1, 'user', $2) RETURNING id, created_at`,
    [sessionId, parsed.data.content]
  );
  const userMessageId: string = userMsg.rows[0].id;

  // Pull history (older → newer, excluding the just-inserted user turn).
  const histRows = await pool.query(
    `SELECT role, content FROM chat_messages
      WHERE session_id = $1 AND id <> $2
      ORDER BY created_at ASC`,
    [sessionId, userMessageId]
  );
  const history = histRows.rows.map((r) => ({
    role: r.role as "user" | "assistant",
    content: r.content as string,
  }));

  // SSE setup.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send("user_message", { id: userMessageId, createdAt: userMsg.rows[0].created_at });

  try {
    const standalone = await condenseQuery(parsed.data.content, history);
    const chunks = await retrieveForQuery(userId, standalone);

    const citationsPayload: ChatCitation[] = chunks.map((c) => ({
      chunkId: c.chunkId,
      documentId: c.documentId,
      documentName: c.documentName,
      versionNo: c.versionNo,
      pageFrom: c.pageFrom,
      pageTo: c.pageTo,
      snippet: c.text.slice(0, 500),
      source: c.source,
    }));
    send("sources", citationsPayload);

    let answerText = "";
    answerText = await streamAnswer({
      question: parsed.data.content,
      history,
      chunks,
      onDelta: (t) => send("delta", t),
    });

    const used = citedIndexes(answerText, chunks.length);
    const usedCitations = used.map((i) => citationsPayload[i - 1]).filter(Boolean);

    const assistant = await pool.query(
      `INSERT INTO chat_messages (session_id, role, content)
       VALUES ($1, 'assistant', $2) RETURNING id, created_at`,
      [sessionId, answerText]
    );
    const assistantId: string = assistant.rows[0].id;

    if (used.length > 0) {
      const values: any[] = [];
      const placeholders: string[] = [];
      used.forEach((idx, i) => {
        const c = chunks[idx - 1];
        values.push(assistantId, c.chunkId, i, c.score);
        placeholders.push(`($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`);
      });
      await pool.query(
        `INSERT INTO message_citations (message_id, chunk_id, ord, score)
         VALUES ${placeholders.join(",")}
         ON CONFLICT DO NOTHING`,
        values
      );
    }

    send("done", {
      assistantMessageId: assistantId,
      createdAt: assistant.rows[0].created_at,
      citedIndexes: used,
      citations: usedCitations,
    });
    res.end();
  } catch (err: any) {
    console.error("[chat] stream failed", err);
    send("error", { message: String(err?.message ?? "stream failed") });
    res.end();
  }
});

async function assertOwnsSession(id: string, userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM chat_sessions WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  return rows.length > 0;
}

async function loadMessages(sessionId: string): Promise<ChatMessage[]> {
  const { rows } = await pool.query(
    `SELECT m.id, m.role, m.content, m.created_at,
            c.id AS chunk_id, c.page_from, c.page_to, c.text AS snippet, c.source,
            dv.version_no,
            d.id AS document_id, d.name AS document_name,
            mc.ord
       FROM chat_messages m
       LEFT JOIN message_citations mc ON mc.message_id = m.id
       LEFT JOIN chunks c              ON c.id = mc.chunk_id
       LEFT JOIN document_versions dv  ON dv.id = c.document_version_id
       LEFT JOIN documents d           ON d.id = dv.document_id
      WHERE m.session_id = $1
      ORDER BY m.created_at ASC, mc.ord ASC`,
    [sessionId]
  );
  const map = new Map<string, ChatMessage>();
  for (const r of rows) {
    let msg = map.get(r.id);
    if (!msg) {
      msg = {
        id: r.id,
        role: r.role,
        content: r.content,
        createdAt: r.created_at.toISOString(),
        citations: [],
      };
      map.set(r.id, msg);
    }
    if (r.chunk_id) {
      msg.citations.push({
        chunkId: r.chunk_id,
        documentId: r.document_id,
        documentName: r.document_name,
        versionNo: r.version_no,
        pageFrom: r.page_from,
        pageTo: r.page_to,
        snippet: (r.snippet as string).slice(0, 500),
        source: r.source,
      });
    }
  }
  return [...map.values()];
}
