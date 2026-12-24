// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROUP_TOUR_STEPS, hasSeenTour, markTourSeen, requestTour, startTour, takeTourRequest, tooltipPosition, type TourStep } from "./tour";

const viewport = { width: 1000, height: 700 };
const card = { width: 300, height: 150 };

const steps: TourStep[] = [
  { target: "#one", title: "First", text: "The first button." },
  { target: "#two", title: "Second", text: "The second button." },
  { target: "#three", title: "Third", text: "The third button." },
];

function page(ids = ["one", "two", "three"]): void {
  document.body.innerHTML = ids.map((id) => `<button id="${id}">${id}</button>`).join("");
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
}

const overlay = () => document.querySelector(".tour");
const text = () => overlay()?.textContent ?? "";
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".tour button")].find((b) => b.textContent === label);

beforeEach(() => {
  localStorage.clear();
  page();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("where the guide's card goes", () => {
  it("sits below the button when there is room", () => {
    const { top, left } = tooltipPosition({ top: 100, left: 50, width: 120, height: 40 }, card, viewport);
    expect(top).toBeGreaterThanOrEqual(140);
    expect(left).toBeGreaterThanOrEqual(0);
  });

  it("goes above the button when there is no room below", () => {
    const { top } = tooltipPosition({ top: 640, left: 50, width: 120, height: 40 }, card, viewport);
    expect(top + card.height).toBeLessThanOrEqual(640);
  });

  it("stays on screen even for a button at the far right edge", () => {
    const { left } = tooltipPosition({ top: 100, left: 940, width: 60, height: 40 }, card, viewport);
    expect(left + card.width).toBeLessThanOrEqual(viewport.width);
    expect(left).toBeGreaterThanOrEqual(0);
  });
});

describe("remembering the guide was seen", () => {
  it("starts as not seen, and is seen once marked", () => {
    expect(hasSeenTour()).toBe(false);
    markTourSeen();
    expect(hasSeenTour()).toBe(true);
  });

  it("does not break when the browser won't let the page remember", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(hasSeenTour()).toBe(false);
    expect(() => markTourSeen()).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("the guide", () => {
  it("points at the first button with a title, a sentence, and how far along it is", () => {
    startTour(steps);
    expect(overlay()!.getAttribute("role")).toBe("dialog");
    expect(text()).toContain("First");
    expect(text()).toContain("The first button.");
    expect(text()).toContain("Step 1 of 3");
    expect(document.querySelector(".tour-spotlight")).toBeTruthy();
    expect(button("Next")).toBeTruthy();
    expect(button("Skip tour")).toBeTruthy();
    expect(button("Back")).toBeUndefined();
  });

  it("moves forward and back through the buttons", () => {
    startTour(steps);
    button("Next")!.click();
    expect(text()).toContain("Second");
    expect(text()).toContain("Step 2 of 3");
    expect(button("Back")).toBeTruthy();
    button("Back")!.click();
    expect(text()).toContain("First");
  });

  it("ends on the last step with Done, and is then remembered as seen", () => {
    const onEnd = vi.fn();
    startTour(steps, onEnd);
    button("Next")!.click();
    button("Next")!.click();
    expect(button("Next")).toBeUndefined();
    button("Done")!.click();
    expect(overlay()).toBeNull();
    expect(hasSeenTour()).toBe(true);
    expect(onEnd).toHaveBeenCalledWith(true);
  });

  it("can be skipped at any step, and is then remembered as seen", () => {
    const onEnd = vi.fn();
    startTour(steps, onEnd);
    button("Next")!.click();
    button("Skip tour")!.click();
    expect(overlay()).toBeNull();
    expect(hasSeenTour()).toBe(true);
    expect(onEnd).toHaveBeenCalledWith(false);
  });

  it("can be skipped with the Escape key", () => {
    startTour(steps);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(overlay()).toBeNull();
    expect(hasSeenTour()).toBe(true);
  });

  it("skips a step whose button isn't on the page, or is hidden", () => {
    document.getElementById("two")!.hidden = true;
    startTour(steps);
    expect(text()).toContain("Step 1 of 2");
    button("Next")!.click();
    expect(text()).toContain("Third");
  });

  it("does not open, or count as seen, when none of its buttons are on the page", () => {
    page([]);
    startTour(steps);
    expect(overlay()).toBeNull();
    expect(hasSeenTour()).toBe(false);
  });

  it("only ever shows one guide at a time", () => {
    startTour(steps);
    startTour(steps);
    expect(document.querySelectorAll(".tour")).toHaveLength(1);
  });
});

describe("an opening step that explains the app", () => {
  const withIntro: TourStep[] = [{ title: "Welcome", text: "What the app is." }, ...steps];
  const spotlight = () => document.querySelector<HTMLElement>(".tour-spotlight")!;

  it("is Step 0, points at no button, and leaves the button steps numbered from 1", () => {
    startTour(withIntro);
    expect(text()).toContain("Step 0 of 3");
    expect(spotlight().classList.contains("is-blank")).toBe(true);
    expect(button("Back")).toBeUndefined();
    expect(button("Skip tour")).toBeTruthy();
    button("Next")!.click();
    expect(text()).toContain("Step 1 of 3");
    expect(text()).toContain("First");
    expect(spotlight().classList.contains("is-blank")).toBe(false);
    button("Back")!.click();
    expect(text()).toContain("Step 0 of 3");
  });

  it("puts its card in the middle of the window", () => {
    startTour(withIntro);
    const card = document.querySelector<HTMLElement>(".tour-card")!;
    expect(parseFloat(card.style.left)).toBe((window.innerWidth - 300) / 2);
    expect(parseFloat(card.style.top)).toBe((window.innerHeight - 160) / 2);
  });

  it("does not open by itself when none of the buttons are on the page", () => {
    page([]);
    startTour(withIntro);
    expect(overlay()).toBeNull();
    expect(hasSeenTour()).toBe(false);
  });

  it("opens the group guide, saying what Grouptivities is", () => {
    const [intro] = GROUP_TOUR_STEPS;
    expect(intro.target).toBeUndefined();
    expect(intro.title).toBe("Welcome to Grouptivities");
    expect(intro.text).toContain("find when everyone is free");
    expect(GROUP_TOUR_STEPS).toHaveLength(8);
  });
});

describe("what the guide says", () => {
  it("has a handful of short steps, each with its own button to point at", () => {
    expect(GROUP_TOUR_STEPS.length).toBeGreaterThanOrEqual(5);
    expect(GROUP_TOUR_STEPS.length).toBeLessThanOrEqual(8);
    expect(new Set(GROUP_TOUR_STEPS.map((step) => step.target)).size).toBe(GROUP_TOUR_STEPS.length);
    for (const step of GROUP_TOUR_STEPS) {
      expect(step.title.length, step.title).toBeGreaterThan(0);
      expect(step.text.length, step.text).toBeLessThan(160);
    }
  });
});

describe("asking for the guide from Settings", () => {
  beforeEach(() => sessionStorage.clear());

  it("is picked up once on the group page, and not again", () => {
    expect(takeTourRequest()).toBe(false);
    requestTour();
    expect(takeTourRequest()).toBe(true);
    expect(takeTourRequest()).toBe(false);
  });

  it("does not break when the browser won't let the page remember", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => requestTour()).not.toThrow();
    expect(takeTourRequest()).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("where How this works lives", () => {
  const main = readFileSync("src/main.ts", "utf8");
  const sidebar = main.slice(main.indexOf('<div class="sidebar-actions">'), main.indexOf('<main id="grid-container"'));
  const settingsPage = main.slice(main.indexOf("function showSettingsPage"), main.indexOf("// Opened from a group?"));

  it("is in Settings and no longer in the group sidebar", () => {
    expect(sidebar).not.toContain("How this works");
    expect(settingsPage).toContain('<button id="show-tour" type="button" class="secondary">How this works</button>');
  });

  it("sits at the bottom of Settings, below the profile", () => {
    const help = settingsPage.indexOf('id="show-tour"');
    expect(help).toBeGreaterThan(settingsPage.indexOf('id="profile-form"'));
    expect(help).toBeGreaterThan(settingsPage.indexOf('id="profile-message"'));
  });

  it("is pointed at by the guide's last step through the sidebar's Settings button", () => {
    const last = GROUP_TOUR_STEPS[GROUP_TOUR_STEPS.length - 1];
    expect(last.target).toBe('.sidebar-actions a[href="?settings"]');
    expect(last.text).toContain("Settings");
  });
});
