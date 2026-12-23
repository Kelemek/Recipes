import { redirect } from "next/navigation";
import { AskBasilButton } from "@/components/ask-basil-button";
import { IosViewportRecovery } from "@/components/ios-viewport-recovery";
import { hasSession } from "@/server/session";

export default async function KitchenLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await hasSession();
  if (!signedIn) redirect("/login");
  return (
    <>
      {children}
      <IosViewportRecovery />
      <AskBasilButton />
    </>
  );
}
