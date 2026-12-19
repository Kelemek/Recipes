/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SearchForm } from "@/components/search-form";
import { RestaurantList } from "@/components/restaurant-list";
import { SlotSheet } from "@/components/slot-sheet";
import { GroceryBoard } from "@/components/grocery-board";
import { cancelVoiceSession } from "@/components/voice-recorder";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("@/server/actions", () => ({
  searchRecipes: vi.fn(async () => []),
  editEntry: vi.fn(),
  moveEntry: vi.fn(),
  placeNote: vi.fn(),
  placeRecipe: vi.fn(),
  removeEntry: vi.fn(),
  saveRestaurant: vi.fn(),
  addGroceryItem: vi.fn(),
  deleteGroceryItem: vi.fn(),
  holdGroceryItem: vi.fn(),
  orderGroceryList: vi.fn(),
  renameGroceryItem: vi.fn(),
  unholdGroceryItem: vi.fn(),
}));

vi.mock("@/components/barcode-scanner", () => ({
  BarcodeScanner: () => null,
}));

class FakeTrack {
  stop() {}
}
class FakeRecorder {
  static isTypeSupported() {
    return true;
  }
  state: "inactive" | "recording" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["voice"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function enableVoice() {
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [new FakeTrack()] })) },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ text: "lemon bars." }), { status: 200 })),
  );
}

async function dictate(label: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: label }));
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "Recording…");
  await user.click(screen.getByRole("button", { name: "Stop recording" }));
  await waitFor(() => {
    expect(screen.queryByText("Transcribing…")).toBeNull();
    expect(screen.queryByText("Recording…")).toBeNull();
  });
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  enableVoice();
});

afterEach(async () => {
  await cancelVoiceSession();
  cleanup();
  vi.unstubAllGlobals();
});

describe("voice input on kitchen fields", () => {
  test("fills recipe search on the home form", async () => {
    render(
      <SearchForm
        filters={{ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    await dictate("Search by voice");
    expect(screen.getByLabelText("Search recipes")).toHaveProperty("value", "lemon bars");
  });

  test("fills recipe search on the plan tray", async () => {
    render(
      <SearchForm
        filters={{ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
        action="/plan"
        idPrefix="plan"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    await dictate("Search by voice");
    expect(screen.getByLabelText("Search recipes")).toHaveProperty("value", "lemon bars");
  });

  test("fills restaurant search", async () => {
    render(<RestaurantList restaurants={[]} />);
    await dictate("Search by voice");
    expect(screen.getByLabelText("Search")).toHaveProperty("value", "lemon bars");
  });

  test("fills the slot sheet recipe search", async () => {
    render(
      <SlotSheet
        slot={{ planDate: "2026-12-19", mealType: "dinner" }}
        entries={[]}
        filters={{ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
        onClose={() => undefined}
      />,
    );
    await dictate("Search by voice");
    expect(screen.getByLabelText("Find a recipe")).toHaveProperty("value", "lemon bars");
  });

  test("fills the grocery name without adding the item", async () => {
    render(<GroceryBoard items={[]} suggestions={[]} />);
    await dictate("Dictate item name");
    expect(screen.getByLabelText("Item")).toHaveProperty("value", "lemon bars");
    expect(screen.queryByText("Added.")).toBeNull();
  });

  test("Scan stops a grocery recording", async () => {
    const user = userEvent.setup();
    render(<GroceryBoard items={[]} suggestions={[]} />);
    await user.click(screen.getByRole("button", { name: "Dictate item name" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Recording…");
    await user.click(screen.getByRole("button", { name: "Scan a barcode" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Stop recording" })).toBeNull();
    });
    expect(screen.getByLabelText("Item")).toHaveProperty("value", "");
  });

  test("keeps recipe Filters on the search row while a voice status shows", async () => {
    const user = userEvent.setup();
    render(
      <SearchForm
        filters={{ query: "", course: null, cuisine: null, mainIngredient: null, hideMushrooms: true }}
        action="/"
        idPrefix="recipes"
        choices={{ cuisines: [], mainIngredients: [] }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Search by voice" }));
    const status = await screen.findByRole("status");
    const input = screen.getByLabelText("Search recipes");
    const filters = screen.getByRole("button", { name: "Filters" });
    expect(sharedAncestor(input, filters).contains(status)).toBe(false);
    expect(filters.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters.className).toContain("h-11");
  });

  test("keeps restaurant Filters and Clear on the search row while a voice status shows", async () => {
    const user = userEvent.setup();
    render(<RestaurantList restaurants={[]} initialQuery="Culver" />);
    await user.click(screen.getByRole("button", { name: "Search by voice" }));
    const status = await screen.findByRole("status");
    const input = screen.getByLabelText("Search");
    const filters = screen.getByRole("button", { name: "Filters" });
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(sharedAncestor(input, filters).contains(status)).toBe(false);
    expect(sharedAncestor(input, clear).contains(status)).toBe(false);
    expect(filters.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters.className).toContain("h-11");
    expect(clear.className).toContain("h-11");
  });

  test("keeps grocery Add on the item row while a voice status shows", async () => {
    const user = userEvent.setup();
    render(<GroceryBoard items={[]} suggestions={[]} />);
    await user.click(screen.getByRole("button", { name: "Dictate item name" }));
    const status = await screen.findByRole("status");
    const input = screen.getByLabelText("Item");
    const add = screen.getByRole("button", { name: "Add" });
    const scan = screen.getByRole("button", { name: "Scan a barcode" });
    expect(sharedAncestor(input, add).contains(status)).toBe(false);
    expect(sharedAncestor(input, scan).contains(status)).toBe(false);
    expect(add.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(add.className).toContain("min-h-11");
    expect(scan.className).toContain("min-h-11");
  });
});

function sharedAncestor(left: HTMLElement, right: HTMLElement): HTMLElement {
  let node: HTMLElement | null = left.parentElement;
  while (node) {
    if (node.contains(right)) return node;
    node = node.parentElement;
  }
  throw new Error("shared toolbar ancestor is missing");
}
