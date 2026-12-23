"use client";

import type { ReactNode } from "react";
import { blurActiveElement } from "@/lib/ios-viewport";
import {
  DEFAULT_ORDER_MEMBERS,
  RESTAURANT_CUISINE_MAX,
  RESTAURANT_MEMBER_MAX,
  RESTAURANT_MENU_URL_MAX,
  RESTAURANT_NAME_MAX,
  RESTAURANT_NOTES_MAX,
  RESTAURANT_ORDER_MAX,
  type Restaurant,
} from "@/domain/restaurants";

export const primaryButton =
  "rounded-md bg-green px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
export const quietButton =
  "rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export type DraftOrder = {
  key: string;
  id: string | null;
  memberName: string;
  orderText: string;
};

export type RestaurantDraft = {
  name: string;
  notes: string;
  cuisine: string;
  menuUrl: string;
  orders: DraftOrder[];
};

export function newRestaurantDraft(): RestaurantDraft {
  return {
    name: "",
    notes: "",
    cuisine: "",
    menuUrl: "",
    orders: DEFAULT_ORDER_MEMBERS.map((memberName) => ({
      key: crypto.randomUUID(),
      id: null,
      memberName,
      orderText: "",
    })),
  };
}

export function draftFromRestaurant(restaurant: Restaurant): RestaurantDraft {
  return {
    name: restaurant.name,
    notes: restaurant.notes ?? "",
    cuisine: restaurant.cuisine ?? "",
    menuUrl: restaurant.menuUrl ?? "",
    orders: restaurant.orders.map((order) => ({
      key: order.id,
      id: order.id,
      memberName: order.memberName,
      orderText: order.orderText,
    })),
  };
}

export function RestaurantForm({
  mode,
  heading,
  draft,
  cuisines,
  pending,
  onChange,
  onCancel,
  onSubmit,
  extra,
}: {
  mode: "create" | "edit";
  heading: string;
  draft: RestaurantDraft;
  cuisines: readonly string[];
  pending: boolean;
  onChange: (draft: RestaurantDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  extra?: ReactNode;
}) {
  const nameMissing = draft.name.trim() === "";
  const orderRows = mode === "create" ? 2 : 3;

  return (
    <form
      id="restaurant-editor"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || nameMissing) return;
        onSubmit();
      }}
    >
      {mode === "create" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl">{heading}</h1>
          <button
            type="button"
            className={quietButton}
            disabled={pending}
            onClick={() => {
              blurActiveElement();
              onCancel();
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <h1 className="sr-only">{heading}</h1>
      )}

      <div>
        <label htmlFor="restaurant-name">Restaurant name</label>
        <input
          id="restaurant-name"
          type="text"
          maxLength={RESTAURANT_NAME_MAX}
          value={draft.name}
          autoComplete="off"
          disabled={pending}
          placeholder={mode === "create" ? "e.g. Chapala Mexican Grill" : undefined}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>

      <div>
        <label htmlFor="restaurant-notes">Optional note</label>
        <input
          id="restaurant-notes"
          type="text"
          maxLength={RESTAURANT_NOTES_MAX}
          value={draft.notes}
          autoComplete="off"
          disabled={pending}
          placeholder={mode === "create" ? "Optional note shown at the top" : "Location, phone, or app note"}
          onChange={(event) => onChange({ ...draft, notes: event.target.value })}
        />
      </div>

      <div>
        <label htmlFor="restaurant-cuisine">Cuisine</label>
        <input
          id="restaurant-cuisine"
          type="text"
          maxLength={RESTAURANT_CUISINE_MAX}
          value={draft.cuisine}
          autoComplete="off"
          disabled={pending}
          list="restaurant-cuisines"
          placeholder="e.g. Mexican"
          onChange={(event) => onChange({ ...draft, cuisine: event.target.value })}
        />
        <datalist id="restaurant-cuisines">
          {cuisines.map((cuisine) => (
            <option key={cuisine} value={cuisine} />
          ))}
        </datalist>
      </div>

      <div>
        <label htmlFor="restaurant-menu-url">Menu URL</label>
        <input
          id="restaurant-menu-url"
          type="text"
          maxLength={RESTAURANT_MENU_URL_MAX}
          value={draft.menuUrl}
          autoComplete="off"
          disabled={pending}
          placeholder="https://..."
          onChange={(event) => onChange({ ...draft, menuUrl: event.target.value })}
        />
      </div>

      <div className="grid gap-3">
        {draft.orders.map((order) => (
          <div key={order.key} className="grid gap-2 rounded-md border border-ink/15 bg-ink/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor={`restaurant-member-${order.key}`}>Person</label>
                <input
                  id={`restaurant-member-${order.key}`}
                  type="text"
                  maxLength={RESTAURANT_MEMBER_MAX}
                  value={order.memberName}
                  autoComplete="off"
                  disabled={pending}
                  placeholder="Person's name"
                  className="font-semibold"
                  onChange={(event) => onChange(updateOrder(draft, order.key, { memberName: event.target.value }))}
                />
              </div>
              <button
                type="button"
                className={quietButton}
                disabled={pending}
                onClick={() => onChange({ ...draft, orders: draft.orders.filter((item) => item.key !== order.key) })}
              >
                {mode === "create" ? "Remove" : "Delete order"}
              </button>
            </div>
            <div>
              <label htmlFor={`restaurant-order-${order.key}`}>
                Order for {order.memberName.trim() || "this person"}
              </label>
              <textarea
                id={`restaurant-order-${order.key}`}
                rows={orderRows}
                maxLength={RESTAURANT_ORDER_MAX}
                value={order.orderText}
                disabled={pending}
                placeholder={
                  mode === "create"
                    ? `Usual order for ${order.memberName.trim() || "this person"}...`
                    : "Type order details..."
                }
                onChange={(event) => onChange(updateOrder(draft, order.key, { orderText: event.target.value }))}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className={quietButton}
          disabled={pending}
          onClick={() =>
            onChange({
              ...draft,
              orders: [...draft.orders, { key: crypto.randomUUID(), id: null, memberName: "", orderText: "" }],
            })
          }
        >
          Add person
        </button>
        {mode === "create" ? (
          <button type="submit" className={primaryButton} disabled={pending || nameMissing}>
            {pending ? "Saving" : "Save restaurant"}
          </button>
        ) : (
          extra
        )}
      </div>
    </form>
  );
}

function updateOrder(draft: RestaurantDraft, key: string, patch: Partial<DraftOrder>): RestaurantDraft {
  return {
    ...draft,
    orders: draft.orders.map((order) => (order.key === key ? { ...order, ...patch } : order)),
  };
}
