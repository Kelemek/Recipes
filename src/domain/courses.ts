export const COURSES: readonly string[] = [
  "Appetizers",
  "Beverages",
  "Breads",
  "Breakfast",
  "Desserts",
  "Entree",
  "Household",
  "Lunch",
  "Main Course",
  "Salad",
  "Sauces",
  "Side Dishes",
  "Snacks and Sandwiches",
  "Soup",
];

export function courseOptions(selected: string | null): string[] {
  if (selected === null || COURSES.includes(selected)) return [...COURSES];
  return [selected, ...COURSES];
}
