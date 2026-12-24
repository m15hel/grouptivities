import { describe, expect, it } from "vitest";
import { parseMusicLink, type MusicLink } from "./musicLinks";
import {
  type QueueState,
  EMPTY_QUEUE,
  addToQueue,
  advance,
  clearQueue,
  playNext,
  playNow,
  removeFromQueue,
  reorderQueue,
  trackStatus,
  type QueuedTrack,
} from "./musicQueue";

const link = parseMusicLink("https://youtu.be/dQw4w9WgXcQ") as MusicLink;
const track = (id: string): QueuedTrack => ({ id, link, addedBy: "Michelle" });
const ids = (tracks: QueuedTrack[]) => tracks.map((t) => t.id);

describe("playing and queueing", () => {
  it("plays a track right away and leaves the queue alone", () => {
    const state = playNow({ current: track("a"), queue: [track("b")] }, track("c"));
    expect(state.current?.id).toBe("c");
    expect(ids(state.queue)).toEqual(["b"]);
  });

  it("doesn't queue a track twice when it's played right now", () => {
    const state = playNow({ current: track("a"), queue: [track("b"), track("c")] }, track("c"));
    expect(ids(state.queue)).toEqual(["b"]);
  });

  it("starts playing at once when something is queued with nothing playing", () => {
    expect(playNext(EMPTY_QUEUE, track("a")).current?.id).toBe("a");
    expect(addToQueue(EMPTY_QUEUE, track("a")).current?.id).toBe("a");
  });

  it("puts 'play next' at the front, and 'add to queue' at the end", () => {
    let state = playNow(EMPTY_QUEUE, track("a"));
    state = addToQueue(state, track("b"));
    state = addToQueue(state, track("c"));
    state = playNext(state, track("d"));
    expect(ids(state.queue)).toEqual(["d", "b", "c"]);
  });

  it("moves a track already in the queue to the front when it's played next", () => {
    const state = playNext({ current: track("a"), queue: [track("b"), track("c")] }, track("c"));
    expect(ids(state.queue)).toEqual(["c", "b"]);
  });

  it("doesn't queue what's already playing or already queued", () => {
    const state = { current: track("a"), queue: [track("b")] };
    expect(addToQueue(state, track("a"))).toBe(state);
    expect(addToQueue(state, track("b"))).toBe(state);
    expect(playNext(state, track("a"))).toBe(state);
  });
});

describe("moving through the queue", () => {
  it("advances to the next track, and stops at the end", () => {
    let state: QueueState = { current: track("a"), queue: [track("b")] };
    state = advance(state);
    expect(state.current?.id).toBe("b");
    expect(state.queue).toEqual([]);
    state = advance(state);
    expect(state.current).toBeNull();
  });

  it("removes, reorders, and clears what's up next", () => {
    const state = { current: track("a"), queue: [track("b"), track("c"), track("d")] };
    expect(ids(removeFromQueue(state, "c").queue)).toEqual(["b", "d"]);
    expect(ids(reorderQueue(state, ["d", "b", "c"]).queue)).toEqual(["d", "b", "c"]);
    // A track missing from the new order isn't lost.
    expect(ids(reorderQueue(state, ["d"]).queue)).toEqual(["d", "b", "c"]);
    expect(clearQueue(state).queue).toEqual([]);
    expect(clearQueue(state).current?.id).toBe("a");
  });

  it("says whether a card is playing, queued, or neither", () => {
    const state = { current: track("a"), queue: [track("b")] };
    expect(trackStatus(state, "a")).toBe("playing");
    expect(trackStatus(state, "b")).toBe("queued");
    expect(trackStatus(state, "z")).toBeNull();
  });
});
