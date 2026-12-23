"use client";

import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  browserCameraOpener,
  cameraBlockMessage,
  classifyCameraBlock,
  openRearCamera,
  stopMediaTracks,
} from "@/domain/barcode-camera";
import {
  GROCERY_NAME_MAX,
  groceryFailure,
  groceryRequesterDisplay,
  groceryUpcAfterNameEdit,
  type GroceryAck,
  type GroceryItem,
  type GrocerySuggestion,
  type GroceryUpcSource,
} from "@/domain/grocery";
import { openFoodFactsMessage, scannedProductFromResponse } from "@/domain/open-food-facts";
import {
  addGroceryItem,
  deleteGroceryItem,
  holdGroceryItem,
  orderGroceryList,
  renameGroceryItem,
  unholdGroceryItem,
} from "@/server/actions";
import { VoiceInputField } from "@/components/voice-input-field";
import { cancelVoiceSession } from "@/components/voice-recorder";
import { blurActiveElement } from "@/lib/ios-viewport";

const BarcodeScanner = dynamic(
  () => import("@/components/barcode-scanner").then((mod) => mod.BarcodeScanner),
  { ssr: false },
);

const primary =
  "min-h-11 rounded-md bg-green px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const orderedButton =
  "min-h-11 rounded-md bg-tomato px-4 py-2 text-on-accent disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";
const quiet =
  "min-h-11 rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

type ScanPhase = "idle" | "starting" | "camera" | "lookup";

type GroceryOptimistic =
  | { type: "add"; item: GroceryItem }
  | { type: "hold"; id: string; held: boolean }
  | { type: "rename"; id: string; name: string }
  | { type: "delete"; id: string };

export function GroceryBoard({
  items,
  suggestions,
}: {
  items: GroceryItem[];
  suggestions: GrocerySuggestion[];
}) {
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const lookupAbort = useRef<AbortController | null>(null);
  const [name, setName] = useState("");
  const [scannedUpc, setScannedUpc] = useState<string | null>(null);
  const [upcSource, setUpcSource] = useState<GroceryUpcSource>("none");
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAdd, setPendingAdd] = useState(false);
  const [pendingOrder, setPendingOrder] = useState(false);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [scan, setScan] = useState<ScanPhase>("idle");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [confirmOrder, setConfirmOrder] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [optimisticItems, applyOptimistic] = useOptimistic(items, applyGroceryChange);
  const scannerOpen = scan === "starting" || scan === "camera";
  const fieldLocked = pendingAdd || scan === "starting" || scan === "camera" || scan === "lookup";

  useEffect(() => {
    return () => {
      generation.current += 1;
      lookupAbort.current?.abort();
      stopMediaTracks(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  function markPending(id: string, pending: boolean) {
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function runItem(
    id: string,
    change: GroceryOptimistic,
    work: () => Promise<GroceryAck>,
    success: string,
    onSuccess?: () => void,
  ) {
    markPending(id, true);
    setMessage(null);
    startTransition(async () => {
      applyOptimistic(change);
      try {
        const outcome = await work();
        if (!outcome.ok) {
          setMessage(groceryFailure(outcome.reason));
          if (outcome.reason === "missing" || outcome.reason === "no-list") router.refresh();
          return;
        }
        onSuccess?.();
        setMessage(success);
      } catch {
        setMessage("Could not update the grocery list.");
      } finally {
        markPending(id, false);
      }
    });
  }

  function changeName(nextName: string) {
    if (scan === "lookup") {
      generation.current += 1;
      lookupAbort.current?.abort();
      lookupAbort.current = null;
      setScan("idle");
    }
    const next = groceryUpcAfterNameEdit({
      nextName,
      upc: scannedUpc,
      source: upcSource,
      suggestions,
    });
    setName(nextName);
    setScannedUpc(next.upc);
    setUpcSource(next.source);
  }

  function add() {
    void cancelVoiceSession();
    stopScan();
    const cleanedName = name.trim();
    if (cleanedName === "") return;
    const optimisticId = `optimistic:${cleanedName}`;
    setPendingAdd(true);
    setMessage(null);
    startTransition(async () => {
      applyOptimistic({
        type: "add",
        item: {
          id: optimisticId,
          listId: items[0]?.listId ?? "optimistic",
          name: cleanedName,
          upc: scannedUpc,
          held: false,
          requestedBy: null,
          requestedLabel: null,
        },
      });
      try {
        const outcome = await addGroceryItem(name, scannedUpc);
        if (!outcome.ok) {
          setMessage(groceryFailure(outcome.reason));
          if (outcome.reason === "missing" || outcome.reason === "no-list") router.refresh();
          return;
        }
        setName("");
        setScannedUpc(null);
        setUpcSource("none");
        setMessage("Added.");
      } catch {
        setMessage("Could not update the grocery list.");
      } finally {
        setPendingAdd(false);
      }
    });
  }

  const stopScan = useCallback(() => {
    generation.current += 1;
    lookupAbort.current?.abort();
    lookupAbort.current = null;
    stopMediaTracks(streamRef.current);
    streamRef.current = null;
    setCameraStream(null);
    setScan("idle");
  }, []);

  const closeScanner = useCallback(() => {
    stopScan();
    nameInput.current?.focus();
  }, [stopScan]);

  useEffect(() => {
    if (!scannerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeScanner();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scannerOpen, closeScanner]);

  function showNote(text: string) {
    setScan("idle");
    setMessage(text);
    nameInput.current?.focus();
  }

  async function startScan() {
    void cancelVoiceSession();
    stopScan();
    const ticket = generation.current;
    setScan("starting");
    setMessage(null);
    try {
      const stream = await openRearCamera(browserCameraOpener());
      if (generation.current !== ticket) {
        stopMediaTracks(stream);
        return;
      }
      streamRef.current = stream;
      setCameraStream(stream);
      setScan("camera");
    } catch (error) {
      if (generation.current !== ticket) return;
      setScan("idle");
      setMessage(cameraBlockMessage[classifyCameraBlock(error)]);
      nameInput.current?.focus();
    }
  }

  async function handleBarcode(barcode: string) {
    const ticket = generation.current;
    stopMediaTracks(streamRef.current);
    streamRef.current = null;
    setCameraStream(null);
    setScan("lookup");
    setMessage(null);
    const controller = new AbortController();
    lookupAbort.current = controller;
    try {
      const response = await fetch(`/api/open-food-facts?barcode=${encodeURIComponent(barcode)}`, {
        headers: { accept: "application/json" },
        redirect: "manual",
        signal: controller.signal,
      });
      if (generation.current !== ticket) return;
      const body: unknown = await response.json().catch(() => null);
      if (generation.current !== ticket) return;
      const product = scannedProductFromResponse(response.status, body, response.type === "opaqueredirect");
      if (!product.ok) {
        showNote(product.message);
        return;
      }
      setName(product.name);
      setScannedUpc(product.barcode);
      setUpcSource("scan");
      setScan("idle");
      setMessage("Found. Edit the name, then add it.");
      nameInput.current?.focus();
    } catch {
      if (generation.current !== ticket) return;
      showNote(openFoodFactsMessage.failed);
    }
  }

  function failCamera() {
    if (streamRef.current === null) return;
    stopScan();
    showNote(cameraBlockMessage.failed);
  }

  async function markOrdered() {
    setPendingOrder(true);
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
      setConfirmOrder(false);
      setMessage(
        outcome.nextListId
          ? "Held items are on the next list."
          : "List closed. The next one starts when you add an item.",
      );
    } catch {
      setMessage("Could not update the grocery list.");
    } finally {
      setPendingOrder(false);
    }
  }

  return (
    <div className="grid gap-6">
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div>
          <label htmlFor="grocery-name">Item</label>
          <VoiceInputField
            inputRef={nameInput}
            id="grocery-name"
            name="name"
            type="text"
            list="grocery-name-suggestions"
            maxLength={GROCERY_NAME_MAX}
            autoComplete="off"
            required
            value={name}
            disabled={fieldLocked}
            onChange={changeName}
            micLabel={{ idle: "Dictate item name", active: "Stop recording" }}
            trailing={
              <button
                type="button"
                className={`${quiet} inline-flex h-11 shrink-0 items-center whitespace-nowrap`}
                disabled={pendingAdd || scan !== "idle"}
                aria-label={scanButtonLabel(scan)}
                aria-expanded={scannerOpen}
                aria-controls={scannerOpen ? "barcode-scanner" : undefined}
                onClick={() => {
                  void startScan();
                }}
              >
                {scanButtonText(scan)}
              </button>
            }
            toolbar={
              <button type="submit" className={`${primary} h-11`} disabled={fieldLocked}>
                {pendingAdd ? "Adding" : "Add"}
              </button>
            }
          />
          <datalist id="grocery-name-suggestions">
            {suggestions.map((suggestion) => (
              <option key={suggestion.name} value={suggestion.name} />
            ))}
          </datalist>
        </div>
        {scannerOpen || scan === "lookup" ? (
          <div
            id="barcode-scanner"
            role="region"
            aria-label="Barcode scanner"
            className="grid gap-2 rounded-md border border-ink/15 bg-card p-3"
          >
            <p className="text-sm">
              {scan === "lookup"
                ? "Looking up that barcode."
                : scan === "camera"
                  ? "Point the camera at a barcode."
                  : "Starting the camera."}
            </p>
            {scan === "camera" && cameraStream ? (
              <BarcodeScanner
                stream={cameraStream}
                onDetected={(barcode) => {
                  void handleBarcode(barcode);
                }}
                onFailed={failCamera}
              />
            ) : null}
            <div className="flex justify-end">
              <button type="button" className={quiet} onClick={closeScanner}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </form>

      {message ? <p role="status">{message}</p> : null}

      {optimisticItems.length === 0 ? <p>Nothing on the list yet.</p> : null}

      {optimisticItems.length > 0 ? (
        <ul className="grid gap-2" aria-label="Open grocery list">
          {optimisticItems.map((item) => {
            const who = groceryRequesterDisplay(item.requestedLabel);
            const editing = editingId === item.id;
            const confirmingDelete = confirmDeleteId === item.id;
            const itemPending = pendingIds.has(item.id) || item.id.startsWith("optimistic:");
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
                      const nextName = draft;
                      runItem(
                        item.id,
                        { type: "rename", id: item.id, name: nextName.trim() },
                        () => renameGroceryItem(item.id, nextName),
                        "Saved.",
                        () => setEditingId(null),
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
                        disabled={itemPending}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        className={quiet}
                        disabled={itemPending}
                        onClick={() => {
                          blurActiveElement();
                          setEditingId(null);
                        }}
                      >
                        Cancel
                      </button>
                      <button type="submit" className={quiet} disabled={itemPending}>
                        {itemPending ? "Saving" : "Save"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <p className={item.held ? "text-muted" : undefined}>
                      <span className="font-semibold">{item.name}</span>
                      {item.held ? <span className="ml-2 text-sm font-semibold">Held</span> : null}
                      {itemPending ? <span className="ml-2 text-sm">Saving</span> : null}
                      {who ? <span className="ml-2 text-sm">· {who}</span> : null}
                    </p>
                    {confirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <p className="text-sm font-semibold text-tomato">Remove {item.name}?</p>
                        <button
                          type="button"
                          className={quiet}
                          disabled={itemPending}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          className={quiet}
                          disabled={itemPending}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            runItem(item.id, { type: "delete", id: item.id }, () => deleteGroceryItem(item.id), "Removed.");
                          }}
                        >
                          Confirm delete
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          className={quiet}
                          disabled={itemPending}
                          aria-label={item.held ? `Unhold ${item.name}` : `Hold ${item.name}`}
                          onClick={() => {
                            runItem(
                              item.id,
                              { type: "hold", id: item.id, held: !item.held },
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
                          disabled={itemPending}
                          aria-label={`Edit ${item.name}`}
                          onClick={() => {
                            setEditingId(item.id);
                            setDraft(item.name);
                            setConfirmDeleteId(null);
                            setMessage(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={quiet}
                          disabled={itemPending}
                          aria-label={`Delete ${item.name}`}
                          onClick={() => {
                            setConfirmDeleteId(item.id);
                            setMessage(null);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {optimisticItems.length > 0 ? (
        <div className="grid gap-3">
          <p className="text-sm">
            Ordered closes this list. Items you did not hold stay as purchased. Held items move to the next list.
          </p>
          {confirmOrder ? (
            <div className="grid gap-3 rounded-md border border-ink/15 bg-card p-4">
              <p className="font-semibold">Mark this list as ordered?</p>
              <p className="text-sm">Held items move to the next list. Everything else stays as purchased.</p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={quiet} disabled={pendingOrder} onClick={() => setConfirmOrder(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={orderedButton}
                  disabled={pendingOrder}
                  onClick={() => {
                    void markOrdered();
                  }}
                >
                  {pendingOrder ? "Saving" : "Confirm ordered"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={orderedButton}
                disabled={pendingOrder}
                onClick={() => setConfirmOrder(true)}
              >
                Ordered
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function applyGroceryChange(items: GroceryItem[], change: GroceryOptimistic): GroceryItem[] {
  switch (change.type) {
    case "add":
      return [...items, change.item];
    case "hold":
      return items.map((item) => (item.id === change.id ? { ...item, held: change.held } : item));
    case "rename":
      return items.map((item) => (item.id === change.id ? { ...item, name: change.name } : item));
    case "delete":
      return items.filter((item) => item.id !== change.id);
    default: {
      const unreachable: never = change;
      return unreachable;
    }
  }
}

function scanButtonText(scan: ScanPhase): string {
  switch (scan) {
    case "idle":
      return "Scan";
    case "starting":
    case "camera":
      return "Scanning";
    case "lookup":
      return "Looking up";
    default: {
      const unreachable: never = scan;
      return unreachable;
    }
  }
}

function scanButtonLabel(scan: ScanPhase): string {
  switch (scan) {
    case "idle":
      return "Scan a barcode";
    case "starting":
    case "camera":
      return "Scanning a barcode";
    case "lookup":
      return "Looking up barcode";
    default: {
      const unreachable: never = scan;
      return unreachable;
    }
  }
}
