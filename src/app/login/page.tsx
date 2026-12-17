import { redirect } from "next/navigation";
import { safeNextPath } from "@/domain/auth";
import { LoginForm } from "@/components/login-form";
import { hasSession } from "@/server/session";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next));
  if (await hasSession()) redirect(next);
  return <LoginForm next={next} linkError={first(params.error) === "link"} />;
}

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}
