"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        credentials: "include",
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({ error: "failed" }));
        setErr(friendly(j.error));
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setErr("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card p-6 space-y-4">
      <div>
        <label className="mb-1 block text-xs font-medium text-ink-700">Email</label>
        <input
          type="email"
          className="input"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-ink-700">Password</label>
        <input
          type="password"
          className="input"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
        />
        {mode === "signup" && (
          <p className="mt-1 text-xs text-ink-500">At least 8 characters.</p>
        )}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn btn-primary w-full" disabled={busy}>
        {busy ? "…" : mode === "signup" ? "Create account" : "Sign in"}
      </button>
      <p className="text-center text-xs text-ink-500">
        {mode === "signup" ? (
          <>Have an account? <Link className="text-brand" href="/login">Sign in</Link></>
        ) : (
          <>New here? <Link className="text-brand" href="/signup">Create an account</Link></>
        )}
      </p>
    </form>
  );
}

function friendly(code: string | undefined): string {
  switch (code) {
    case "email_in_use": return "That email is already registered.";
    case "bad_credentials": return "Email or password is wrong.";
    case "bad_input": return "Check email and password.";
    default: return "Something went wrong. Try again.";
  }
}
