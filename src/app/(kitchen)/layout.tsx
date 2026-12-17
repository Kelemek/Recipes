import { redirect } from "next/navigation";
import { hasSession } from "@/server/session";

export default async function KitchenLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await hasSession();
  if (!signedIn) redirect("/login");
  return children;
}
