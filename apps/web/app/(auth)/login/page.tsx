import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";

export default async function LoginPage() {
  const me = await getMe();
  if (me) redirect("/");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <h1 className="mb-1 text-2xl font-semibold">Welcome back</h1>
      <p className="mb-6 text-sm text-ink-500">Sign in to chat with your documents.</p>
      <AuthForm mode="login" />
    </main>
  );
}
