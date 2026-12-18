"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { restaurantFailure, type Restaurant } from "@/domain/restaurants";
import { deleteRestaurant, saveRestaurant } from "@/server/actions";
import {
  RestaurantForm,
  draftFromRestaurant,
  primaryButton,
  quietButton,
  type RestaurantDraft,
} from "@/components/restaurant-form";

type EditorState = {
  draft: RestaurantDraft;
  confirmDelete: boolean;
};

export function RestaurantDetail({ restaurant }: { restaurant: Restaurant }) {
  const router = useRouter();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<null | "save" | "delete">(null);
  const filled = restaurant.orders.filter((order) => order.orderText.trim() !== "");
  const empty = restaurant.orders.filter((order) => order.orderText.trim() === "");
  const checkedCount = filled.filter((order) => checked[order.id]).length;
  const nameMissing = editor !== null && editor.draft.name.trim() === "";
  const busy = pending !== null;

  function startEdit() {
    setMessage(null);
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
      router.refresh();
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
            <h1 className="text-[1.75rem] leading-tight md:text-[2.125rem]">{restaurant.name}</h1>
            {restaurant.notes ? <p className="mt-1.5 text-[15px] text-ink/80">{restaurant.notes}</p> : null}
            <div className="mt-2 flex items-center justify-between gap-3 text-sm text-ink/60">
              <p>Tap a card to check it off as you order</p>
              {checkedCount > 0 ? (
                <button
                  type="button"
                  className="font-semibold text-tomato focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
                  onClick={() => setChecked({})}
                >
                  Reset ({checkedCount})
                </button>
              ) : null}
            </div>
          </div>

          {filled.map((order) => {
            const done = Boolean(checked[order.id]);
            return (
              <button
                key={order.id}
                type="button"
                aria-pressed={done}
                onClick={() => setChecked((current) => ({ ...current, [order.id]: !current[order.id] }))}
                className={`grid w-full gap-2 rounded-md border px-4 py-5 text-left md:px-5 ${
                  done ? "border-ink/10 bg-ink/5 opacity-50" : "border-ink/15 bg-[#fffaf3]"
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className={`text-xl font-semibold md:text-[22px] ${done ? "line-through" : ""}`}>
                    {order.memberName}
                  </span>
                  <span className={`text-sm font-medium ${done ? "text-green" : "text-ink/50"}`}>
                    {done ? "Ordered" : "Tap when ordered"}
                  </span>
                </span>
                <span
                  className={`whitespace-pre-line text-[19px] leading-[1.45] md:text-[21px] ${done ? "line-through" : ""}`}
                >
                  {order.orderText}
                </span>
              </button>
            );
          })}

          {empty.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-ink/25 px-4 py-3 text-sm text-ink/80">
              <p>No order saved yet for {empty.map((order) => order.memberName).join(", ")}.</p>
              <button type="button" className={quietButton} onClick={startEdit}>
                Add order
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <RestaurantForm
          mode="edit"
          heading={`Edit ${restaurant.name}`}
          draft={editor.draft}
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
    </div>
  );
}
