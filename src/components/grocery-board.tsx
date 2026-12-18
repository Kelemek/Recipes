"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  type GroceryOrderResult,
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
import { VoiceSearchField, type VoiceSearchHandle } from "@/components/voice-search-field";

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

export function GroceryBoard({
  items,
  suggestions,
}: {
  items: GroceryItem[];
  suggestions: GrocerySuggestion[];
}) {
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const voiceRef = useRef<VoiceSearchHandle>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const lookupAbort = useRef<AbortController | null>(null);
  const [name, setName] = useState("");
  const [scannedUpc, setScannedUpc] = useState<string | null>(null);
  const [upcSource, setUpcSource] = useState<GroceryUpcSource>("none");
  const [message, setMessage] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [scan, setScan] = useState<ScanPhase>("idle");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [confirmOrder, setConfirmOrder] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const pending = pendingKey !== null;
  const scannerOpen = scan === "starting" || scan === "camera";
  const fieldLocked = pending || scan === "starting" || scan === "camera" || scan === "lookup";
  const micLocked = fieldLocked;

  useEffect(() => {
    return () => {
      generation.current += 1;
      lookupAbort.current?.abort();
      stopMediaTracks(streamRef.current);
      streamRef.current = null;
    };
  }, []);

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
    } catch {
      setMessage("Could not update the grocery list.");
    } finally {
      setPendingKey(null);
    }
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
    stopScan();
    void run(
      "add",
      async () => {
        const outcome = await addGroceryItem(name, scannedUpc);
        if (outcome.ok) {
          setName("");
          setScannedUpc(null);
          setUpcSource("none");
        }
        return outcome;
      },
      "Added.",
    );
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
    voiceRef.current?.stopListening();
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
      setConfirmOrder(false);
      setMessage(
        outcome.nextListId
          ? "Held items are on the next list."
          : "List closed. The next one starts when you add an item.",
      );
      router.refresh();
    } catch {
      setMessage("Could not update the grocery list.");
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
          <VoiceSearchField
            ref={voiceRef}
            inputRef={nameInput}
            id="grocery-name"
            name="name"
            type="text"
            list="grocery-name-suggestions"
            maxLength={GROCERY_NAME_MAX}
            autoComplete="off"
            required
            value={name}
            disabled={micLocked}
            transcriptMode="append"
            onChange={changeName}
            micLabel={{ idle: "Dictate item name", active: "Stop listening" }}
            trailing={
              <button
                type="button"
                className={`${quiet} inline-flex shrink-0 items-center whitespace-nowrap`}
                disabled={pending || scan !== "idle"}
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
            className={`${scanSlot} grid gap-2 rounded-md border border-ink/15 bg-card p-3`}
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
        <button type="submit" className={`${primary} sm:col-start-2 sm:row-start-1 sm:self-end`} disabled={fieldLocked}>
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
            const confirmingDelete = confirmDeleteId === item.id;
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
                      <button type="button" className={quiet} disabled={pending} onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                      <button type="submit" className={quiet} disabled={pending}>
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <p className={item.held ? "text-muted" : undefined}>
                      <span className="font-semibold">{item.name}</span>
                      {item.held ? <span className="ml-2 text-sm font-semibold">Held</span> : null}
                      {who ? <span className="ml-2 text-sm">· {who}</span> : null}
                    </p>
                    {confirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <p className="text-sm font-semibold text-tomato">Remove {item.name}?</p>
                        <button
                          type="button"
                          className={quiet}
                          disabled={pending}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          className={quiet}
                          disabled={pending}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void run(`delete-${item.id}`, () => deleteGroceryItem(item.id), "Removed.");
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
                            setConfirmDeleteId(null);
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

      {items.length > 0 ? (
        <div className="grid gap-3">
          <p className="text-sm">
            Ordered closes this list. Items you did not hold stay as purchased. Held items move to the next list.
          </p>
          {confirmOrder ? (
            <div className="grid gap-3 rounded-md border border-ink/15 bg-card p-4">
              <p className="font-semibold">Mark this list as ordered?</p>
              <p className="text-sm">Held items move to the next list. Everything else stays as purchased.</p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={quiet} disabled={pending} onClick={() => setConfirmOrder(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={orderedButton}
                  disabled={pending}
                  onClick={() => {
                    void markOrdered();
                  }}
                >
                  {pendingKey === "order" ? "Saving" : "Confirm ordered"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={orderedButton}
                disabled={pending}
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

const scanSlot = "sm:col-span-2 sm:col-start-1 sm:row-start-2";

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
