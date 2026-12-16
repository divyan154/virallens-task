import { Router } from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool";
import { env } from "../env";
import { requireAuth } from "../auth/middleware";
import { ensureDirFor, removeDocDir, storagePathFor } from "../storage/paths";
import { COLLECTION, qdrant } from "../qdrant/client";
import { ingestVersion } from "../ingest/pipeline";
import type { DocumentSummary } from "@virallens/shared";

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes },
});

const ALLOWED_EXT = new Set(["pdf", "docx", "txt", "md"]);

documentsRouter.post("/", upload.single("file"), async (req, res) => {
  const userId = req.userId!;
  const f = req.file;
  if (!f) {
    res.status(400).json({ error: "no_file" });
    return;
  }
  const name = (req.body?.name as string | undefined)?.trim() || f.originalname;
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    res.status(415).json({ error: "unsupported_type", detail: `.${ext}` });
    return;
  }

  const sha256 = crypto.createHash("sha256").update(f.buffer).digest("hex");

  const client = await pool.connect();
  let versionId = "";
  let docId = "";
  let storagePath = "";
  try {
    await client.query("BEGIN");

    const existing = await client.query(
      `SELECT id FROM documents WHERE user_id = $1 AND name = $2 AND deleted_at IS NULL`,
      [userId, name]
    );
    if (existing.rows.length > 0) {
      docId = existing.rows[0].id;
    } else {
      const ins = await client.query(
        `INSERT INTO documents (user_id, name) VALUES ($1, $2) RETURNING id`,
        [userId, name]
      );
      docId = ins.rows[0].id;
    }

    const next = await client.query(
      `SELECT COALESCE(MAX(version_no), 0) + 1 AS n FROM document_versions WHERE document_id = $1`,
      [docId]
    );
    const versionNo: number = next.rows[0].n;
    versionId = uuidv4();
    storagePath = storagePathFor(userId, docId, versionId, ext);

    await client.query(
      `INSERT INTO document_versions
         (id, document_id, version_no, filename, mime, bytes, sha256, storage_path, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending')`,
      [
        versionId,
        docId,
        versionNo,
        f.originalname,
        f.mimetype || "application/octet-stream",
        f.size,
        sha256,
        storagePath,
      ]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  await ensureDirFor(storagePath);
  await fs.writeFile(storagePath, f.buffer);

  // Fire-and-forget. Pipeline writes status on completion / failure.
  void ingestVersion(versionId);

  res.status(202).json({ documentId: docId, versionId });
});

documentsRouter.get("/", async (req, res) => {
  const userId = req.userId!;
  const docs = await loadUserDocuments(userId);
  res.json({ documents: docs });
});

documentsRouter.delete("/:id", async (req, res) => {
  const userId = req.userId!;
  const docId = req.params.id;

  // Verify ownership before any destructive step.
  const owned = await pool.query(
    `SELECT id FROM documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [docId, userId]
  );
  if (owned.rows.length === 0) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  // 1. Qdrant delete-by-filter — scoped to this user AND document, double-locked.
  try {
    await qdrant.delete(COLLECTION, {
      filter: {
        must: [
          { key: "user_id", match: { value: userId } },
          { key: "document_id", match: { value: docId } },
        ],
      },
      wait: true,
    });
  } catch (err) {
    console.error("[docs] qdrant delete failed", err);
    // Keep going — Postgres cascade still removes metadata.
  }

  // 2. Postgres cascades chunks → versions → document on delete.
  await pool.query(`DELETE FROM documents WHERE id = $1 AND user_id = $2`, [docId, userId]);

  // 3. Files on disk.
  try {
    await removeDocDir(userId, docId);
  } catch (err) {
    console.error("[docs] fs cleanup failed", err);
  }

  res.json({ ok: true });
});

async function loadUserDocuments(userId: string): Promise<DocumentSummary[]> {
  const { rows } = await pool.query(
    `SELECT d.id, d.name, d.created_at,
            dv.id as v_id, dv.version_no, dv.filename, dv.mime, dv.bytes,
            dv.status, dv.status_error, dv.used_ocr, dv.chunk_count, dv.created_at as v_created_at
       FROM documents d
       LEFT JOIN document_versions dv ON dv.document_id = d.id
      WHERE d.user_id = $1 AND d.deleted_at IS NULL
      ORDER BY d.created_at DESC, dv.version_no DESC`,
    [userId]
  );

  const map = new Map<string, DocumentSummary>();
  for (const r of rows) {
    let entry = map.get(r.id);
    if (!entry) {
      entry = {
        id: r.id,
        name: r.name,
        createdAt: r.created_at.toISOString(),
        currentVersion: null,
        versions: [],
      };
      map.set(r.id, entry);
    }
    if (r.v_id) {
      entry.versions.push({
        id: r.v_id,
        versionNo: r.version_no,
        filename: r.filename,
        mime: r.mime,
        bytes: Number(r.bytes),
        status: r.status,
        statusError: r.status_error,
        usedOcr: r.used_ocr,
        chunkCount: r.chunk_count,
        createdAt: r.v_created_at.toISOString(),
      });
    }
  }

  // currentVersion = the highest version_no whose status is 'ready'.
  for (const d of map.values()) {
    const ready = d.versions.filter((v) => v.status === "ready");
    ready.sort((a, b) => b.versionNo - a.versionNo);
    d.currentVersion = ready[0] ?? null;
  }
  return [...map.values()];
}

export async function activeVersionIdsFor(userId: string): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (dv.document_id) dv.id
       FROM document_versions dv
       JOIN documents d ON d.id = dv.document_id
      WHERE d.user_id = $1 AND d.deleted_at IS NULL AND dv.status = 'ready'
      ORDER BY dv.document_id, dv.version_no DESC`,
    [userId]
  );
  return rows.map((r) => r.id as string);
}
