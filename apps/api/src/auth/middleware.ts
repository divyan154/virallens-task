import type { Request, Response, NextFunction } from "express";
import { COOKIE_NAME, verifyJwt } from "./jwt";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      userEmail?: string;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = (req.cookies?.[COOKIE_NAME] as string | undefined) ??
    extractBearer(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: "not_authenticated" });
    return;
  }
  try {
    const payload = verifyJwt(token);
    req.userId = payload.sub;
    req.userEmail = payload.email;
    next();
  } catch {
    res.status(401).json({ error: "bad_token" });
  }
}

function extractBearer(h: string | undefined): string | undefined {
  if (!h) return undefined;
  const [kind, value] = h.split(" ");
  if (kind?.toLowerCase() !== "bearer") return undefined;
  return value;
}
