import { RestaurantList } from "@/components/restaurant-list";
import { listRestaurants } from "@/server/queries";

export default async function RestaurantsPage() {
  const restaurants = await listRestaurants();
  return <RestaurantList restaurants={restaurants} />;
}
