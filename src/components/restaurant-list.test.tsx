import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { RestaurantList } from "@/components/restaurant-list";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined, replace: () => undefined }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/server/actions", () => ({
  saveRestaurant: vi.fn(),
}));

const PLACE = "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d13";

describe("RestaurantList cards", () => {
  test("shows a menu link beside the card without nesting anchors", () => {
    const html = renderToStaticMarkup(
      <RestaurantList
        restaurants={[
          {
            id: PLACE,
            name: "Culver's",
            notes: null,
            cuisine: "American",
            menuUrl: "https://culvers.com/menu",
            timesOrdered: 1,
            orders: [{ id: "7b0e6b4a-6d2e-4d1a-9c1a-2f5c8a1b0d11", memberName: "Dad", orderText: "burger", sortOrder: 0 }],
          },
        ]}
      />,
    );
    expect(html).toContain(`/restaurants/${PLACE}`);
    expect(html).toContain('href="https://culvers.com/menu"');
    expect(html).toContain(">Menu<");
    expect(html).not.toContain("›");
    expect(html.match(/<a /g)?.length).toBe(2);
  });

  test("skips the menu link when no URL is saved", () => {
    const html = renderToStaticMarkup(
      <RestaurantList
        restaurants={[
          {
            id: PLACE,
            name: "Culver's",
            notes: null,
            cuisine: null,
            menuUrl: null,
            timesOrdered: 0,
            orders: [],
          },
        ]}
      />,
    );
    expect(html.match(/<a /g)?.length).toBe(1);
    expect(html).not.toContain(">Menu<");
    expect(html).not.toContain("›");
  });
});