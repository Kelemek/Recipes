"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  GROCERY_NAME_MAX,
  groceryCopyText,
  groceryFailure,
  groceryRequesterDisplay,
  type GroceryAck,
  type GroceryItem,
  type GroceryOrderResult,
} from "@/domain/grocery";
import {
  addGroceryItem,
  deleteGroceryItem,
  holdGroceryItem,
  orderGroceryList,
  renameGroceryItem,
  unholdGroceryItem,
} from "@/server/actions";

const primary =
  "rounded-md bg-green px-4 py-2 text-paper disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const orderedButton =
  "rounded-md bg-tomato px-4 py-2 text-paper disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const quiet =
  "rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export function GroceryBoard({ items, suggestions }: { items: GroceryItem[]; suggestions: string[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const pending = pendingKey !== null;

  async function run(key: string, work: () => Promise<GroceryAck | GroceryOrderResult>, success: string) {
    setPendingKey(key);
    setMessage(null);
    try {
      const outcome = await work();
      if (!outcome.ok) {
        setMessage(groceryFailure(outcome.reason));
        if (outcome.reason === "missing" || outcome.reason === "no-list") router.refresh();
        return;
      }
      setMessage(success);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update the grocery list.");
    } finally {
      setPendingKey(null);
    }
  }

  function add() {
    void run(
      "add",
      async () => {
        const outcome = await addGroceryItem(name);
        if (outcome.ok) setName("");
        return outcome;
      },
      "Added.",
    );
  }

  async function markOrdered() {
    setPendingKey("order");
    setMessage(null);
    try {
      const outcome = await orderGroceryList();
      if (!outcome.ok) {
        setMessage(groceryFailure(outcome.reason));
        if (outcome.reason === "missing" || outcome.reason === "empty" || outcome.reason === "no-list") {
          router.refresh();
        }
        return;
      }
      setEditingId(null);
      setMessage(
        outcome.nextListId
          ? "Held items are on the next list."
          : "List closed. The next one starts when you add an item.",
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update the grocery list.");
    } finally {
      setPendingKey(null);
    }
  }

  function copy() {
    const text = groceryCopyText(items);
    if (text === "") {
      setMessage("Held items stay off this trip, so there is nothing to copy.");
      return;
    }
    void navigator.clipboard.writeText(text).then(
      () => setMessage("Copied the items to buy."),
      () => setMessage("Could not copy the list."),
    );
  }

  return (
    <div className="grid gap-6">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div>
          <label htmlFor="grocery-name">Item</label>
          <input
            id="grocery-name"
            name="name"
            type="text"
            list="grocery-name-suggestions"
            maxLength={GROCERY_NAME_MAX}
            autoComplete="off"
            required
            value={name}
            disabled={pending}
            onChange={(event) => setName(event.target.value)}
          />
          <datalist id="grocery-name-suggestions">
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        </div>
        <button type="submit" className={primary} disabled={pending}>
          {pendingKey === "add" ? "Adding" : "Add"}
        </button>
        </form>

      {message ? <p role="status">{message}</p> : null}

      {items.length === 0 ? <p>Nothing on the list yet.</p> : null}

      {items.length > 0 ? (
        <ul className="grid gap-2" aria-label="Open grocery list">
          {items.map((item) => {
            const who = groceryRequesterDisplay(item.requestedLabel);
            const editing = editingId === item.id;
            return (
              <li
                key={item.id}
                className={`rounded-md border px-3 py-2 ${
                  item.held ? "border-ink/10 bg-ink/5" : "border-ink/15 bg-[#fffaf3]"
                }`}
              >
                {editing ? (
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run(
                        `rename-${item.id}`,
                        async () => {
                          const outcome = await renameGroceryItem(item.id, draft);
                          if (outcome.ok) setEditingId(null);
                          return outcome;
                        },
                        "Saved.",
                      );
                    }}
                  >
                    <div>
                      <label htmlFor={`grocery-edit-${item.id}`}>Name</label>
                      <input
                        id={`grocery-edit-${item.id}`}
                        type="text"
                        maxLength={GROCERY_NAME_MAX}
                        required
                        value={draft}
                        disabled={pending}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        className={quiet}
                        disabled={pending}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className={quiet} disabled={pending}>
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <p className={item.held ? "text-ink/50" : undefined}>
                      <span className="font-semibold">{item.name}</span>
                      {item.held ? <span className="ml-2 text-sm font-semibold">Held</span> : null}
                      {who ? <span className="ml-2 text-sm">· {who}</span> : null}
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        className={quiet}
                        disabled={pending}
                        aria-label={item.held ? `Unhold ${item.name}` : `Hold ${item.name}`}
                        onClick={() => {
                          void run(
                            `held-${item.id}`,
                            () => (item.held ? unholdGroceryItem(item.id) : holdGroceryItem(item.id)),
                            item.held ? "Back on the list." : "Held.",
                          );
                        }}
                      >
                        {item.held ? "Unhold" : "Hold"}
                      </button>
                      <button
                        type="button"
                        className={quiet}
                        disabled={pending}
                        aria-label={`Edit ${item.name}`}
                        onClick={() => {
                          setEditingId(item.id);
                          setDraft(item.name);
                          setMessage(null);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={quiet}
                        disabled={pending}
                        aria-label={`Delete ${item.name}`}
                        onClick={() => {
                          void run(`delete-${item.id}`, () => deleteGroceryItem(item.id), "Removed.");
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {items.length > 0 ? (
        <div className="grid gap-3">
          <p className="text-sm">
            Ordered closes this list. Items you did not hold stay as purchased. Held items move to the next list.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={quiet} disabled={pending} onClick={copy}>
              Copy
            </button>
            <button
              type="button"
              className={orderedButton}
              disabled={pending}
              onClick={() => {
                void markOrdered();
              }}
            >
              {pendingKey === "order" ? "Saving" : "Ordered"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
