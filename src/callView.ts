// The Call tab in the Connect section: the group starts a video call from here and everyone in the group joins it
// from the same place. The call itself runs on a free call service (Jitsi Meet) inside the page; the group's
// current call is stored in Firestore so members can see it start and end:
//   groups/{groupId}/call/current   { room, startedBy, startedByName, startedAt, endedAt }
// The room name is long and random, and only members can read it, so only the group can find the call.

import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Firestore, type Timestamp } from "firebase/firestore";
import type { User } from "firebase/auth";

/** A call that nobody ended still stops counting as going after this long. */
const CALL_LASTS_MS = 4 * 60 * 60 * 1000;
const ROOM_PREFIX = "grouptivities-";
const ROOM_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
const ROOM_NAME = /^grouptivities-[a-z0-9]{20}$/;
const CALL_HOST = "https://meet.jit.si";

export interface GroupCall {
  room: string;
  startedBy: string;
  startedByName: string;
  startedAt: Date;
  endedAt: Date | null;
}

/** Where the group's current call is kept: watching it, starting one, and ending it. */
export interface CallApi {
  /** Calls `onChange` with the current call (or null) now and whenever it changes; returns a function that stops watching. */
  watch(onChange: (call: GroupCall | null) => void): () => void;
  start(room: string, startedByName: string): Promise<void>;
  end(): Promise<void>;
}

export interface CallView {
  element: HTMLElement;
  /** Starts or stops watching the group's call as the viewer signs in, joins, or leaves. */
  update(user: User | null, isMember: boolean, name: string): void;
}

/** A new random room name: long enough that nobody outside the group can guess it. */
export function newRoomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return ROOM_PREFIX + [...bytes].map((byte) => ROOM_CHARS[byte % ROOM_CHARS.length]).join("");
}

export function isValidRoomName(room: string): boolean {
  return ROOM_NAME.test(room);
}

/** Whether the call is still going: it was not ended and it started within the last few hours. */
export function isCallActive(call: GroupCall | null, now: Date): boolean {
  return call !== null && call.endedAt === null && now.getTime() - call.startedAt.getTime() < CALL_LASTS_MS;
}

/** The address of the room, with the person's name filled in so others see who joined. */
export function callUrl(room: string, displayName: string): string {
  return `${CALL_HOST}/${room}#userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName))}`;
}

function toDate(value: Timestamp | null | undefined): Date | null {
  return value && typeof value.toDate === "function" ? value.toDate() : null;
}

/** The real Firestore copy of the group's call. */
export function createFirestoreCallApi(db: Firestore, groupId: string, currentUid: () => string | null): CallApi {
  const callDoc = doc(db, "groups", groupId, "call", "current");
  return {
    watch: (onChange) =>
      onSnapshot(
        callDoc,
        (snapshot) => {
          const data = snapshot.data();
          if (!data || typeof data.room !== "string") return onChange(null);
          onChange({
            room: data.room,
            startedBy: String(data.startedBy ?? ""),
            startedByName: String(data.startedByName ?? "Someone"),
            // Right after starting, Firestore hasn't filled in the server time yet; the call began just now.
            startedAt: toDate(data.startedAt) ?? new Date(),
            endedAt: toDate(data.endedAt),
          });
        },
        () => onChange(null),
      ),
    start: async (room, startedByName) => {
      const uid = currentUid();
      if (!uid) throw new Error("Sign in first.");
      await setDoc(callDoc, { room, startedBy: uid, startedByName, startedAt: serverTimestamp(), endedAt: null });
    },
    end: () => updateDoc(callDoc, { endedAt: serverTimestamp() }),
  };
}

function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function actionButton(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  if (className) button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

/** Builds the Call tab once per group page, so a call in progress survives the page re-rendering. */
export function createCallView(api: CallApi, now: () => Date = () => new Date()): CallView {
  const element = document.createElement("section");
  element.className = "panel call";

  let currentUser: User | null = null;
  let isMember = false;
  let myName = "Someone";
  let call: GroupCall | null = null;
  let stopWatching: (() => void) | null = null;
  /** Whether this person has the call open in their page. */
  let joined = false;
  /** Set when this person pressed Start, so they go straight into the call once it shows up. */
  let joinWhenReady = false;
  let message = "";
  let drawn = "";

  const activeCall = (): GroupCall | null => (call && isValidRoomName(call.room) && isCallActive(call, now()) ? call : null);

  function fail(action: string, error: unknown): void {
    message = `Couldn't ${action}. ${error instanceof Error ? error.message : "Try again."}`;
    draw(true);
  }

  function startCall(): void {
    joinWhenReady = true;
    message = "";
    api.start(newRoomName(), myName).catch((error) => {
      joinWhenReady = false;
      fail("start the call", error);
    });
  }

  function endCall(): void {
    message = "";
    api.end().catch((error) => fail("end the call", error));
  }

  /** Redraws the tab, but only when something it shows has changed, so an open call isn't reloaded by unrelated updates. */
  function draw(force = false): void {
    const active = activeCall();
    if (active && joinWhenReady) {
      joined = true;
      joinWhenReady = false;
    }
    if (!active && !joinWhenReady) joined = false;
    const key = [isMember, active?.room ?? "", active?.startedByName ?? "", joined, message, myName, currentUser?.uid ?? ""].join("|");
    if (!force && key === drawn) return;
    drawn = key;

    if (!isMember) {
      element.replaceChildren(textElement("p", "call-note", "Add your calendar to join this group's calls."));
      return;
    }
    const status = textElement("p", "status error call-status", message);
    status.setAttribute("role", "status");
    status.hidden = message === "";
    if (!active) {
      element.replaceChildren(
        textElement("h3", "call-title", "No call right now"),
        textElement("p", "call-note", "Start one, and everyone in the group can join it from here."),
        actionButton("Start a call", "", startCall),
        status,
      );
      return;
    }
    const startedByMe = currentUser !== null && active.startedBy === currentUser.uid;
    const header = textElement("h3", "call-title", startedByMe ? "You started a call" : `${active.startedByName} started a call`);
    const newTab = textElement("a", "call-new-tab link", "Open in a new tab");
    newTab.href = callUrl(active.room, myName);
    newTab.target = "_blank";
    newTab.rel = "noopener noreferrer";
    const controls = document.createElement("div");
    controls.className = "row call-controls";
    controls.append(
      joined ? actionButton("Leave the call", "secondary", () => { joined = false; draw(); }) : actionButton("Join the call", "", () => { joined = true; draw(); }),
      actionButton("End the call for everyone", "secondary", endCall),
      newTab,
    );
    element.replaceChildren(header, controls, status);
    if (joined) {
      const frame = document.createElement("iframe");
      frame.className = "call-frame";
      frame.title = "Group call";
      frame.src = callUrl(active.room, myName);
      frame.setAttribute("allow", "camera; microphone; fullscreen; display-capture; autoplay");
      element.append(frame);
    }
  }

  function update(user: User | null, member: boolean, name: string): void {
    currentUser = user;
    isMember = member;
    myName = name;
    if (isMember && !stopWatching) {
      stopWatching = api.watch((next) => {
        call = next;
        draw();
      });
    } else if (!isMember && stopWatching) {
      stopWatching();
      stopWatching = null;
      call = null;
    }
    draw();
  }

  draw();
  return { element, update };
}
