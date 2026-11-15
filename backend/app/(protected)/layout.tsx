import { AppShell } from "@/components/app-shell";
import { Chatbot } from "@/components/chatbot";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireUser();
  return <AppShell profile={profile}>{children}<Chatbot/></AppShell>;
}
