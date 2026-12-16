import { CohereClient } from "cohere-ai";
import { env } from "../env";

const cohere = new CohereClient({ token: env.cohereApiKey });

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  return embedBatched(texts, "search_document");
}

export async function embedQuery(text: string): Promise<number[]> {
  const [v] = await embedBatched([text], "search_query");
  return v;
}

async function embedBatched(
  texts: string[],
  inputType: "search_document" | "search_query"
): Promise<number[][]> {
  const BATCH = 96;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const slice = texts.slice(i, i + BATCH);
    const resp = await cohere.v2.embed({
      model: env.cohereEmbedModel,
      inputType,
      embeddingTypes: ["float"],
      texts: slice,
    });
    const floats = resp.embeddings?.float;
    if (!floats) throw new Error("cohere returned no embeddings");
    for (const row of floats) out.push(row as number[]);
  }
  return out;
}

export async function rerank(
  query: string,
  docs: { id: string; text: string }[],
  topN: number
): Promise<{ id: string; score: number }[]> {
  const resp = await cohere.v2.rerank({
    model: env.cohereRerankModel,
    query,
    documents: docs.map((d) => d.text),
    topN,
  });
  return resp.results.map((r) => ({
    id: docs[r.index].id,
    score: r.relevanceScore,
  }));
}
