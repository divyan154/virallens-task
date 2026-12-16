import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./env";
import { authRouter } from "./auth/routes";
import { documentsRouter } from "./documents/routes";
import { chatRouter } from "./chat/routes";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(
  cors({
    origin: env.webOrigin,
    credentials: true,
  })
);

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/chat", chatRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[api] unhandled", err);
  res.status(500).json({ error: "internal", detail: String(err?.message ?? err) });
});

app.listen(env.port, () => {
  console.log(`[api] listening on :${env.port}`);
});
