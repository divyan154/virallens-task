import { pool } from "../db/pool";
import { COLLECTION, qdrant } from "../qdrant/client";
import { embedQuery, rerank } from "../ingest/embed";
import { activeVersionIdsFor } from "../documents/routes";

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  versionNo: number;
  pageFrom: number;
  pageTo: number;
  text: string;
  source: "text" | "ocr";
  score: number;
}

const TOP_K = 15;
const TOP_N_RERANK = 6;

/**
 * Retrieve the top chunks for a question, scoped to the user's currently-
 * active document versions. Filter is built server-side from the JWT and
 * Postgres, never from the client payload.
 */
export async function retrieveForQuery(
  userId: string,
  query: string
): Promise<RetrievedChunk[]> {
  const activeVersionIds = await activeVersionIdsFor(userId);
  if (activeVersionIds.length === 0) return [];

  const vector = await embedQuery(query);

  const resp = await qdrant.query(COLLECTION, {
    query: vector,
    limit: TOP_K,
    filter: {
      must: [
        { key: "user_id", match: { value: userId } },
        { key: "document_version_id", match: { any: activeVersionIds } },
      ],
    },
    with_payload: true,
  });
  const hits = resp.points;
  if (hits.length === 0) return [];

  const chunkIds = hits.map((h: { id: string | number }) => String(h.id));
  const chunkRows = await loadChunks(chunkIds, userId);
  if (chunkRows.length === 0) return [];

  const reranked = await rerank(
    query,
    chunkRows.map((c) => ({ id: c.chunkId, text: c.text })),
    Math.min(TOP_N_RERANK, chunkRows.length)
  );

  const byId = new Map(chunkRows.map((c) => [c.chunkId, c]));
  return reranked
    .map((r) => {
      const c = byId.get(r.id);
      if (!c) return null;
      return { ...c, score: r.score };
    })
    .filter((x): x is RetrievedChunk => x !== null);
}

async function loadChunks(
  chunkIds: string[],
  userId: string
): Promise<Omit<RetrievedChunk, "score">[]> {
  // Join enforces ownership again — a stale Qdrant row for another user
  // would be dropped here.
  const { rows } = await pool.query(
    `SELECT c.id        AS chunk_id,
            c.text, c.page_from, c.page_to, c.source,
            dv.id       AS version_id,
            dv.version_no,
            d.id        AS document_id,
            d.name      AS document_name
       FROM chunks c
       JOIN document_versions dv ON dv.id = c.document_version_id
       JOIN documents d          ON d.id = dv.document_id
      WHERE c.id = ANY($1::uuid[])
        AND d.user_id = $2
        AND d.deleted_at IS NULL`,
    [chunkIds, userId]
  );
  return rows.map((r) => ({
    chunkId: r.chunk_id,
    documentId: r.document_id,
    documentName: r.document_name,
    versionId: r.version_id,
    versionNo: r.version_no,
    pageFrom: r.page_from,
    pageTo: r.page_to,
    text: r.text,
    source: r.source,
  }));
}
