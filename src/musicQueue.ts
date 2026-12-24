// What's playing and what's up next, as plain data with small functions that return the
// new state. The music bar uses these, so the rules are easy to test on their own.

import type { MusicLink } from "./musicLinks";

/** A song, album, video, or playlist that can be played or queued. */
export interface QueuedTrack {
  /** The id of its card in the group playlist. */
  id: string;
  link: MusicLink;
  /** Who added it to the group playlist, shown in the queue. */
  addedBy: string;
}

export interface QueueState {
  current: QueuedTrack | null;
  /** What plays after `current`, in order. */
  queue: QueuedTrack[];
}

export const EMPTY_QUEUE: QueueState = { current: null, queue: [] };

const without = (queue: QueuedTrack[], id: string) => queue.filter((track) => track.id !== id);

/** Plays this track right now. What was already queued stays queued. */
export function playNow(state: QueueState, track: QueuedTrack): QueueState {
  return { current: track, queue: without(state.queue, track.id) };
}

/** Puts this track at the front of the queue, so it plays right after the current one. */
export function playNext(state: QueueState, track: QueuedTrack): QueueState {
  if (state.current === null) return { current: track, queue: state.queue };
  if (state.current.id === track.id) return state;
  return { ...state, queue: [track, ...without(state.queue, track.id)] };
}

/** Puts this track at the end of the queue (unless it's already playing or queued). */
export function addToQueue(state: QueueState, track: QueuedTrack): QueueState {
  if (state.current === null) return { current: track, queue: state.queue };
  if (state.current.id === track.id || state.queue.some((queued) => queued.id === track.id)) return state;
  return { ...state, queue: [...state.queue, track] };
}

/** Moves on to the next track in the queue, or stops if there isn't one. */
export function advance(state: QueueState): QueueState {
  const [next, ...rest] = state.queue;
  return { current: next ?? null, queue: rest };
}

export function removeFromQueue(state: QueueState, id: string): QueueState {
  return { ...state, queue: without(state.queue, id) };
}

/** Puts the queue in the order given by `ids`; anything not listed keeps its place at the end. */
export function reorderQueue(state: QueueState, ids: string[]): QueueState {
  const byId = new Map(state.queue.map((track) => [track.id, track]));
  const listed = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const unlisted = state.queue.filter((track) => !ids.includes(track.id));
  return { ...state, queue: [...listed, ...unlisted] };
}

export function clearQueue(state: QueueState): QueueState {
  return { ...state, queue: [] };
}

/** Whether this track is the one playing, waiting in the queue, or neither. */
export function trackStatus(state: QueueState, id: string): "playing" | "queued" | null {
  if (state.current?.id === id) return "playing";
  return state.queue.some((track) => track.id === id) ? "queued" : null;
}
