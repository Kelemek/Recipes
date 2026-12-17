import Link from "next/link";
import type { RecipeCard } from "@/domain/recipes";
import { RecipePhoto } from "@/components/recipe-photo";

export function RecipeSummary({ card }: { card: RecipeCard }) {
  const details = [card.course ?? "No course"];
  if (card.totalMinutes !== null) details.push(`${card.totalMinutes} min`);
  return (
    <article className="overflow-hidden rounded-lg border border-ink/10 bg-white">
      <RecipePhoto title={card.title} photoPath={card.photoPath} />
      <div className="space-y-1 p-3">
        <h2 className="text-xl leading-tight">
          <Link href={`/recipes/${card.id}`} className="hover:text-tomato">
            {card.title}
          </Link>
        </h2>
        <p className="text-sm text-ink/80">{details.join(", ")}</p>
        {card.hasMushrooms ? <p className="text-sm text-green">Contains mushrooms</p> : null}
      </div>
    </article>
  );
}
