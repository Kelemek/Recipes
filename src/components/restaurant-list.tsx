"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  activeRestaurantFilterCount,
  filledMemberNames,
  restaurantCuisineOptions,
  restaurantFailure,
  timesOrderedLabel,
  visibleRestaurants,
  TIMES_ORDERED_CHOICES,
  type Restaurant,
  type TimesOrderedFilter,
} from "@/domain/restaurants";
import { saveRestaurant } from "@/server/actions";
import {
  RestaurantForm,
  newRestaurantDraft,
  primaryButton,
  quietButton,
  type RestaurantDraft,
} from "@/components/restaurant-form";
import { RestaurantMenuLink } from "@/components/restaurant-menu-link";

const filterButtonClass =
  "w-full shrink-0 whitespace-nowrap rounded-md border border-ink/20 px-3 py-1.5 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato sm:w-auto";

export function RestaurantList({ restaurants }: { restaurants: Restaurant[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [timesOrdered, setTimesOrdered] = useState<TimesOrderedFilter>("any");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<RestaurantDraft | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const cuisines = restaurantCuisineOptions(restaurants);
  const filters = {
    query,
    cuisine: cuisine === "" ? null : cuisine,
    timesOrdered,
  };
  const filterCount = activeRestaurantFilterCount(filters);
  const shown = visibleRestaurants(restaurants, filters);

  async function save(next: RestaurantDraft) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    try {
      const outcome = await saveRestaurant({
        id: null,
        name: next.name,
        notes: next.notes,
        cuisine: next.cuisine,
        menuUrl: next.menuUrl,
        orders: next.orders.map((order) => ({
          id: order.id,
          memberName: order.memberName,
          orderText: order.orderText,
        })),
      });
      if (!outcome.ok) {
        setMessage(restaurantFailure(outcome.reason));
        if (outcome.reason === "missing") router.refresh();
        return;
      }
      router.push(`/restaurants/${outcome.id}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the restaurant.");
    } finally {
      setPending(false);
    }
  }

  if (draft) {
    return (
      <div className="grid gap-4">
        {message ? <p role="status">{message}</p> : null}
        <RestaurantForm
          mode="create"
          heading="Add restaurant"
          draft={draft}
          cuisines={cuisines}
          pending={pending}
          onChange={setDraft}
          onCancel={() => {
            setDraft(null);
            setMessage(null);
          }}
          onSubmit={() => {
            void save(draft);
          }}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-4xl">Restaurant orders</h1>
          <p className="text-ink/70">
            {shown.length} of {restaurants.length} places
          </p>
        </div>
        <button
          type="button"
          className={primaryButton}
          onClick={() => {
            setMessage(null);
            setDraft(newRestaurantDraft());
          }}
        >
          Add place
        </button>
      </div>

      <div className="grid gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="restaurant-search">Search</label>
            <input
              id="restaurant-search"
              type="search"
              value={query}
              placeholder="Type a restaurant or item (e.g. Culver's, cheesesteak)..."
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button
            type="button"
            className={`${filterButtonClass} ${filtersOpen || filterCount > 0 ? "bg-ink/5" : ""}`}
            aria-expanded={filtersOpen}
            aria-controls="restaurant-filters"
            onClick={() => setFiltersOpen((current) => !current)}
          >
            {filterCount > 0 ? `Filters (${filterCount})` : "Filters"}
          </button>
          {query !== "" ? (
            <button type="button" className={quietButton} onClick={() => setQuery("")}>
              Clear
            </button>
          ) : null}
        </div>

        <div id="restaurant-filters" className={filtersOpen ? "grid gap-3 sm:grid-cols-2" : "hidden"}>
          <div>
            <label htmlFor="restaurant-cuisine-filter">Cuisine</label>
            <select
              id="restaurant-cuisine-filter"
              value={cuisine}
              onChange={(event) => setCuisine(event.target.value)}
            >
              <option value="">All cuisines</option>
              {cuisines.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="restaurant-times-filter">Times ordered</label>
            <select
              id="restaurant-times-filter"
              value={timesOrdered}
              onChange={(event) => setTimesOrdered(readTimesFilter(event.target.value))}
            >
              {TIMES_ORDERED_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {shown.length === 0 ? <p>No places match.</p> : null}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((restaurant) => {
          const members = filledMemberNames(restaurant);
          return (
            <li
              key={restaurant.id}
              className="flex items-center gap-2 rounded-md border border-ink/15 bg-field px-4 py-4"
            >
              <Link
                href={`/restaurants/${restaurant.id}`}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
              >
                <span className="grid gap-1">
                  <span className="text-[19px] font-semibold">{restaurant.name}</span>
                  {restaurant.cuisine ? <span className="text-sm text-ink/60">{restaurant.cuisine}</span> : null}
                  <span className="text-sm text-ink/70">
                    {members.length > 0 ? members.join(" · ") : "No orders filled in yet"}
                  </span>
                  <span className="text-sm text-ink/70">{timesOrderedLabel(restaurant.timesOrdered)}</span>
                </span>
                <span aria-hidden="true" className="text-xl text-ink/40">
                  ›
                </span>
              </Link>
              {restaurant.menuUrl ? (
                <RestaurantMenuLink
                  menuUrl={restaurant.menuUrl}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function readTimesFilter(value: string): TimesOrderedFilter {
  switch (value) {
    case "any":
    case "0":
    case "1":
    case "3":
    case "5":
    case "10":
      return value;
    default:
      return "any";
  }
}
