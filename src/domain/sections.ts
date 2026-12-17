export type KitchenSection = "recipes" | "plan" | "grocery";

export function kitchenSection(pathname: string): KitchenSection {
  if (pathname === "/plan" || pathname.startsWith("/plan/")) return "plan";
  if (pathname === "/grocery" || pathname.startsWith("/grocery/")) return "grocery";
  return "recipes";
}
