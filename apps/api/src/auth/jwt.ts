import jwt from "jsonwebtoken";
import { env } from "../env";

export interface JwtPayload {
  sub: string; // user id
  email: string;
}

export function signJwt(payload: JwtPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: "7d" });
}

export function verifyJwt(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.jwtSecret);
  if (typeof decoded === "string") throw new Error("Bad token");
  const { sub, email } = decoded as jwt.JwtPayload & { email?: string };
  if (!sub || !email) throw new Error("Bad token");
  return { sub, email };
}

export const COOKIE_NAME = "vl_auth";
