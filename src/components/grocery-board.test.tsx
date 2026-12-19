import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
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

describe("GroceryBoard markup", () => {
  test("keeps history suggestions and offers barcode scan", () => {
    const html = renderToStaticMarkup(
      <GroceryBoard
        items={[
          {
            id: "item-1",
            listId: "list-1",
            name: "Oat milk",
            upc: "012345678905",
            held: false,
            requestedBy: null,
            requestedLabel: null,
          },
        ]}
        suggestions={[{ name: "Oat milk", upc: "012345678905" }]}
      />,
    );
    expect(html).toContain('id="grocery-name-suggestions"');
    expect(html).toContain('list="grocery-name-suggestions"');
    expect(html).toContain("Oat milk");
    expect(html).not.toContain("012345678905");
    expect(html).toContain('aria-label="Scan a barcode"');
    expect(html).toContain(">Scan<");
    expect(html).not.toContain("Dictate item name");
    expect(html).not.toContain("Search by voice");
    expect(html).not.toContain("USDA");
    expect(html).not.toContain("usda");
    expect(html).not.toContain("Search");
  });
});
