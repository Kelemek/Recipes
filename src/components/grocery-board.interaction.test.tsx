/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GroceryBoard } from "@/components/grocery-board";
import {
  addGroceryItem,
  deleteGroceryItem,
  holdGroceryItem,
  orderGroceryList,
  renameGroceryItem,
  unholdGroceryItem,
} from "@/server/actions";
import { openRearCamera } from "@/domain/barcode-camera";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

vi.mock("@/server/actions", () => ({
  addGroceryItem: vi.fn(),
  deleteGroceryItem: vi.fn(),
  holdGroceryItem: vi.fn(),
  orderGroceryList: vi.fn(),
  renameGroceryItem: vi.fn(),
  unholdGroceryItem: vi.fn(),
}));

vi.mock("@/components/barcode-scanner", () => ({
  BarcodeScanner: ({ onDetected }: { onDetected: (barcode: string) => void }) => (
    <button type="button" onClick={() => onDetected("012345678905")}>
      Fake scan
    </button>
  ),
}));

vi.mock("@/domain/barcode-camera", async () => {
  const actual = await vi.importActual<typeof import("@/domain/barcode-camera")>("@/domain/barcode-camera");
  return {
    ...actual,
    openRearCamera: vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GroceryBoard lookup ticket", () => {
  test("keeps a later typed name when an older lookup finishes", async () => {
    const user = userEvent.setup();
    let finish: ((value: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    render(<GroceryBoard items={[]} suggestions={[]} />);
    await user.click(screen.getByRole("button", { name: "Scan a barcode" }));
    await user.click(await screen.findByRole("button", { name: "Fake scan" }));
    expect(await screen.findByRole("region", { name: "Barcode scanner" })).toBeTruthy();
    const field = screen.getByLabelText("Item");
    expect(field).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.type(field, "oat milk");
    finish?.(
      new Response(JSON.stringify({ name: "Cheerios", barcode: "012345678905" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Item")).toHaveProperty("value", "oat milk");
    });
  });
});

const milk = {
  id: "item-1",
  listId: "list-1",
  name: "Milk",
  upc: null,
  held: false,
  requestedBy: null,
  requestedLabel: "cook@example.com",
};

describe("GroceryBoard list actions", () => {
  test("adds, holds, edits, deletes, and orders items", async () => {
    const user = userEvent.setup();
    vi.mocked(addGroceryItem).mockResolvedValue({ ok: true, id: "item-2" });
    vi.mocked(holdGroceryItem).mockResolvedValue({ ok: true, id: "item-1" });
    vi.mocked(unholdGroceryItem).mockResolvedValue({ ok: true, id: "item-1" });
    vi.mocked(renameGroceryItem).mockResolvedValue({ ok: true, id: "item-1" });
    vi.mocked(deleteGroceryItem).mockResolvedValue({ ok: true, id: "item-1" });
    vi.mocked(orderGroceryList).mockResolvedValue({ ok: true, nextListId: "list-2" });
    const { rerender } = render(
      <GroceryBoard items={[milk]} suggestions={[{ name: "Milk", upc: null }]} />,
    );
    await user.type(screen.getByLabelText("Item"), "Eggs");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Added.");
    expect(addGroceryItem).toHaveBeenCalledWith("Eggs", null);

    await user.click(screen.getByRole("button", { name: "Hold Milk" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Held.");
    rerender(<GroceryBoard items={[{ ...milk, held: true }]} suggestions={[]} />);
    await user.click(screen.getByRole("button", { name: "Unhold Milk" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Back on the list.");

    await user.click(screen.getByRole("button", { name: "Edit Milk" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Oat milk");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(renameGroceryItem).toHaveBeenCalledWith("item-1", "Oat milk");
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Saved.");

    await user.click(screen.getByRole("button", { name: "Delete Milk" }));
    await user.click(screen.getByRole("button", { name: "Keep" }));
    await user.click(screen.getByRole("button", { name: "Delete Milk" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(deleteGroceryItem).toHaveBeenCalledWith("item-1");

    await user.click(screen.getByRole("button", { name: "Ordered" }));
    await user.click(screen.getByRole("button", { name: "Confirm ordered" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Held items are on the next list.");
  });

  test("shows a camera block and fills the name after a successful lookup", async () => {
    const user = userEvent.setup();
    vi.mocked(openRearCamera).mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    render(<GroceryBoard items={[]} suggestions={[]} />);
    expect(screen.getByText("Nothing on the list yet.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Scan a barcode" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "Camera access was denied. You can type the item instead.",
    );

    vi.mocked(openRearCamera).mockResolvedValue({ getTracks: () => [] } as unknown as MediaStream);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ name: "Cheerios", barcode: "012345678905" }), { status: 200 })),
    );
    await user.click(screen.getByRole("button", { name: "Scan a barcode" }));
    await user.click(await screen.findByRole("button", { name: "Fake scan" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Found. Edit the name, then add it.");
    expect(screen.getByLabelText("Item")).toHaveProperty("value", "Cheerios");
  });

  test("shows a write failure and an empty-list order error", async () => {
    const user = userEvent.setup();
    vi.mocked(addGroceryItem).mockResolvedValue({ ok: false, reason: "blank" });
    vi.mocked(orderGroceryList).mockRejectedValue(new Error("down"));
    render(<GroceryBoard items={[milk]} suggestions={[]} />);
    await user.type(screen.getByLabelText("Item"), "Eggs");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Add a name before saving.");
    await user.click(screen.getByRole("button", { name: "Ordered" }));
    await user.click(screen.getByRole("button", { name: "Confirm ordered" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Could not update the grocery list.");
  });

  test("holds an item immediately and leaves the rest of the list usable", async () => {
    const user = userEvent.setup();
    let finish: ((value: { ok: true; id: string }) => void) | undefined;
    vi.mocked(holdGroceryItem).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(
      <GroceryBoard
        items={[
          milk,
          { ...milk, id: "item-2", name: "Eggs", requestedLabel: null },
        ]}
        suggestions={[]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Hold Milk" }));
    expect(await screen.findByRole("button", { name: "Unhold Milk" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hold Eggs" })).toHaveProperty("disabled", false);
    expect(screen.getByRole("button", { name: "Unhold Milk" })).toHaveProperty("disabled", true);
    finish?.({ ok: true, id: "item-1" });
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Held.");
  });

  test("shows a new item before the add finishes and rolls back a failed hold", async () => {
    const user = userEvent.setup();
    let finishAdd: ((value: { ok: true; id: string }) => void) | undefined;
    vi.mocked(addGroceryItem).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishAdd = resolve;
        }),
    );
    vi.mocked(holdGroceryItem).mockResolvedValue({ ok: false, reason: "missing" });
    render(<GroceryBoard items={[milk]} suggestions={[]} />);
    await user.type(screen.getByLabelText("Item"), "Eggs");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Eggs")).toBeTruthy();
    finishAdd?.({ ok: true, id: "item-2" });
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Added.");

    await user.click(screen.getByRole("button", { name: "Hold Milk" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "That item is no longer on the open list.",
    );
    expect(screen.getByRole("button", { name: "Hold Milk" })).toBeTruthy();
  });

  test("keeps the rename form open when save fails", async () => {
    const user = userEvent.setup();
    vi.mocked(renameGroceryItem).mockResolvedValue({ ok: false, reason: "blank" });
    render(<GroceryBoard items={[milk]} suggestions={[]} />);
    await user.click(screen.getByRole("button", { name: "Edit Milk" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Oat milk");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Add a name before saving.");
    expect(screen.getByLabelText("Name")).toHaveProperty("value", "Oat milk");
  });
});
