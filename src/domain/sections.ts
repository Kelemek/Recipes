export type KitchenSection = "recipes" | "plan";

export function kitchenSection(pathname: string): KitchenSection {
  if (pathname === "/plan" || pathname.startsWith("/plan/")) return "plan";
  return "recipes";
}
