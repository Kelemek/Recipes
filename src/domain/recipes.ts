export type Nutrition = {
  calories: string | null;
  fat: string | null;
  protein: string | null;
  carbohydrate: string | null;
  fiber: string | null;
  sugar: string | null;
  sodium: string | null;
  cholesterol: string | null;
};

export type RecipeCard = {
  id: string;
  title: string;
  course: string | null;
  photoPath: string | null;
  totalMinutes: number | null;
  hasMushrooms: boolean;
};

export type RecipeDetail = RecipeCard & {
  cuisine: string | null;
  mainIngredient: string | null;
  description: string | null;
  source: string | null;
  sourceUrl: string | null;
  urlHost: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: number | null;
  yieldText: string | null;
  ingredients: string[];
  directions: string[];
  tags: string[];
  rating: number | null;
  nutrition: Nutrition | null;
  notionPageUrl: string | null;
};

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (typeof value !== "string") return null;
  return value;
}

function blankToNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function readMinutes(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function readLines(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function readTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const tags: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim() !== "") tags.push(item);
  }
  return tags;
}

function readNutritionString(record: Record<string, unknown>, key: keyof Nutrition): string | null {
  const value = record[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function parseNutrition(value: unknown): Nutrition | null {
  if (!isRecord(value)) return null;
  return {
    calories: readNutritionString(value, "calories"),
    fat: readNutritionString(value, "fat"),
    protein: readNutritionString(value, "protein"),
    carbohydrate: readNutritionString(value, "carbohydrate"),
    fiber: readNutritionString(value, "fiber"),
    sugar: readNutritionString(value, "sugar"),
    sodium: readNutritionString(value, "sodium"),
    cholesterol: readNutritionString(value, "cholesterol"),
  };
}

export function parseRecipeCard(value: unknown): RecipeCard | null {
  if (!isRecord(value)) return null;
  const id = readString(value, "id");
  const title = blankToNull(readString(value, "title"));
  if (!id || !title) return null;
  return {
    id,
    title,
    course: blankToNull(readString(value, "course")),
    photoPath: blankToNull(readString(value, "photo_path")),
    totalMinutes: readMinutes(value.total_time),
    hasMushrooms: value.has_mushrooms === true,
  };
}

export function parseRecipeCards(value: unknown): RecipeCard[] {
  if (!Array.isArray(value)) return [];
  const cards: RecipeCard[] = [];
  for (const row of value) {
    const card = parseRecipeCard(row);
    if (card) cards.push(card);
  }
  return cards;
}

export function parseRecipeDetail(value: unknown): RecipeDetail | null {
  const card = parseRecipeCard(value);
  if (!card || !isRecord(value)) return null;
  return {
    ...card,
    cuisine: blankToNull(readString(value, "cuisine")),
    mainIngredient: blankToNull(readString(value, "main_ingredient")),
    description: blankToNull(readString(value, "description")),
    source: blankToNull(readString(value, "source")),
    sourceUrl: blankToNull(readString(value, "url")),
    urlHost: blankToNull(readString(value, "url_host")),
    prepMinutes: readMinutes(value.prep_time),
    cookMinutes: readMinutes(value.cook_time),
    servings: readMinutes(value.servings),
    yieldText: blankToNull(readString(value, "yield")),
    ingredients: readLines(value.ingredients),
    directions: readLines(value.directions),
    tags: readTags(value.tags),
    rating: readMinutes(value.rating),
    nutrition: parseNutrition(value.nutrition),
    notionPageUrl: blankToNull(readString(value, "notion_page_url")),
  };
}
