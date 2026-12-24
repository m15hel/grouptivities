// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createSilentAudio, type KartAudio } from "./kartAudio";
import { bestLapText, createKartMenu } from "./kartMenu";
import { defaultChoices, type MenuChoices } from "./kartMenuState";
import { CUPS, TRACKS, trackById } from "./tracks";

// jsdom cannot draw; having no drawing context is the case the menu must handle quietly.
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
});

function buildMenu(overrides: Partial<MenuChoices> = {}, audio: KartAudio = createSilentAudio()) {
  const onChange = vi.fn();
  const onPlay = vi.fn();
  const menu = createKartMenu({ choices: { ...defaultChoices(), ...overrides }, audio, bestLapMs: (id) => (id === TRACKS[0].id ? 65400 : 0), onChange, onPlay });
  document.body.replaceChildren(menu.element);
  return { menu, onChange, onPlay };
}

const radios = (name: string) => [...document.querySelectorAll<HTMLButtonElement>(`[role="radiogroup"][aria-label="${name}"] [role="radio"]`)];
const headings = () => [...document.querySelectorAll<HTMLDetailsElement>("details.menu-group")];
const heading = (name: string) => headings().find((node) => node.querySelector(".menu-group-name")!.textContent === name)!;
const checked = (name: string) => radios(name).filter((radio) => radio.getAttribute("aria-checked") === "true");

describe("the Karts menu", () => {
  it("has a Play button that starts the race", () => {
    const { onPlay } = buildMenu();
    const play = document.querySelector<HTMLButtonElement>(".game-start")!;
    expect(play.textContent).toBe("Play");
    play.click();
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it("can disable Play and change its words while loading", () => {
    const { menu } = buildMenu();
    menu.setPlay("Loading…", false);
    const play = document.querySelector<HTMLButtonElement>(".game-start")!;
    expect(play.disabled).toBe(true);
    expect(play.textContent).toBe("Loading…");
    menu.setPlay("Play", true);
    expect(play.disabled).toBe(false);
  });

  it("shows the remembered choices as selected, with exactly one in each group", () => {
    buildMenu({ mode: "single", difficulty: "hard", driver: "seal" });
    for (const group of ["Mode", "Difficulty", "Driver", "Cup", "Track"]) expect(checked(group)).toHaveLength(1);
    expect(checked("Mode")[0].getAttribute("aria-label")).toBe("Single Race");
    expect(checked("Difficulty")[0].textContent).toBe("Hard");
    expect(checked("Driver")[0].getAttribute("aria-label")).toBe("Seal");
  });

  it("shows cups for a Grand Prix and tracks for a single race", () => {
    buildMenu({ mode: "grandprix" });
    const sections = [...document.querySelectorAll<HTMLElement>(".kart-section")];
    expect(sections.map((section) => section.hidden)).toEqual([false, true]);
  });

  it("switches mode, shows the other list, and reports the change", () => {
    const { onChange } = buildMenu({ mode: "grandprix" });
    radios("Mode")[1].click();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "single" }));
    expect([...document.querySelectorAll<HTMLElement>(".kart-section")].map((section) => section.hidden)).toEqual([true, false]);
    expect(checked("Mode")[0].getAttribute("aria-label")).toBe("Single Race");
  });

  it("reports a chosen track, difficulty, driver, and cup", () => {
    const { onChange } = buildMenu({ mode: "single" });
    const lastTrack = TRACKS[TRACKS.length - 1];
    radios("Track")[TRACKS.length - 1].click();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ trackId: lastTrack.id }));
    radios("Difficulty")[0].click();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ difficulty: "easy", trackId: lastTrack.id }));
    radios("Driver")[1].click();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ driver: "puppy" }));
    radios("Cup")[CUPS.length - 1].click();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ cupId: CUPS[CUPS.length - 1].id }));
  });

  it("moves the pick with the arrow keys and keeps only the picked one tabbable", () => {
    const { onChange } = buildMenu({ difficulty: "easy" });
    const first = radios("Difficulty")[0];
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ difficulty: "normal" }));
    expect(radios("Difficulty").map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("describes each track with its best lap", () => {
    buildMenu({ mode: "single" });
    const first = radios("Track")[0];
    expect(first.textContent).toContain(TRACKS[0].name);
    expect(first.textContent).toContain("Best lap 1:05.4");
    expect(bestLapText(0)).toBe("No best lap yet");
  });

  it("opens the how-to, under the Sound & help heading, with the controls and every item, and closes it again", () => {
    buildMenu();
    const help = document.querySelector<HTMLButtonElement>(".game-help")!;
    const group = headings().find((node) => node.querySelector(".menu-group-name")!.textContent === "Sound & help")!;
    expect(group.open).toBe(false);
    help.click();
    expect(group.open).toBe(true);
    const howTo = group.querySelector<HTMLElement>(".game-howto")!;
    for (const item of ["Boost", "Shield", "Oil slick", "Rocket", "Star", "Mine"]) expect(howTo.textContent).toContain(item);
    help.click();
    expect(group.open).toBe(false);
  });
});

describe("the sound settings", () => {
  function fakeAudio(): KartAudio & { volume: number } {
    let muted = false;
    return {
      ...createSilentAudio(),
      get muted() {
        return muted;
      },
      setMuted: (value: boolean) => {
        muted = value;
      },
      volume: 0.7,
      get musicVolume() {
        return this.volume;
      },
      setMusicVolume(value: number) {
        this.volume = value;
      },
    };
  }

  it("is a switch that mutes and unmutes", () => {
    const audio = fakeAudio();
    buildMenu({}, audio);
    const toggle = document.querySelector<HTMLButtonElement>("[role='switch']")!;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    toggle.click();
    expect(audio.muted).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.textContent).toBe("Sound off");
    toggle.click();
    expect(audio.muted).toBe(false);
    expect(toggle.textContent).toBe("Sound on");
  });

  it("shows whether the sound is on on the Sound & help heading", () => {
    buildMenu({}, fakeAudio());
    const group = [...document.querySelectorAll<HTMLDetailsElement>("details.menu-group")].find((node) => node.querySelector(".menu-group-name")!.textContent === "Sound & help")!;
    const note = () => group.querySelector(".menu-group-note")!.textContent;
    expect(note()).toBe("Sound on");
    document.querySelector<HTMLButtonElement>("[role='switch']")!.click();
    expect(note()).toBe("Sound off");
    document.querySelector<HTMLButtonElement>("[role='switch']")!.click();
    expect(note()).toBe("Sound on");
  });

  it("sets the music volume when the audio supports it", () => {
    const audio = fakeAudio();
    buildMenu({}, audio);
    const slider = document.querySelector<HTMLInputElement>("input[aria-label='Music volume']")!;
    slider.value = "0.3";
    slider.dispatchEvent(new Event("input"));
    expect(audio.volume).toBeCloseTo(0.3);
  });

  it("leaves out the slider when the audio has no volume control", () => {
    buildMenu();
    expect(document.querySelector("input[aria-label='Music volume']")).toBeNull();
  });
});

describe("the Karts menu headings", () => {
  it("first shows three closed headings: Race, Racers and Sound & help", () => {
    buildMenu();
    expect(headings().map((node) => node.querySelector(".menu-group-name")!.textContent)).toEqual(["Race", "Racers", "Sound & help"]);
    for (const node of headings()) expect(node.open).toBe(false);
  });

  it("keeps the mode, cups and tracks under Race, the driver and computer racers under Racers, and sound under Sound & help", () => {
    buildMenu();
    const race = heading("Race");
    for (const name of ["Mode", "Cup", "Track"]) expect(race.querySelector(`[role="radiogroup"][aria-label="${name}"]`), name).toBeTruthy();
    const racers = heading("Racers");
    for (const name of ["Driver", "Difficulty"]) expect(racers.querySelector(`[role="radiogroup"][aria-label="${name}"]`), name).toBeTruthy();
    expect(heading("Sound & help").querySelector(".kart-sound")).toBeTruthy();
    expect(heading("Sound & help").querySelector(".game-howto")).toBeTruthy();
  });

  it("keeps Play outside the headings so it is always visible", () => {
    buildMenu();
    const play = document.querySelector(".game-start")!;
    expect(play.closest("details")).toBeNull();
  });

  it("shows the chosen mode and cup, or track, on the Race heading, and keeps it up to date", () => {
    buildMenu({ mode: "grandprix", cupId: CUPS[0].id });
    const note = () => heading("Race").querySelector(".menu-group-note")!.textContent;
    expect(note()).toBe(`Grand Prix · ${CUPS[0].name}`);
    radios("Mode")[1].click();
    expect(note()).toBe(`Single Race · ${trackById(defaultChoices().trackId).name}`);
  });

  it("shows who you drive and the difficulty on the Racers heading, and keeps it up to date", () => {
    buildMenu({ driver: "seal", difficulty: "hard" });
    const note = () => heading("Racers").querySelector(".menu-group-note")!.textContent;
    expect(note()).toBe("Seal · Hard");
    radios("Driver")[0].click();
    expect(note()).toBe(`${radios("Driver")[0].getAttribute("aria-label")} · Hard`);
  });

  it("keeps the two modes as plain cards and animates the track maps instead", () => {
    buildMenu();
    for (const card of radios("Mode")) expect(card.querySelector("svg")).toBeNull();
    const maps = radios("Track");
    expect(maps).toHaveLength(TRACKS.length);
    for (const card of maps) expect(card.querySelector(".kart-map svg circle.kart-map-kart")).toBeTruthy();
  });
});
