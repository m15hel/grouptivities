// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderSectionTabs } from "./sectionTabs";

const tabs = [
  { id: "events", label: "Events" },
  { id: "wishlist", label: "Wishlist" },
];

describe("renderSectionTabs", () => {
  it("shows a tab for each view, with the open one selected, above its content", () => {
    const content = document.createElement("p");
    content.textContent = "the wishlist";
    const element = renderSectionTabs(tabs, "wishlist", content, () => undefined);
    const buttons = [...element.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(buttons.map((button) => button.textContent)).toEqual(["Events", "Wishlist"]);
    expect(buttons.map((button) => button.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(element.lastElementChild).toBe(content);
  });

  it("tells the page which tab was clicked", () => {
    const choose = vi.fn();
    const element = renderSectionTabs(tabs, "events", document.createElement("div"), choose);
    element.querySelectorAll<HTMLButtonElement>("[role=tab]")[1].click();
    expect(choose).toHaveBeenCalledWith("wishlist");
  });
});
