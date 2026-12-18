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
    const html = renderToStaticMarkup(<GroceryBoard items={[]} suggestions={["Oat milk"]} />);
    expect(html).toContain('id="grocery-name-suggestions"');
    expect(html).toContain('list="grocery-name-suggestions"');
    expect(html).toContain("Oat milk");
    expect(html).toContain('aria-label="Scan a barcode"');
    expect(html).toContain(">Scan<");
    expect(html).not.toContain("USDA");
    expect(html).not.toContain("usda");
    expect(html).not.toContain("Search");
  });
});
