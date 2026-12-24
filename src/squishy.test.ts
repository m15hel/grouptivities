// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createSquishyView, pickReaction, recordSquish, squishCount } from "./squishy";
import { TOYS } from "./toyInfo";

const REACTIONS = TOYS.glowy.reactions;

describe("pickReaction", () => {
  it("never repeats the previous reaction", () => {
    for (const previous of REACTIONS) {
      for (const roll of [0, 0.5, 0.999]) {
        expect(pickReaction(previous, REACTIONS, () => roll)).not.toBe(previous);
      }
    }
  });
});

describe("Squish tab", () => {
  it("counts squishes and shows a reaction", () => {
    localStorage.clear();
    const { element } = createSquishyView();
    const figure = element.querySelector<HTMLButtonElement>(".squishy-button")!;
    figure.dispatchEvent(new Event("pointerdown"));
    figure.dispatchEvent(new Event("pointerup"));
    figure.dispatchEvent(new Event("pointerdown"));

    expect(element.querySelector(".squishy-count")!.textContent).toBe("Glowy: squished 2 times");
    expect(REACTIONS).toContain(element.querySelector(".squishy-reaction")!.textContent);
    expect(figure.classList.contains("squished")).toBe(true);
  });

  it("switches toys and uses that toy's reactions", () => {
    localStorage.clear();
    const { element } = createSquishyView();
    const puppy = [...element.querySelectorAll<HTMLButtonElement>(".toy-option")].find((option) => option.textContent === "Puppy")!;
    puppy.click();
    element.querySelector(".squishy-button")!.dispatchEvent(new Event("pointerdown"));
    expect(TOYS.puppy.reactions).toContain(element.querySelector(".squishy-reaction")!.textContent);
    expect(localStorage.getItem("busy.squishToy")).toBe("puppy");
  });

  it("keeps a separate count for each animal", () => {
    localStorage.clear();
    const { element } = createSquishyView();
    const pick = (label: string) =>
      [...element.querySelectorAll<HTMLButtonElement>(".toy-option")].find((option) => option.textContent === label)!.click();
    const figure = element.querySelector(".squishy-button")!;
    const count = () => element.querySelector(".squishy-count")!.textContent;

    pick("Puppy");
    for (let i = 0; i < 3; i++) figure.dispatchEvent(new Event("pointerdown"));
    expect(count()).toBe("Puppy: squished 3 times");
    pick("Seal");
    expect(count()).toBe("Seal: squished 0 times");
    pick("Puppy");
    expect(count()).toBe("Puppy: squished 3 times");
  });

  it("counts squishes from the sidebar toys on the Squish tab too", () => {
    localStorage.clear();
    const { element } = createSquishyView();
    recordSquish("glowy");
    expect(element.querySelector(".squishy-count")!.textContent).toBe("Glowy: squished 1 time");
  });

  it("gives an old single total to Glowy", () => {
    localStorage.clear();
    localStorage.setItem("busy.squishCount", "42");
    expect(squishCount("glowy")).toBe(42);
    expect(squishCount("otter")).toBe(0);
  });

  it("turns the lights off and on", () => {
    const { element } = createSquishyView();
    const lights = element.querySelector<HTMLButtonElement>(".squishy-lights")!;
    lights.click();
    expect(element.classList.contains("lights-off")).toBe(true);
    expect(lights.textContent).toBe("Lights on");
  });
});
