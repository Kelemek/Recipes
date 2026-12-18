import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { VoiceSearchField } from "@/components/voice-search-field";

describe("VoiceSearchField SSR", () => {
  test("renders the input without a mic button on the server", () => {
    const html = renderToStaticMarkup(
      <VoiceSearchField id="demo-search" type="search" value="tacos" onChange={() => undefined} />,
    );
    expect(html).toContain('id="demo-search"');
    expect(html).toContain('value="tacos"');
    expect(html).not.toContain("Search by voice");
    expect(html).not.toContain("<button");
  });

  test("allows custom mic labels and trailing actions in markup", () => {
    const html = renderToStaticMarkup(
      <VoiceSearchField
        id="grocery-name"
        value=""
        onChange={() => undefined}
        micLabel={{ idle: "Dictate item name", active: "Stop listening" }}
        trailing={<button type="button">Scan</button>}
      />,
    );
    expect(html).toContain('id="grocery-name"');
    expect(html).toContain(">Scan<");
    expect(html).not.toContain("Dictate item name");
  });
});