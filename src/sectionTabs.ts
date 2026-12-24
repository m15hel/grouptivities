// The little row of tabs along the top of a menu section that holds several views (like the Fun section's tabs),
// with the chosen view's content underneath.

export interface SectionTab {
  id: string;
  label: string;
}

/** A section's tab row, then the content of whichever tab is chosen. `choose` is called when a tab is clicked. */
export function renderSectionTabs(tabs: readonly SectionTab[], active: string, content: HTMLElement, choose: (id: string) => void): HTMLElement {
  const element = document.createElement("section");
  element.className = "fun";
  const tabBar = document.createElement("div");
  tabBar.className = "segmented fun-tabs";
  tabBar.setAttribute("role", "tablist");
  tabBar.replaceChildren(
    ...tabs.map(({ id, label }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary small segment";
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(id === active));
      button.setAttribute("aria-checked", String(id === active));
      button.textContent = label;
      button.addEventListener("click", () => choose(id));
      return button;
    }),
  );
  element.append(tabBar, content);
  return element;
}
