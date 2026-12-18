import { RestaurantList } from "@/components/restaurant-list";
import { TIMES_ORDERED_CHOICES, type TimesOrderedFilter } from "@/domain/restaurants";
import { listRestaurants } from "@/server/queries";

export default async function RestaurantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const restaurants = await listRestaurants();
  return (
    <RestaurantList
      restaurants={restaurants}
      initialQuery={first(params.q) ?? ""}
      initialCuisine={blank(first(params.u))}
      initialTimes={readTimes(first(params.t))}
    />
  );
}

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function blank(value: string | undefined): string {
  return value?.trim() ?? "";
}

function readTimes(value: string | undefined): TimesOrderedFilter {
  for (const choice of TIMES_ORDERED_CHOICES) {
    if (choice.value === value) return choice.value;
  }
  return "any";
}
