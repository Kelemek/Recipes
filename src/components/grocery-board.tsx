"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GROCERY_NAME_MAX,
  groceryFailure,
  groceryRequesterDisplay,
  type GroceryAck,
  type GroceryItem,
  type GroceryOrderResult,
} from "@/domain/grocery";
import {
  parseUsdaFoodList,
  usdaGroceryLine,
  usdaSearchError,
  usdaSearchMessage,
  type UsdaFood,
} from "@/domain/usda";
import {
  addGroceryItem,
  deleteGroceryItem,
  holdGroceryItem,
  orderGroceryList,
  renameGroceryItem,
  unholdGroceryItem,
} from "@/server/actions";

const primary =
  "rounded-md bg-green px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const orderedButton =
  "rounded-md bg-tomato px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const quiet =
  "rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

type UsdaPanel =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "ready"; items: UsdaFood[] }
  | { kind: "empty" }
  | { kind: "rate-limit" }
  | { kind: "error"; text: string };

export function GroceryBoard({ items, suggestions }: { items: GroceryItem[]; suggestions: string[] }) {
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const searchGeneration = useRef(0);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [usda, setUsda] = useState<UsdaPanel>({ kind: "closed" });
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
    dismissUsda();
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

  function dismissUsda() {
    searchGeneration.current += 1;
    setUsda((current) => (current.kind === "closed" ? current : { kind: "closed" }));
  }

  async function searchUsda() {
    const query = name.trim();
    if (query === "") return;
    const generation = searchGeneration.current + 1;
    searchGeneration.current = generation;
    setUsda({ kind: "loading" });
    try {
      const response = await fetch(`/api/usda-search?q=${encodeURIComponent(query)}`, {
        headers: { accept: "application/json" },
        redirect: "manual",
      });
      const body: unknown = await response.json().catch(() => null);
      if (searchGeneration.current !== generation) return;
      if (response.status === 429) {
        setUsda({ kind: "rate-limit" });
        return;
      }
      if (
        response.status === 401 ||
        response.status === 302 ||
        response.status === 307 ||
        response.type === "opaqueredirect"
      ) {
        setUsda({ kind: "error", text: usdaSearchMessage.signIn });
        return;
      }
      if (!response.ok) {
        setUsda({ kind: "error", text: usdaSearchError(body) ?? usdaSearchMessage.failed });
        return;
      }
      const foods = parseUsdaFoodList(body);
      if (!foods) {
        setUsda({ kind: "error", text: usdaSearchMessage.failed });
        return;
      }
      setUsda(foods.length === 0 ? { kind: "empty" } : { kind: "ready", items: foods });
    } catch {
      if (searchGeneration.current !== generation) return;
      setUsda({ kind: "error", text: usdaSearchMessage.failed });
    }
  }

  function pickUsdaFood(food: UsdaFood) {
    setName(usdaGroceryLine(food));
    setUsda({ kind: "closed" });
    nameInput.current?.focus();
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

  return (
    <div className="grid gap-6">
      <form
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div className="sm:col-start-1 sm:row-start-1">
          <label htmlFor="grocery-name">Item</label>
          <div className="flex items-stretch gap-2">
            <input
              ref={nameInput}
              id="grocery-name"
              name="name"
              type="text"
              list="grocery-name-suggestions"
              maxLength={GROCERY_NAME_MAX}
              autoComplete="off"
              required
              value={name}
              disabled={pending}
              className="min-w-0 w-auto flex-1"
              onChange={(event) => {
                setName(event.target.value);
                dismissUsda();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") dismissUsda();
              }}
            />
            <button
              type="button"
              className={`${quiet} inline-flex shrink-0 items-center whitespace-nowrap`}
              disabled={pending || usda.kind === "loading" || name.trim() === ""}
              aria-label={usda.kind === "loading" ? "Searching USDA" : "Search USDA foods"}
              aria-expanded={usda.kind !== "closed"}
              aria-controls="usda-search-results"
              onClick={() => {
                void searchUsda();
              }}
            >
              {usda.kind === "loading" ? "Searching" : "Search"}
            </button>
          </div>
          <datalist id="grocery-name-suggestions">
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        </div>
        <UsdaResults panel={usda} onPick={pickUsdaFood} />
        <button type="submit" className={`${primary} sm:col-start-2 sm:row-start-1 sm:self-end`} disabled={pending}>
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
                  item.held ? "border-ink/10 bg-ink/5" : "border-ink/15 bg-field"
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
                    <p className={item.held ? "text-ink/70" : undefined}>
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
          <div className="flex flex-wrap justify-center gap-2">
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

const usdaSlot = "sm:col-span-2 sm:col-start-1 sm:row-start-2";

function UsdaResults({ panel, onPick }: { panel: UsdaPanel; onPick: (food: UsdaFood) => void }) {
  switch (panel.kind) {
    case "closed":
      return null;
    case "loading":
      return (
        <p id="usda-search-results" className={`${usdaSlot} text-sm`} role="status">
          Searching USDA.
        </p>
      );
    case "empty":
      return (
        <p id="usda-search-results" className={`${usdaSlot} text-sm`} role="status">
          No matching foods.
        </p>
      );
    case "rate-limit":
      return (
        <p id="usda-search-results" className={`${usdaSlot} text-sm`} role="alert">
          {usdaSearchMessage.rateLimit}
        </p>
      );
    case "error":
      return (
        <p id="usda-search-results" className={`${usdaSlot} text-sm`} role="alert">
          {panel.text}
        </p>
      );
    case "ready":
      return (
        <ul
          id="usda-search-results"
          className={`${usdaSlot} grid max-h-64 overflow-auto rounded-md border border-ink/15 bg-card`}
          aria-label="USDA foods"
        >
          {panel.items.map((food, index) => {
            const line = usdaGroceryLine(food);
            return (
              <li key={`${line}-${index}`} className="border-b border-ink/10 last:border-b-0">
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-ink hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tomato"
                  onClick={() => onPick(food)}
                >
                  {line}
                </button>
              </li>
            );
          })}
        </ul>
      );
    default: {
      const unreachable: never = panel;
      return unreachable;
    }
  }
}
