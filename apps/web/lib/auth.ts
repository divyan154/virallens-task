import { cookies } from "next/headers";

/** Server-side: forward the auth cookie to the API. */
export async function apiFetch(path: string, init: RequestInit = {}) {
  const internal = process.env.API_INTERNAL_URL || "http://localhost:4000";
  const cookieHeader = cookies().toString();
  return fetch(`${internal}${path}`, {
    ...init,
    headers: {
      ...(init.headers || {}),
      cookie: cookieHeader,
    },
    cache: "no-store",
  });
}

export async function getMe(): Promise<{ id: string; email: string } | null> {
  const r = await apiFetch("/auth/me");
  if (!r.ok) return null;
  const j = await r.json();
  return j.user ?? null;
}
