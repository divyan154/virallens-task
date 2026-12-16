import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool";
import { COLLECTION, ensureCollection, qdrant } from "../qdrant/client";
import { chunkPages } from "./chunk";
import { embedDocuments } from "./embed";
import { parseFile } from "./parse";

/**
 * Background ingest for one document_version. Runs in-process (no queue).
 * Flips the version row through parsing → embedding → ready/failed.
 */
export async function ingestVersion(versionId: string): Promise<void> {
  const row = await loadVersion(versionId);
  if (!row) return;

  try {
    await setStatus(versionId, "parsing");
    const parsed = await parseFile(row.storage_path, row.mime, row.filename);
    if (parsed.pages.length === 0) {
      throw new Error("no text could be extracted from this file");
    }
    await markOcr(versionId, parsed.usedOcr);

    const chunks = chunkPages(parsed.pages);
    if (chunks.length === 0) throw new Error("file produced no chunks");

    await setStatus(versionId, "embedding");
    const vectors = await embedDocuments(chunks.map((c) => c.text));
    await ensureCollection(vectors[0].length);

    const chunkIds: string[] = [];
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const c of chunks) {
        const id = uuidv4();
        chunkIds.push(id);
        await client.query(
          `INSERT INTO chunks
             (id, document_version_id, ord, page_from, page_to, char_from, char_to, source, text)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [id, versionId, c.ord, c.pageFrom, c.pageTo, c.charFrom, c.charTo, c.source, c.text]
        );
      }
      await client.query(
        `UPDATE document_versions SET chunk_count = $1 WHERE id = $2`,
        [chunks.length, versionId]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    await qdrant.upsert(COLLECTION, {
      wait: true,
      points: chunkIds.map((cid, i) => ({
        id: cid,
        vector: vectors[i],
        payload: {
          user_id: row.user_id,
          document_id: row.document_id,
          document_version_id: versionId,
          chunk_id: cid,
          page_from: chunks[i].pageFrom,
          page_to: chunks[i].pageTo,
        },
      })),
    });

    await setStatus(versionId, "ready");
  } catch (err: any) {
    console.error("[ingest] failed", versionId, err);
    await pool.query(
      `UPDATE document_versions SET status='failed', status_error=$1 WHERE id=$2`,
      [String(err?.message ?? err).slice(0, 500), versionId]
    );
  }
}

interface VersionRow {
  id: string;
  document_id: string;
  user_id: string;
  filename: string;
  mime: string;
  storage_path: string;
}

async function loadVersion(versionId: string): Promise<VersionRow | null> {
  const { rows } = await pool.query(
    `SELECT dv.id, dv.document_id, d.user_id, dv.filename, dv.mime, dv.storage_path
     FROM document_versions dv
     JOIN documents d ON d.id = dv.document_id
     WHERE dv.id = $1`,
    [versionId]
  );
  return rows[0] ?? null;
}

async function setStatus(versionId: string, status: string): Promise<void> {
  await pool.query(
    `UPDATE document_versions SET status = $1, status_error = NULL WHERE id = $2`,
    [status, versionId]
  );
}

async function markOcr(versionId: string, usedOcr: boolean): Promise<void> {
  await pool.query(
    `UPDATE document_versions SET used_ocr = $1 WHERE id = $2`,
    [usedOcr, versionId]
  );
}
