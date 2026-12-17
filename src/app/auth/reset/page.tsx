import Link from "next/link";
import { ResetForm } from "@/components/reset-form";
import { hasSession } from "@/server/session";

export default async function ResetPage() {
  const signedIn = await hasSession();
  return (
    <div className="grid gap-4">
      <h1 className="text-4xl">Choose a new password</h1>
      {signedIn ? (
        <ResetForm />
      ) : (
        <p>
          This reset link is invalid or expired. <Link href="/login" className="text-tomato underline">Back to sign in</Link>
        </p>
      )}
    </div>
  );
}
