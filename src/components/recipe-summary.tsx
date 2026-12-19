import Link from "next/link";
import type { RecipeCard } from "@/domain/recipes";
import { RecipePhoto } from "@/components/recipe-photo";

export function RecipeSummary({ card, priority = false }: { card: RecipeCard; priority?: boolean }) {
  const details = [card.course ?? "No course"];
  if (card.totalMinutes !== null) details.push(`${card.totalMinutes} min`);
  return (
    <article className="relative overflow-hidden rounded-lg border border-ink/10 bg-card has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tomato">
      <RecipePhoto title={card.title} photoPath={card.photoPath} priority={priority} />
      <div className="space-y-1 p-3">
        <h2 className="text-xl leading-tight">
          <Link
            href={`/recipes/${card.id}`}
            className="hover:text-tomato after:absolute after:inset-0 after:z-10 focus-visible:outline-hidden"
          >
            {card.title}
          </Link>
        </h2>
        <p className="text-sm text-ink/80">{details.join(", ")}</p>
        {card.hasMushrooms ? <p className="text-sm text-green">Contains mushrooms</p> : null}
      </div>
    </article>
  );
}
