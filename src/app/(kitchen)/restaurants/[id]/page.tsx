import { notFound } from "next/navigation";
import { RestaurantDetail } from "@/components/restaurant-detail";
import { isUuid } from "@/domain/recipes";
import { getRestaurant, listRestaurantCuisines } from "@/server/queries";

export default async function RestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const restaurant = await getRestaurant(id);
  if (!restaurant) notFound();
  const cuisines = await listRestaurantCuisines();
  return <RestaurantDetail key={restaurant.id} restaurant={restaurant} cuisines={cuisines} />;
}
