import { ThemeSetting } from "@/components/theme-setting";
import { WeekStartSetting } from "@/components/week-start-setting";
import { signOut } from "@/server/actions";
import { getWeekStartsOn } from "@/server/queries";

const signOutButton =
  "rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export default async function SettingsPage() {
  const weekStartsOn = await getWeekStartsOn();
  return (
    <div className="grid max-w-lg gap-8">
      <h1 className="text-4xl">Settings</h1>
      <ThemeSetting />
      <WeekStartSetting value={weekStartsOn} />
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
