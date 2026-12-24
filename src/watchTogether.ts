// The Watch together tab in the Connect section: the group watches one YouTube video together. Playing, pausing and
// skipping are shared, so when one person pauses, everyone's video pauses. What the group is watching is kept in
// Firestore, so members see it live and anyone who opens the tab later starts at about the right place:
//   groups/{groupId}/watch/current   { videoId, playing, position, updatedAt, updatedBy, updatedByName }
// `position` is the second the video was at when `updatedAt` happened; while it is playing, it keeps moving from there.

import { doc, deleteDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Firestore, type Timestamp } from "firebase/firestore";
import type { User } from "firebase/auth";
import { parseMusicLink, youtubeTarget } from "./musicLinks";

export interface WatchState {
  videoId: string;
  playing: boolean;
  /** Seconds into the video at `updatedAt`. */
  position: number;
  updatedAt: Date;
  updatedBy: string;
  updatedByName: string;
}

/** Where the group's shared video is kept: watching it, sharing a new one, sharing a pause or skip, and stopping. */
export interface WatchApi {
  /** Calls `onChange` with the shared video (or null) now and whenever it changes; returns a function that stops watching. */
  watch(onChange: (state: WatchState | null) => void): () => void;
  setVideo(videoId: string, byName: string): Promise<void>;
  update(playing: boolean, position: number, byName: string): Promise<void>;
  stop(): Promise<void>;
}

/** The video itself. The real one is YouTube's player (watchPlayer.ts); tests use a stand-in. */
export interface VideoPlayer {
  element: HTMLElement;
  load(videoId: string, startSeconds: number, playing: boolean): void;
  /** Matches another person's play, pause or skip. This must not count as the person doing it themselves. */
  apply(playing: boolean, position: number): void;
  /** Called when the person plays, pauses or skips in the player themselves. */
  onUserChange(listener: (change: { playing: boolean; position: number }) => void): void;
  destroy(): void;
}

export interface WatchView {
  element: HTMLElement;
  /** Starts or stops watching the group's video as the viewer signs in, joins, or leaves. */
  update(user: User | null, isMember: boolean, name: string): void;
}

const BAD_LINK = "Paste a link to one YouTube video, like https://youtu.be/… (not a playlist).";

/** The id of the YouTube video in a pasted link, or an explanation of what to paste instead. */
export function videoIdFromLink(raw: string): { id: string } | { error: string } {
  if (!raw.trim()) return { error: BAD_LINK };
  const link = parseMusicLink(raw);
  if ("error" in link) return { error: BAD_LINK };
  const target = youtubeTarget(link);
  return target && target.kind === "video" ? { id: target.id } : { error: BAD_LINK };
}

/** Where the video should be right now: where it was left, plus the time since if it is playing. */
export function currentPosition(state: WatchState, now: Date): number {
  if (!state.playing) return state.position;
  return state.position + Math.max(0, now.getTime() - state.updatedAt.getTime()) / 1000;
}

function toDate(value: Timestamp | null | undefined): Date | null {
  return value && typeof value.toDate === "function" ? value.toDate() : null;
}

/** The real Firestore copy of the group's shared video. */
export function createFirestoreWatchApi(db: Firestore, groupId: string, currentUid: () => string | null): WatchApi {
  const watchDoc = doc(db, "groups", groupId, "watch", "current");
  const uid = (): string => {
    const id = currentUid();
    if (!id) throw new Error("Sign in first.");
    return id;
  };
  return {
    watch: (onChange) =>
      onSnapshot(
        watchDoc,
        (snapshot) => {
          const data = snapshot.data();
          if (!data || typeof data.videoId !== "string") return onChange(null);
          onChange({
            videoId: data.videoId,
            playing: data.playing === true,
            position: typeof data.position === "number" ? data.position : 0,
            // Right after a change, Firestore hasn't filled in the server time yet; it happened just now.
            updatedAt: toDate(data.updatedAt) ?? new Date(),
            updatedBy: String(data.updatedBy ?? ""),
            updatedByName: String(data.updatedByName ?? "Someone"),
          });
        },
        () => onChange(null),
      ),
    setVideo: (videoId, byName) =>
      setDoc(watchDoc, { videoId, playing: true, position: 0, updatedAt: serverTimestamp(), updatedBy: uid(), updatedByName: byName }),
    update: (playing, position, byName) =>
      updateDoc(watchDoc, { playing, position: Math.max(0, position), updatedAt: serverTimestamp(), updatedBy: uid(), updatedByName: byName }),
    stop: () => deleteDoc(watchDoc),
  };
}

/** Builds the Watch together tab once per group page, so the video keeps playing when the page redraws. */
export function createWatchView(api: WatchApi, makePlayer: () => VideoPlayer, now: () => Date = () => new Date()): WatchView {
  const element = document.createElement("section");
  element.className = "panel watch";
  element.innerHTML = `
    <p class="watch-note"></p>
    <form class="row watch-form">
      <input type="text" placeholder="Paste a YouTube link" aria-label="YouTube link" autocomplete="off" />
      <button type="submit">Watch</button>
    </form>
    <p class="status error watch-status" role="status" hidden></p>
    <div class="watch-stage"></div>
    <div class="row watch-controls" hidden>
      <span class="watch-by"></span>
      <button type="button" class="secondary">Stop watching</button>
    </div>
  `;
  const note = element.querySelector<HTMLParagraphElement>(".watch-note")!;
  const form = element.querySelector<HTMLFormElement>(".watch-form")!;
  const input = form.querySelector("input")!;
  const status = element.querySelector<HTMLParagraphElement>(".watch-status")!;
  const stage = element.querySelector<HTMLDivElement>(".watch-stage")!;
  const controls = element.querySelector<HTMLDivElement>(".watch-controls")!;
  const by = element.querySelector<HTMLSpanElement>(".watch-by")!;
  const stopButton = controls.querySelector("button")!;

  let currentUser: User | null = null;
  let isMember = false;
  let myName = "Someone";
  let state: WatchState | null = null;
  let stopWatching: (() => void) | null = null;
  let player: VideoPlayer | null = null;
  let loadedVideo = "";
  /** The shared state the player was last brought in line with, so one change is applied once. */
  let appliedState: WatchState | null = null;

  function showError(text: string): void {
    status.textContent = text;
    status.hidden = text === "";
  }

  function removePlayer(): void {
    player?.destroy();
    player?.element.remove();
    player = null;
    loadedVideo = "";
    appliedState = null;
  }

  /** Brings the page and the player in line with what the group is watching. */
  function sync(): void {
    form.hidden = !isMember;
    if (!isMember) {
      note.textContent = "Add your calendar to watch with this group.";
      controls.hidden = true;
      removePlayer();
      return;
    }
    if (!state) {
      note.textContent = "Nothing playing yet. Paste a YouTube link, and everyone in the group watches it together.";
      controls.hidden = true;
      removePlayer();
      return;
    }
    note.textContent = "Watching together. Play, pause and skip are shared with everyone.";
    controls.hidden = false;
    by.textContent = state.updatedBy === currentUser?.uid ? "You changed it last" : `${state.updatedByName} changed it last`;
    if (!player || loadedVideo !== state.videoId) {
      removePlayer();
      player = makePlayer();
      player.onUserChange(({ playing, position }) => {
        api.update(playing, position, myName).catch((error) => showError(`Couldn't share that. ${error instanceof Error ? error.message : "Try again."}`));
      });
      loadedVideo = state.videoId;
      stage.append(player.element);
      player.load(state.videoId, currentPosition(state, now()), state.playing);
      appliedState = state;
    } else if (state !== appliedState) {
      appliedState = state;
      // What this person did themselves is already on their screen.
      if (state.updatedBy !== currentUser?.uid) player.apply(state.playing, currentPosition(state, now()));
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = videoIdFromLink(input.value);
    if ("error" in result) {
      showError(result.error);
      return;
    }
    showError("");
    api
      .setVideo(result.id, myName)
      .then(() => {
        input.value = "";
      })
      .catch((error) => showError(`Couldn't share that video. ${error instanceof Error ? error.message : "Try again."}`));
  });
  stopButton.addEventListener("click", () => {
    api.stop().catch((error) => showError(`Couldn't stop it. ${error instanceof Error ? error.message : "Try again."}`));
  });

  function update(user: User | null, member: boolean, name: string): void {
    currentUser = user;
    isMember = member;
    myName = name;
    if (isMember && !stopWatching) {
      stopWatching = api.watch((next) => {
        state = next;
        sync();
      });
    } else if (!isMember && stopWatching) {
      stopWatching();
      stopWatching = null;
      state = null;
    }
    sync();
  }

  sync();
  return { element, update };
}
