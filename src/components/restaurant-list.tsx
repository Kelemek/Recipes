"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { filledMemberNames, restaurantFailure, visibleRestaurants, type Restaurant } from "@/domain/restaurants";
import { saveRestaurant } from "@/server/actions";
import {
  RestaurantForm,
  newRestaurantDraft,
  primaryButton,
  quietButton,
  type RestaurantDraft,
} from "@/components/restaurant-form";

export function RestaurantList({ restaurants }: { restaurants: Restaurant[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<RestaurantDraft | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const shown = visibleRestaurants(restaurants, query);

  async function save(next: RestaurantDraft) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    try {
      const outcome = await saveRestaurant({
        id: null,
        name: next.name,
        notes: next.notes,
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

      <div className="flex items-end gap-2">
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
        {query !== "" ? (
          <button type="button" className={quietButton} onClick={() => setQuery("")}>
            Clear
          </button>
        ) : null}
      </div>

      {shown.length === 0 ? <p>No places match.</p> : null}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((restaurant) => {
          const members = filledMemberNames(restaurant);
          return (
            <li key={restaurant.id}>
              <Link
                href={`/restaurants/${restaurant.id}`}
                className="flex items-center justify-between gap-3 rounded-md border border-ink/15 bg-[#fffaf3] px-4 py-4 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
              >
                <span className="grid gap-1">
                  <span className="text-[19px] font-semibold">{restaurant.name}</span>
                  <span className="text-sm text-ink/70">
                    {members.length > 0 ? members.join(" · ") : "No orders filled in yet"}
                  </span>
                </span>
                <span aria-hidden="true" className="text-xl text-ink/40">
                  ›
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
