export type KitchenSection = "recipes" | "plan" | "grocery" | "restaurants" | "settings";

export function kitchenSection(pathname: string): KitchenSection {
  if (pathname === "/plan" || pathname.startsWith("/plan/")) return "plan";
  if (pathname === "/grocery" || pathname.startsWith("/grocery/")) return "grocery";
  if (pathname === "/restaurants" || pathname.startsWith("/restaurants/")) return "restaurants";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings";
  return "recipes";
}
