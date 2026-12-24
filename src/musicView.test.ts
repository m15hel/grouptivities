// @vitest-environment jsdom
import { addDoc, type Firestore } from "firebase/firestore";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SONG = "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT";
const ALBUM = "https://music.apple.com/us/album/1989/1708308989";

/** What the pretend database sends back each time the view starts watching. */
let docs: { id: string; data: Record<string, unknown> }[] = [];

vi.mock("firebase/firestore", () => ({
  addDoc: vi.fn(),
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  serverTimestamp: vi.fn(),
  onSnapshot: (_query: unknown, onChange: (snapshot: unknown) => void) => {
    onChange({
      docs: docs.map(({ id, data }) => ({ id, data: () => ({ ...data, addedAt: { toDate: () => new Date("2026-10-13") } }) })),
    });
    return () => undefined;
  },
}));

vi.mock("./musicSearch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./musicSearch")>()),
  searchSongs: vi.fn(async (term: string) =>
    term === "nothing found"
      ? []
      : [
          {
            title: "Style",
            artist: "Taylor Swift",
            artwork: "https://image.example/style.jpg",
            link: { platform: "apple", kind: "song", url: "https://music.apple.com/us/album/style/1708308989?i=1708309021", embedUrl: "https://embed.music.apple.com/us/album/style/1708308989?i=1708309021" },
          },
        ],
  ),
}));

vi.mock("./musicDetails", () => ({
  platformLabel: (platform: string) => (platform === "spotify" ? "Spotify" : "Apple Music"),
  getMusicDetails: async (link: { platform: string }) => ({
    title: link.platform === "spotify" ? "Never Gonna Give You Up" : "1989",
    subtitle: "Someone",
    artwork: "https://image.example/cover.jpg",
  }),
}));

const { createMusicView } = await import("./musicView");
const { createMusicDock } = await import("./musicDock");

const me = { uid: "me", displayName: "Michelle" } as User;
const people = [
  { id: "me", name: "Michelle", color: "#ec4899" },
  { id: "pat", name: "Pat", color: "#0284c7" },
];

describe("the Music section", () => {
  beforeEach(() => {
    // The test browser has no scrolling for elements; the real one does.
    HTMLElement.prototype.scrollTo = () => undefined;
    docs = [
      { id: "a", data: { uid: "me", name: "Michelle", url: SONG } },
      { id: "b", data: { uid: "pat", name: "Pat", url: ALBUM } },
    ];
  });

  function openView() {
    const dock = createMusicDock();
    const view = createMusicView({} as Firestore, "group1", dock);
    view.update(me, true, people);
    return { element: view.element, dock };
  }

  it("shows each shared link as a card with its cover picture, title, and who added it", async () => {
    const { element } = openView();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const cards = element.querySelectorAll(".music-card");
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector("img")?.getAttribute("src")).toBe("https://image.example/cover.jpg");
    expect(cards[0].querySelector(".music-title")?.textContent).toBe("Never Gonna Give You Up");
    expect(cards[1].querySelector(".music-who")?.textContent).toBe("Added by Pat");
  });

  it("plays a card in the music bar when it's picked, and marks it as playing", () => {
    const { element, dock } = openView();
    expect(dock.element.hidden).toBe(true);
    element.querySelectorAll<HTMLButtonElement>(".music-card-main")[1].click();
    expect(dock.state().current?.id).toBe("b");
    expect(dock.element.hidden).toBe(false);
    expect(dock.element.querySelector<HTMLIFrameElement>(".music-player")!.src).toBe("https://embed.music.apple.com/us/album/1989/1708308989");
    expect(element.querySelectorAll(".music-card-main")[1].getAttribute("aria-pressed")).toBe("true");
    expect(element.querySelectorAll(".music-card-main")[0].getAttribute("aria-pressed")).toBe("false");
  });

  /** Opens a card's three-dots menu and chooses an item from it by its label. */
  function choose(element: HTMLElement, card: number, label: string): void {
    element.querySelectorAll<HTMLButtonElement>(".music-card-menu-button")[card].click();
    const item = [...element.querySelectorAll<HTMLButtonElement>(".music-menu-item")].find((button) => button.textContent === label);
    item!.click();
  }

  it("puts a card at the front of the queue with 'Play next', and at the end with 'Add to queue'", () => {
    const { element, dock } = openView();
    element.querySelectorAll<HTMLButtonElement>(".music-card-main")[1].click();
    choose(element, 0, "Add to queue");
    expect(dock.state().queue.map((track) => track.id)).toEqual(["a"]);
    expect(element.querySelectorAll(".music-card")[0].classList.contains("is-queued")).toBe(true);
    // Queueing what's already playing or queued doesn't add it again.
    choose(element, 0, "Play next");
    choose(element, 1, "Add to queue");
    expect(dock.state().queue.map((track) => track.id)).toEqual(["a"]);
  });

  it("opens a menu from the three dots, and closes it when something else is clicked or Escape is pressed", () => {
    const { element } = openView();
    document.body.append(element);
    const menu = element.querySelector<HTMLElement>(".music-menu")!;
    const dots = element.querySelectorAll<HTMLButtonElement>(".music-card-menu-button")[0];
    expect(menu.hidden).toBe(true);
    dots.click();
    expect(menu.hidden).toBe(false);
    expect(dots.getAttribute("aria-expanded")).toBe("true");
    document.body.click();
    expect(menu.hidden).toBe(true);
    dots.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(menu.hidden).toBe(true);
    element.remove();
  });

  it("keeps playing in the bar, and the card stays marked, after the section is re-rendered", () => {
    const { element, dock } = openView();
    element.querySelectorAll<HTMLButtonElement>(".music-card-main")[0].click();
    expect(dock.state().current?.id).toBe("a");
    // Opening another section removes this one from the page, but the bar belongs to the page, not the section.
    element.remove();
    expect(dock.element.hidden).toBe(false);
    expect(dock.state().current?.id).toBe("a");
  });

  it("only offers Remove on cards you added", () => {
    const { element } = openView();
    const labels = (card: number) => {
      element.querySelectorAll<HTMLButtonElement>(".music-card-menu-button")[card].click();
      return [...element.querySelectorAll(".music-menu-item")].map((button) => button.textContent);
    };
    expect(labels(0)).toEqual(["Play next", "Add to queue", "Remove from playlist"]);
    expect(labels(1)).toEqual(["Play next", "Add to queue"]);
  });

  /** Types into the box and presses Enter, which is how a search runs right away. */
  async function submitText(element: HTMLElement, text: string): Promise<void> {
    const input = element.querySelector<HTMLInputElement>(".music-form input")!;
    input.value = text;
    input.dispatchEvent(new Event("input"));
    element.querySelector<HTMLFormElement>(".music-form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("searches for a song by name and lists what it finds, with the box's button saying Search", async () => {
    const { element } = openView();
    const input = element.querySelector<HTMLInputElement>(".music-form input")!;
    input.value = "style";
    input.dispatchEvent(new Event("input"));
    expect(element.querySelector(".music-form button")!.textContent).toBe("Search");
    await submitText(element, "style");
    const result = element.querySelector(".music-result")!;
    expect(result.textContent).toContain("Style");
    expect(result.textContent).toContain("Taylor Swift");
    expect(element.querySelector<HTMLElement>(".music-results")!.hidden).toBe(false);
  });

  it("adds the chosen result to the playlist and puts the search away", async () => {
    const { element } = openView();
    await submitText(element, "style");
    element.querySelector<HTMLButtonElement>(".music-result")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(addDoc)).toHaveBeenCalledWith(undefined, expect.objectContaining({ url: "https://music.apple.com/us/album/style/1708308989?i=1708309021", uid: "me" }));
    expect(element.querySelector<HTMLElement>(".music-results")!.hidden).toBe(true);
    expect(element.querySelector<HTMLInputElement>(".music-form input")!.value).toBe("");
  });

  it("says when nothing is found, and still adds a pasted link directly", async () => {
    const { element } = openView();
    await submitText(element, "nothing found");
    expect(element.querySelector(".music-results-note")!.textContent).toContain("No songs found");
    vi.mocked(addDoc).mockClear();
    await submitText(element, "https://youtu.be/dQw4w9WgXcQ");
    expect(vi.mocked(addDoc)).toHaveBeenCalledWith(undefined, expect.objectContaining({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }));
  });

  it("doesn't offer to add a song that's already in the playlist", async () => {
    docs = [{ id: "a", data: { uid: "me", name: "Michelle", url: "https://music.apple.com/us/album/style/1708308989?i=1708309021" } }];
    const { element } = openView();
    await submitText(element, "style");
    expect(element.querySelector<HTMLButtonElement>(".music-result")!.disabled).toBe(true);
    expect(element.querySelector(".music-result-action")!.textContent).toBe("In the playlist");
  });

  it("keeps playlist hidden and explains why when you haven't added your calendar", () => {
    const view = createMusicView({} as Firestore, "group1", createMusicDock());
    view.update(me, false, people);
    expect(view.element.querySelector<HTMLElement>(".music-shelf")!.hidden).toBe(true);
    expect(view.element.querySelector(".music-status")?.textContent).toContain("Add your calendar");
  });
});
