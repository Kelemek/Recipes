import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { RestaurantMenuLink } from "@/components/restaurant-menu-link";

describe("RestaurantMenuLink", () => {
  test("renders a safe external menu link", () => {
    const html = renderToStaticMarkup(<RestaurantMenuLink menuUrl="https://culvers.com/menu" />);
    expect(html).toContain('href="https://culvers.com/menu"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain(">Menu<");
  });

  test("omits javascript and missing URLs", () => {
    expect(renderToStaticMarkup(<RestaurantMenuLink menuUrl="javascript:alert(1)" />)).toBe("");
    expect(renderToStaticMarkup(<RestaurantMenuLink menuUrl={null} />)).toBe("");
  });
});