import { QdrantClient } from "@qdrant/js-client-rest";
import { env } from "../env";

export const COLLECTION = "chunks";

export const qdrant = new QdrantClient({ url: env.qdrantUrl });

let bootstrapped = false;

/**
 * Create the chunks collection on first use. The embedding dim is set from
 * the first embedding we take, so we don't hard-code a value that may drift
 * if the user changes COHERE_EMBED_MODEL.
 */
export async function ensureCollection(vectorSize: number): Promise<void> {
  if (bootstrapped) return;
  const list = await qdrant.getCollections();
  const exists = list.collections.some((c) => c.name === COLLECTION);
  if (!exists) {
    await qdrant.createCollection(COLLECTION, {
      vectors: { size: vectorSize, distance: "Cosine" },
    });
    // Indexes make the per-user filter cheap even at scale.
    await qdrant.createPayloadIndex(COLLECTION, {
      field_name: "user_id",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(COLLECTION, {
      field_name: "document_version_id",
      field_schema: "keyword",
    });
    await qdrant.createPayloadIndex(COLLECTION, {
      field_name: "document_id",
      field_schema: "keyword",
    });
  }
  bootstrapped = true;
}
