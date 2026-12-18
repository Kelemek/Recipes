import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { newRestaurantDraft, RestaurantForm } from "@/components/restaurant-form";

describe("RestaurantForm", () => {
  test("includes a menu URL field on create and edit", () => {
    const html = renderToStaticMarkup(
      <RestaurantForm
        mode="create"
        heading="Add restaurant"
        draft={{ ...newRestaurantDraft(), menuUrl: "https://example.com/menu" }}
        cuisines={[]}
        pending={false}
        onChange={() => undefined}
        onCancel={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(html).toContain('id="restaurant-menu-url"');
    expect(html).toContain('type="url"');
    expect(html).toContain('placeholder="https://..."');
    expect(html).toContain('value="https://example.com/menu"');
  });
});