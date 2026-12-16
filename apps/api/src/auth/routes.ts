import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool } from "../db/pool";
import { COOKIE_NAME, signJwt } from "./jwt";
import { requireAuth } from "./middleware";

export const authRouter = Router();

const credsSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
});

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: false, // local http dev; flip in prod behind HTTPS
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/",
};

authRouter.post("/signup", async (req, res) => {
  const parsed = credsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "bad_input", detail: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const hash = await bcrypt.hash(parsed.data.password, 12);

  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id, email`,
      [email, hash]
    );
    const user = rows[0];
    const token = signJwt({ sub: user.id, email: user.email });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTS);
    res.json({ user: { id: user.id, email: user.email } });
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "email_in_use" });
      return;
    }
    throw err;
  }
});

authRouter.post("/login", async (req, res) => {
  const parsed = credsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "bad_input" });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const { rows } = await pool.query(
    `SELECT id, email, password_hash FROM users WHERE email = $1`,
    [email]
  );
  const user = rows[0];
  if (!user) {
    res.status(401).json({ error: "bad_credentials" });
    return;
  }
  const ok = await bcrypt.compare(parsed.data.password, user.password_hash);
  if (!ok) {
    res.status(401).json({ error: "bad_credentials" });
    return;
  }
  const token = signJwt({ sub: user.id, email: user.email });
  res.cookie(COOKIE_NAME, token, COOKIE_OPTS);
  res.json({ user: { id: user.id, email: user.email } });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: { id: req.userId, email: req.userEmail } });
});
