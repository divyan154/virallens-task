import path from "node:path";
import fs from "node:fs/promises";
import { env } from "../env";

/**
 * Resolve a storage path for one user/doc/version. The inputs come from our
 * own DB (UUIDs), never from the client — but we still assert the final path
 * lives under uploadsDir as a defense in depth.
 */
export function storagePathFor(
  userId: string,
  documentId: string,
  versionId: string,
  ext: string
): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 8);
  const p = path.join(
    env.uploadsDir,
    userId,
    documentId,
    `${versionId}.${safeExt}`
  );
  const resolved = path.resolve(p);
  const root = path.resolve(env.uploadsDir);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error("storage path escapes uploads dir");
  }
  return resolved;
}

export async function ensureDirFor(p: string): Promise<void> {
  await fs.mkdir(path.dirname(p), { recursive: true });
}

export async function removeDocDir(
  userId: string,
  documentId: string
): Promise<void> {
  const dir = path.join(env.uploadsDir, userId, documentId);
  await fs.rm(dir, { recursive: true, force: true });
}
