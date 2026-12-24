// The group's memories: photos and captions the group keeps, optionally tied to an event. In Firestore:
//   groups/{groupId}/memories/{memoryId}
//     { photo, caption, eventId, eventTitle, eventStart, createdBy, createdByName, createdAt, hearts }
// `photo` is a small JPEG data URL (or empty). The event's title and start are copied in, so the memory still
// makes sense if the event is later deleted. `hearts` maps each person who loves it to their name.

import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { MAX_PHOTO_CHARS } from "./memoryPhoto";

export const MAX_CAPTION_LENGTH = 140;
/** How many memories are loaded at once, newest first. */
const MEMORIES_SHOWN = 60;

export interface Memory {
  id: string;
  /** A small JPEG as a data URL, or "" for a memory that's only words. */
  photo: string;
  caption: string;
  eventId: string;
  eventTitle: string;
  eventStart: Date | null;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
  hearts: Record<string, string>;
}

export interface MemoryDraft {
  photo: string;
  caption: string;
  event: { id: string; title: string; start: Date } | null;
}

/** Checks a new memory, or says what to fix. It needs a photo or a caption (or both). */
export function validateMemoryDraft(draft: MemoryDraft): MemoryDraft | { error: string } {
  const caption = draft.caption.trim();
  if (!draft.photo && !caption) return { error: "Add a photo or write a caption." };
  if (caption.length > MAX_CAPTION_LENGTH) return { error: `Keep the caption under ${MAX_CAPTION_LENGTH} characters.` };
  if (draft.photo.length > MAX_PHOTO_CHARS) return { error: "That photo is too big. Try a different one." };
  if (draft.photo && !draft.photo.startsWith("data:image/jpeg;base64,")) return { error: "That photo can't be used. Try a different one." };
  return { photo: draft.photo, caption, event: draft.event };
}

/** Newest first. */
export function sortMemories(memories: Memory[]): Memory[] {
  return [...memories].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
}

/** "No hearts yet", "1 heart", "3 hearts" */
export function heartsLabel(count: number): string {
  return count === 0 ? "No hearts yet" : count === 1 ? "1 heart" : `${count} hearts`;
}

/** e.g. "Pizza night · Oct 9" for the event a memory is about. */
export function eventTagLabel(title: string, start: Date | null): string {
  return start ? `${title} · ${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : title;
}

export async function createMemory(db: Firestore, groupId: string, creator: { uid: string; name: string }, draft: MemoryDraft): Promise<void> {
  await addDoc(collection(db, "groups", groupId, "memories"), {
    photo: draft.photo,
    caption: draft.caption,
    eventId: draft.event?.id ?? "",
    eventTitle: draft.event?.title ?? "",
    eventStart: draft.event ? draft.event.start.toISOString() : "",
    createdBy: creator.uid,
    createdByName: creator.name,
    createdAt: serverTimestamp(),
    hearts: {},
  });
}

/** Adds your heart (with your name) or, with null, takes it back. You only ever touch your own. */
export async function setMemoryHeart(db: Firestore, groupId: string, memoryId: string, uid: string, name: string | null): Promise<void> {
  await updateDoc(doc(db, "groups", groupId, "memories", memoryId), { [`hearts.${uid}`]: name ?? deleteField() });
}

export async function deleteMemory(db: Firestore, groupId: string, memoryId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId, "memories", memoryId));
}

/** Calls `onChange` with the group's newest memories now and whenever they change. */
export function watchMemories(db: Firestore, groupId: string, onChange: (memories: Memory[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, "groups", groupId, "memories"), orderBy("createdAt", "desc"), limit(MEMORIES_SHOWN)),
    (snapshot) => {
      onChange(
        snapshot.docs.map((memoryDoc) => {
          const data = memoryDoc.data({ serverTimestamps: "estimate" });
          const start = data.eventStart ? new Date(String(data.eventStart)) : null;
          return {
            id: memoryDoc.id,
            photo: String(data.photo ?? ""),
            caption: String(data.caption ?? ""),
            eventId: String(data.eventId ?? ""),
            eventTitle: String(data.eventTitle ?? ""),
            eventStart: start && !Number.isNaN(start.getTime()) ? start : null,
            createdBy: String(data.createdBy ?? ""),
            createdByName: String(data.createdByName ?? "Someone"),
            createdAt: data.createdAt?.toDate?.() ?? new Date(),
            hearts: (data.hearts as Record<string, string> | undefined) ?? {},
          };
        }),
      );
    },
    onError,
  );
}
