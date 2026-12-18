import { ThemeSetting } from "@/components/theme-setting";
import { signOut } from "@/server/actions";

const signOutButton =
  "rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export default function SettingsPage() {
  return (
    <div className="grid max-w-lg gap-8">
      <h1 className="text-4xl">Settings</h1>
      <ThemeSetting />
      <section className="grid justify-items-start gap-3">
        <h2 className="text-2xl">Sign out</h2>
        <form action={signOut}>
          <button type="submit" className={signOutButton}>
            Sign out
          </button>
        </form>
      </section>
    </div>
  );
}
