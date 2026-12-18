import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { newRestaurantDraft, RestaurantForm } from "@/components/restaurant-form";

describe("RestaurantForm", () => {
  test("includes a menu URL text field on create", () => {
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
    expect(html).toContain('id="restaurant-menu-url" type="text"');
    expect(html).not.toContain('type="url"');
    expect(html).toContain('placeholder="https://..."');
    expect(html).toContain('value="https://example.com/menu"');
  });

  test("uses the same menu URL text field on edit", () => {
    const html = renderToStaticMarkup(
      <RestaurantForm
        mode="edit"
        heading="Edit Culver's"
        draft={{ ...newRestaurantDraft(), name: "Culver's", menuUrl: "https://culvers.com/menu" }}
        cuisines={[]}
        pending={false}
        onChange={() => undefined}
        onCancel={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(html).toContain('id="restaurant-menu-url" type="text"');
    expect(html).not.toContain('type="url"');
    expect(html).toContain('value="https://culvers.com/menu"');
  });
});