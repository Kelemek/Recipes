"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { restaurantFailure, timesOrderedLabel, type Restaurant } from "@/domain/restaurants";
import { deleteRestaurant, markRestaurantOrdered, saveRestaurant } from "@/server/actions";
import {
  RestaurantForm,
  draftFromRestaurant,
  primaryButton,
  quietButton,
  type RestaurantDraft,
} from "@/components/restaurant-form";
import { RestaurantMenuLink } from "@/components/restaurant-menu-link";
import { blurActiveElement } from "@/lib/ios-viewport";

const orderedButton =
  "rounded-md bg-tomato px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

type EditorState = {
  draft: RestaurantDraft;
  confirmDelete: boolean;
};

export function RestaurantDetail({
  restaurant,
  cuisines,
}: {
  restaurant: Restaurant;
  cuisines: readonly string[];
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [confirmOrder, setConfirmOrder] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<null | "save" | "delete" | "order">(null);
  const filled = restaurant.orders.filter((order) => order.orderText.trim() !== "");
  const empty = restaurant.orders.filter((order) => order.orderText.trim() === "");
  const nameMissing = editor !== null && editor.draft.name.trim() === "";
  const busy = pending !== null;

  useEffect(() => {
    if (!confirmOrder) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && pending !== "order") setConfirmOrder(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOrder, pending]);

  function startEdit() {
    setMessage(null);
    setConfirmOrder(false);
    setEditor({ draft: draftFromRestaurant(restaurant), confirmDelete: false });
  }

  async function save(draft: RestaurantDraft) {
    if (busy) return;
    setPending("save");
    setMessage(null);
    try {
      const outcome = await saveRestaurant({
        id: restaurant.id,
        name: draft.name,
        notes: draft.notes,
        cuisine: draft.cuisine,
        menuUrl: draft.menuUrl,
        orders: draft.orders.map((order) => ({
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
      setEditor(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the restaurant.");
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    if (busy) return;
    setPending("delete");
    setMessage(null);
    try {
      const outcome = await deleteRestaurant(restaurant.id);
      if (!outcome.ok) {
        setMessage(restaurantFailure(outcome.reason));
        if (outcome.reason === "missing") router.push("/restaurants");
        return;
      }
      router.push("/restaurants");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the restaurant.");
    } finally {
      setPending(null);
    }
  }

  async function confirmOrdered() {
    if (busy) return;
    setPending("order");
    setMessage(null);
    try {
      const outcome = await markRestaurantOrdered(restaurant.id);
      if (!outcome.ok) {
        setMessage(restaurantFailure(outcome.reason));
        if (outcome.reason === "missing") router.push("/restaurants");
        return;
      }
      setConfirmOrder(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not record the order.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/restaurants" className={quietButton}>
          All restaurants
        </Link>
        {editor === null ? (
          <button type="button" className={primaryButton} onClick={startEdit}>
            Edit
          </button>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              className={quietButton}
              disabled={busy}
              onClick={() => {
                blurActiveElement();
                setEditor(null);
                setMessage(null);
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="restaurant-editor"
              className={primaryButton}
              disabled={busy || nameMissing}
            >
              {pending === "save" ? "Saving" : "Save"}
            </button>
          </div>
        )}
      </div>

      {message ? <p role="status">{message}</p> : null}

      {editor === null ? (
        <div className="grid gap-4">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h1 className="text-[1.75rem] leading-tight md:text-[2.125rem]">{restaurant.name}</h1>
              <RestaurantMenuLink menuUrl={restaurant.menuUrl} name={restaurant.name} />
            </div>
            {restaurant.cuisine ? <p className="mt-1 text-[15px] text-muted">{restaurant.cuisine}</p> : null}
            {restaurant.notes ? <p className="mt-1.5 text-[15px] text-ink/80">{restaurant.notes}</p> : null}
            <p className="mt-2 text-sm text-muted">{timesOrderedLabel(restaurant.timesOrdered)}</p>
          </div>

          {filled.map((order) => (
            <div
              key={order.id}
              className="grid w-full gap-2 rounded-md border border-ink/15 bg-field px-4 py-5 md:px-5"
            >
              <span className="text-xl font-semibold md:text-[22px]">
                <span className="sr-only">Order for </span>
                {order.memberName}
              </span>
              <span className="whitespace-pre-line text-[19px] leading-[1.45] md:text-[21px]">{order.orderText}</span>
            </div>
          ))}

          {empty.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-ink/25 px-4 py-3 text-sm text-ink/80">
              <p>No order saved yet for {empty.map((order) => order.memberName).join(", ")}.</p>
              <button type="button" className={quietButton} onClick={startEdit}>
                Add order
              </button>
            </div>
          ) : null}

          <div className="flex justify-end">
            <button type="button" className={orderedButton} disabled={busy} onClick={() => setConfirmOrder(true)}>
              Ordered
            </button>
          </div>
        </div>
      ) : (
        <RestaurantForm
          mode="edit"
          heading={`Edit ${restaurant.name}`}
          draft={editor.draft}
          cuisines={cuisines}
          pending={busy}
          onChange={(draft) => setEditor({ draft, confirmDelete: editor.confirmDelete })}
          onCancel={() => {
            setEditor(null);
            setMessage(null);
          }}
          onSubmit={() => {
            void save(editor.draft);
          }}
          extra={
            editor.confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-tomato">
                  Remove {editor.draft.name.trim() || restaurant.name}?
                </p>
                <button
                  type="button"
                  className={quietButton}
                  disabled={busy}
                  onClick={() => setEditor({ ...editor, confirmDelete: false })}
                >
                  Keep
                </button>
                <button type="button" className={primaryButton} disabled={busy} onClick={() => void remove()}>
                  {pending === "delete" ? "Deleting" : "Confirm delete"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={quietButton}
                disabled={busy}
                onClick={() => setEditor({ ...editor, confirmDelete: true })}
              >
                Delete restaurant
              </button>
            )
          }
        />
      )}

      {confirmOrder ? (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-backdrop px-4"
          onClick={() => {
            if (pending !== "order") setConfirmOrder(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mark-ordered-title"
            aria-describedby="mark-ordered-body"
            className="grid w-full max-w-sm gap-3 rounded-md border border-ink/15 bg-sheet p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="mark-ordered-title" className="text-xl">
              Mark {restaurant.name} as ordered?
            </h2>
            <p id="mark-ordered-body" className="text-sm text-ink/80">
              This adds one to the times ordered for this place.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={quietButton}
                autoFocus
                disabled={pending === "order"}
                onClick={() => setConfirmOrder(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={orderedButton}
                disabled={pending === "order"}
                onClick={() => void confirmOrdered()}
              >
                {pending === "order" ? "Saving" : "Ordered"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
