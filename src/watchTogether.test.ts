// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWatchView, currentPosition, videoIdFromLink, type VideoPlayer, type WatchApi, type WatchState } from "./watchTogether";

const now = new Date("2026-11-09T18:00:00");
const me = { uid: "u1" } as never;

function aState(over: Partial<WatchState> = {}): WatchState {
  return { videoId: "dQw4w9WgXcQ", playing: true, position: 100, updatedAt: new Date(now.getTime() - 10_000), updatedBy: "u2", updatedByName: "Ashna", ...over };
}

function fakeApi(initial: WatchState | null = null) {
  let onChange: (state: WatchState | null) => void = () => undefined;
  const api: WatchApi & { push(state: WatchState | null): void } = {
    watch: vi.fn((listener) => {
      onChange = listener;
      listener(initial);
      return () => undefined;
    }),
    setVideo: vi.fn(async () => undefined),
    update: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    push: (state) => onChange(state),
  };
  return api;
}

function fakePlayer() {
  let onUserChange: (change: { playing: boolean; position: number }) => void = () => undefined;
  const player: VideoPlayer & { userDid(playing: boolean, position: number): void } = {
    element: document.createElement("div"),
    load: vi.fn(),
    apply: vi.fn(),
    onUserChange: (listener) => {
      onUserChange = listener;
    },
    destroy: vi.fn(),
    userDid: (playing, position) => onUserChange({ playing, position }),
  };
  return player;
}

const buttonLabeled = (root: HTMLElement, text: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;

function paste(root: HTMLElement, link: string): void {
  if (!root.isConnected) document.body.append(root);
  const input = root.querySelector<HTMLInputElement>("input")!;
  input.value = link;
  buttonLabeled(root, "Watch")!.click();
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("reading a pasted YouTube link", () => {
  it("finds the video in a normal link and a short link", () => {
    expect(videoIdFromLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({ id: "dQw4w9WgXcQ" });
    expect(videoIdFromLink("https://youtu.be/dQw4w9WgXcQ")).toEqual({ id: "dQw4w9WgXcQ" });
  });

  it("explains what to paste when it isn't a single YouTube video", () => {
    for (const bad of ["", "   ", "hello", "https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/playlist?list=PLabcdefghijkl", "https://open.spotify.com/track/abc"]) {
      expect(videoIdFromLink(bad), bad).toHaveProperty("error");
    }
  });
});

describe("where the shared video should be", () => {
  it("is where it was left when it is paused", () => {
    expect(currentPosition(aState({ playing: false, position: 42 }), now)).toBe(42);
  });

  it("keeps moving forward while it is playing", () => {
    expect(currentPosition(aState({ playing: true, position: 100, updatedAt: new Date(now.getTime() - 10_000) }), now)).toBeCloseTo(110);
  });

  it("never goes backward if the clocks are slightly off", () => {
    expect(currentPosition(aState({ playing: true, position: 100, updatedAt: new Date(now.getTime() + 3000) }), now)).toBe(100);
  });
});

describe("the Watch together tab", () => {
  it("tells people who haven't added their calendar that watching is for the group", () => {
    const view = createWatchView(fakeApi(), fakePlayer, () => now);
    view.update(me, false, "Michelle");
    expect(view.element.textContent).toContain("Add your calendar to watch with this group");
    expect(view.element.querySelector<HTMLFormElement>(".watch-form")!.hidden).toBe(true);
  });

  it("asks for a YouTube link when nothing is being watched", () => {
    const view = createWatchView(fakeApi(), fakePlayer, () => now);
    view.update(me, true, "Michelle");
    expect(view.element.textContent).toContain("Nothing playing yet");
    expect(view.element.querySelector("input")).toBeTruthy();
  });

  it("shares a pasted link with the group", () => {
    const api = fakeApi();
    const view = createWatchView(api, fakePlayer, () => now);
    view.update(me, true, "Michelle");
    paste(view.element, "https://youtu.be/dQw4w9WgXcQ");
    expect(api.setVideo).toHaveBeenCalledWith("dQw4w9WgXcQ", "Michelle");
  });

  it("says what is wrong with a bad link, and shares nothing", () => {
    const api = fakeApi();
    const view = createWatchView(api, fakePlayer, () => now);
    view.update(me, true, "Michelle");
    paste(view.element, "not a link");
    expect(api.setVideo).not.toHaveBeenCalled();
    expect(view.element.querySelector(".watch-status")!.textContent).toMatch(/YouTube/);
  });

  it("starts the shared video for someone who opens the tab, where everyone else already is", () => {
    const player = fakePlayer();
    const view = createWatchView(fakeApi(aState()), () => player, () => now);
    view.update(me, true, "Michelle");
    expect(player.load).toHaveBeenCalledTimes(1);
    const [id, start, playing] = (player.load as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe("dQw4w9WgXcQ");
    expect(start).toBeCloseTo(110);
    expect(playing).toBe(true);
    expect(view.element.contains(player.element)).toBe(true);
  });

  it("follows another person pausing or skipping, without sending it back", () => {
    const api = fakeApi(aState());
    const player = fakePlayer();
    const view = createWatchView(api, () => player, () => now);
    view.update(me, true, "Michelle");
    api.push(aState({ playing: false, position: 90, updatedAt: now }));
    expect(player.apply).toHaveBeenCalledWith(false, 90);
    expect(api.update).not.toHaveBeenCalled();
  });

  it("ignores its own changes coming back from the database", () => {
    const api = fakeApi(aState());
    const player = fakePlayer();
    const view = createWatchView(api, () => player, () => now);
    view.update(me, true, "Michelle");
    api.push(aState({ playing: false, position: 5, updatedBy: "u1", updatedAt: now }));
    expect(player.apply).not.toHaveBeenCalled();
  });

  it("shares it with the group when this person pauses or skips", () => {
    const api = fakeApi(aState());
    const player = fakePlayer();
    const view = createWatchView(api, () => player, () => now);
    view.update(me, true, "Michelle");
    player.userDid(false, 42);
    expect(api.update).toHaveBeenCalledWith(false, 42, "Michelle");
  });

  it("switches to a different video when someone shares a new one", () => {
    const api = fakeApi(aState());
    const player = fakePlayer();
    const view = createWatchView(api, () => player, () => now);
    view.update(me, true, "Michelle");
    api.push(aState({ videoId: "aaaaaaaaaaa", playing: true, position: 0, updatedAt: now }));
    expect(player.load).toHaveBeenLastCalledWith("aaaaaaaaaaa", 0, true);
  });

  it("lets anyone share a different video, or stop watching, and then shows nothing playing", () => {
    const api = fakeApi(aState());
    const player = fakePlayer();
    const view = createWatchView(api, () => player, () => now);
    view.update(me, true, "Michelle");
    paste(view.element, "https://youtu.be/bbbbbbbbbbb");
    expect(api.setVideo).toHaveBeenCalledWith("bbbbbbbbbbb", "Michelle");
    buttonLabeled(view.element, "Stop watching")!.click();
    expect(api.stop).toHaveBeenCalledTimes(1);
    api.push(null);
    expect(player.destroy).toHaveBeenCalled();
    expect(view.element.textContent).toContain("Nothing playing yet");
  });
});
