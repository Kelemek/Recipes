/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GroceryBoard } from "@/components/grocery-board";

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
