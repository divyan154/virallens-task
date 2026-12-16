import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";

export default async function SignupPage() {
  const me = await getMe();
  if (me) redirect("/");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <h1 className="mb-1 text-2xl font-semibold">Create an account</h1>
      <p className="mb-6 text-sm text-ink-500">Your documents stay yours, visible only to you.</p>
      <AuthForm mode="signup" />
    </main>
  );
}
