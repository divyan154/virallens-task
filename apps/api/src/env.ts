import "dotenv/config";

function req(name: string): string {
  const v = process.env[name];
  if (!v || v.length === 0) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v;
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: req("DATABASE_URL"),
  qdrantUrl: req("QDRANT_URL"),
  jwtSecret: req("JWT_SECRET"),
  anthropicApiKey: req("ANTHROPIC_API_KEY"),
  cohereApiKey: req("COHERE_API_KEY"),
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
  cohereEmbedModel: process.env.COHERE_EMBED_MODEL ?? "embed-v4.0",
  cohereRerankModel: process.env.COHERE_RERANK_MODEL ?? "rerank-v3.5",
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 50 * 1024 * 1024),
  uploadsDir: process.env.UPLOADS_DIR ?? "/app/uploads",
};
