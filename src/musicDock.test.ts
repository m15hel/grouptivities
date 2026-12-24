// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMusicDock, nearestCorner } from "./musicDock";
import { parseMusicLink, type MusicLink } from "./musicLinks";
import type { QueuedTrack } from "./musicQueue";

const track = (id: string, url: string): QueuedTrack => ({ id, link: parseMusicLink(url) as MusicLink, addedBy: "Michelle" });
const A = track("a", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
const B = track("b", "https://music.apple.com/us/album/1989/1708308989");
const C = track("c", "https://youtu.be/9bZkp7q19f0");

describe("the music bar", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
  });

  function openDock() {
    const dock = createMusicDock();
    document.body.append(dock.element);
    return dock;
  }
  const frame = (dock: ReturnType<typeof createMusicDock>) => dock.element.querySelector<HTMLIFrameElement>(".music-player")!;
  const queueIds = (dock: ReturnType<typeof createMusicDock>) => [...dock.element.querySelectorAll<HTMLElement>(".music-queue-item")].map((item) => item.dataset.id);

  it("is hidden until something plays, then shows what's playing", () => {
    const dock = openDock();
    expect(dock.element.hidden).toBe(true);
    dock.playNow(A);
    expect(dock.element.hidden).toBe(false);
    expect(frame(dock).getAttribute("src")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(dock.element.classList.contains("is-youtube")).toBe(true);
  });

  it("lists what's up next in the queue, with a count, and Next moves on to it", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.addToQueue(B);
    dock.addToQueue(C);
    expect(queueIds(dock)).toEqual(["b", "c"]);
    expect(dock.element.querySelector(".music-queue-count")!.textContent).toBe("2");
    dock.element.querySelector<HTMLButtonElement>(".music-next")!.click();
    expect(dock.state().current?.id).toBe("b");
    expect(frame(dock).getAttribute("src")).toContain("embed.music.apple.com");
    expect(queueIds(dock)).toEqual(["c"]);
  });

  it("can't skip when nothing is queued, and stopping puts the bar away", () => {
    const dock = openDock();
    dock.playNow(A);
    expect(dock.element.querySelector<HTMLButtonElement>(".music-next")!.disabled).toBe(true);
    dock.element.querySelector<HTMLButtonElement>(".music-now-close")!.click();
    expect(dock.element.hidden).toBe(true);
    expect(frame(dock).hasAttribute("src")).toBe(false);
  });

  it("removes a song from the queue and clears the queue", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.addToQueue(B);
    dock.addToQueue(C);
    dock.element.querySelector<HTMLButtonElement>(".music-queue-remove")!.click();
    expect(queueIds(dock)).toEqual(["c"]);
    dock.element.querySelector<HTMLButtonElement>(".music-queue-clear")!.click();
    expect(queueIds(dock)).toEqual([]);
    expect(dock.state().current?.id).toBe("a");
  });

  it("opens and closes the queue panel", () => {
    const dock = openDock();
    dock.playNow(A);
    const panel = dock.element.querySelector<HTMLElement>(".music-queue")!;
    const toggle = dock.element.querySelector<HTMLButtonElement>(".music-queue-toggle")!;
    expect(panel.hidden).toBe(true);
    toggle.click();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    expect(panel.hidden).toBe(true);
  });

  it("goes on to the next song by itself when a YouTube video ends", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.addToQueue(B);
    window.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({ event: "onStateChange", info: 0 }),
        origin: "https://www.youtube-nocookie.com",
        source: frame(dock).contentWindow,
      }),
    );
    expect(dock.state().current?.id).toBe("b");
  });

  it("ignores 'ended' messages that didn't come from the player", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.addToQueue(B);
    window.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ event: "onStateChange", info: 0 }), origin: "https://evil.example", source: window }));
    expect(dock.state().current?.id).toBe("a");
  });

  it("becomes a small corner card in other sections, and the wide bar again in Music", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.setCompact(true);
    expect(dock.element.classList.contains("is-compact")).toBe(true);
    // Playing something new keeps the compact look.
    dock.playNow(B);
    expect(dock.element.classList.contains("is-compact")).toBe(true);
    dock.setCompact(false);
    expect(dock.element.classList.contains("is-compact")).toBe(false);
  });

  it("shrinks the corner card to a small pill with the minimize button, and opens it again", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.setCompact(true);
    const minimize = dock.element.querySelector<HTMLButtonElement>(".music-minimize")!;
    minimize.click();
    expect(dock.element.classList.contains("is-minimized")).toBe(true);
    expect(minimize.getAttribute("aria-label")).toBe("Open the player");
    // The music keeps playing while it's minimized.
    expect(dock.state().current?.id).toBe("a");
    minimize.click();
    expect(dock.element.classList.contains("is-minimized")).toBe(false);
  });

  it("remembers it was minimized, but only shows the pill in the corner, not the wide bar", () => {
    const first = openDock();
    first.playNow(A);
    first.setCompact(true);
    first.element.querySelector<HTMLButtonElement>(".music-minimize")!.click();
    document.body.innerHTML = "";
    const second = openDock();
    second.playNow(A);
    second.setCompact(true);
    expect(second.element.classList.contains("is-minimized")).toBe(true);
    second.setCompact(false);
    expect(second.element.classList.contains("is-minimized")).toBe(false);
  });

  it("can be dragged to any corner, and remembers which", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.setCompact(true);
    expect(dock.element.classList.contains("at-bottom-right")).toBe(true);
    const mini = dock.element.querySelector<HTMLElement>(".music-mini")!;
    const fire = (type: string, x: number, y: number) => mini.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    fire("pointerdown", window.innerWidth - 100, window.innerHeight - 40);
    fire("pointermove", 400, 300);
    fire("pointerup", 80, 40);
    expect(dock.element.classList.contains("at-top-left")).toBe(true);
    expect(localStorage.getItem("busy.musicCorner")).toBe("top-left");
  });

  it("doesn't start a drag from its buttons, or when it's the wide bar", () => {
    const dock = openDock();
    dock.playNow(A);
    dock.setCompact(true);
    const button = dock.element.querySelector<HTMLButtonElement>(".music-next")!;
    const fire = (target: HTMLElement, type: string, x: number, y: number) => target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    fire(button, "pointerdown", 900, 700);
    fire(button, "pointerup", 50, 50);
    expect(dock.element.classList.contains("at-bottom-right")).toBe(true);
    dock.setCompact(false);
    const mini = dock.element.querySelector<HTMLElement>(".music-mini")!;
    fire(mini, "pointerdown", 900, 700);
    fire(mini, "pointermove", 300, 300);
    fire(mini, "pointerup", 50, 50);
    expect(dock.element.className).not.toContain("at-top-left");
  });

  it("picks the corner nearest to where it was let go", () => {
    expect(nearestCorner(10, 10, 1000, 800)).toBe("top-left");
    expect(nearestCorner(990, 10, 1000, 800)).toBe("top-right");
    expect(nearestCorner(10, 790, 1000, 800)).toBe("bottom-left");
    expect(nearestCorner(600, 500, 1000, 800)).toBe("bottom-right");
  });

  it("shows a play/pause button for YouTube, flips it as the video plays and pauses, and hides it for Apple Music", () => {
    const dock = openDock();
    const play = dock.element.querySelector<HTMLButtonElement>(".music-play")!;
    dock.playNow(A);
    expect(play.hidden).toBe(false);
    expect(play.getAttribute("aria-label")).toBe("Pause");
    const tell = (info: number) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: JSON.stringify({ event: "onStateChange", info }),
          origin: "https://www.youtube-nocookie.com",
          source: dock.element.querySelector<HTMLIFrameElement>(".music-player")!.contentWindow,
        }),
      );
    tell(2);
    expect(play.getAttribute("aria-label")).toBe("Play");
    tell(1);
    expect(play.getAttribute("aria-label")).toBe("Pause");
    dock.playNow(B);
    expect(play.hidden).toBe(true);
  });

  it("keeps the same YouTube player running for the next YouTube song, so it can keep going when tabbed out", () => {
    const dock = openDock();
    dock.playNow(A);
    const player = frame(dock);
    const sent = vi.fn();
    Object.defineProperty(player, "contentWindow", { value: { postMessage: sent }, configurable: true });
    // The player has loaded and is listening.
    player.dispatchEvent(new Event("load"));
    sent.mockClear();
    const srcBefore = player.getAttribute("src");
    dock.addToQueue(C);
    dock.element.querySelector<HTMLButtonElement>(".music-next")!.click();
    expect(dock.state().current?.id).toBe("c");
    // The same player, told which video to play, not reloaded.
    expect(player.getAttribute("src")).toBe(srcBefore);
    const commands = sent.mock.calls.map(([message]) => JSON.parse(message as string));
    expect(commands).toContainEqual({ event: "command", func: "loadVideoById", args: ["9bZkp7q19f0"] });
  });

  it("loads a fresh player when the next song is on a different service", () => {
    const dock = openDock();
    dock.playNow(A);
    frame(dock).dispatchEvent(new Event("load"));
    dock.playNow(B);
    expect(frame(dock).getAttribute("src")).toContain("embed.music.apple.com");
  });

  describe("controls outside the page", () => {
    const handlers = new Map<string, () => void>();
    const session = { metadata: null as unknown, playbackState: "none", setActionHandler: (action: string, handler: () => void) => handlers.set(action, handler) };

    beforeEach(() => {
      handlers.clear();
      Object.defineProperty(navigator, "mediaSession", { value: session, configurable: true });
      (globalThis as { MediaMetadata?: unknown }).MediaMetadata = class {
        init: Record<string, unknown>;
        constructor(init: Record<string, unknown>) {
          this.init = init;
        }
      };
    });

    afterEach(() => {
      Reflect.deleteProperty(navigator, "mediaSession");
      Reflect.deleteProperty(globalThis, "MediaMetadata");
    });

    it("tells the browser what's playing and who added it, and clears it when the music stops", () => {
      const dock = openDock();
      dock.playNow(A);
      const metadata = session.metadata as { init: { artist: string; album: string } };
      expect(metadata.init.artist).toBe("Added by Michelle");
      expect(metadata.init.album).toBe("Grouptivities");
      expect(session.playbackState).toBe("playing");
      dock.close();
      expect(session.metadata).toBeNull();
      expect(session.playbackState).toBe("none");
    });

    it("lets the media keys skip to the next song", () => {
      const dock = openDock();
      dock.playNow(A);
      dock.addToQueue(B);
      handlers.get("nexttrack")!();
      expect(dock.state().current?.id).toBe("b");
    });

    it("lets the media keys pause and play YouTube", () => {
      const dock = openDock();
      dock.playNow(A);
      const sent = vi.fn();
      Object.defineProperty(frame(dock), "contentWindow", { value: { postMessage: sent }, configurable: true });
      handlers.get("pause")!();
      expect(JSON.parse(sent.mock.calls[0][0] as string)).toMatchObject({ func: "pauseVideo" });
      expect(session.playbackState).toBe("paused");
      handlers.get("play")!();
      expect(JSON.parse(sent.mock.calls[1][0] as string)).toMatchObject({ func: "playVideo" });
    });
  });

  it("tells listeners (like the cards) when what's playing or queued changes", () => {
    const dock = openDock();
    const seen: (string | undefined)[] = [];
    dock.onChange((state) => seen.push(state.current?.id));
    dock.playNow(A);
    dock.playNow(B);
    expect(seen).toEqual([undefined, "a", "b"]);
  });
});
