import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function Home() {
  const me = await getMe();
  if (!me) redirect("/login");
  return <AppShell email={me.email} />;
}
