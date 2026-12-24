// The group's wishlist: things the group wants to do someday, with no date yet. Stored in Firestore:
//   groups/{groupId}/wishes/{wishId}   { title, notes, location, cost, createdBy, createdByName, createdAt, votes }
// `votes` maps each person who's in to their name, like an event's attendees, so one listener gives the count and the names.

import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";

export const MAX_WISH_TITLE_LENGTH = 80;
export const MAX_WISH_NOTES_LENGTH = 300;
export const MAX_WISH_PLACE_LENGTH = 100;
export const MAX_WISH_COST_LENGTH = 40;

export interface Wish {
  id: string;
  title: string;
  notes: string;
  /** Where, if the group has an idea. */
  location: string;
  /** A rough price, in the person's own words (like "$15 each" or "free"). */
  cost: string;
  createdBy: string;
  createdByName: string;
  votes: Record<string, string>;
  createdAt: Date;
}

export interface WishDraft {
  title: string;
  notes: string;
  location: string;
  cost: string;
}

/** Checks a new wish and trims its words, or says what to fix. */
export function validateWishDraft(draft: WishDraft): WishDraft | { error: string } {
  const title = draft.title.trim();
  const notes = draft.notes.trim();
  const location = draft.location.trim();
  const cost = draft.cost.trim();
  if (!title) return { error: "Say what you'd like to do." };
  if (title.length > MAX_WISH_TITLE_LENGTH) return { error: `Keep the name under ${MAX_WISH_TITLE_LENGTH} characters.` };
  if (notes.length > MAX_WISH_NOTES_LENGTH) return { error: `Keep the notes under ${MAX_WISH_NOTES_LENGTH} characters.` };
  if (location.length > MAX_WISH_PLACE_LENGTH) return { error: `Keep the place under ${MAX_WISH_PLACE_LENGTH} characters.` };
  if (cost.length > MAX_WISH_COST_LENGTH) return { error: `Keep the cost under ${MAX_WISH_COST_LENGTH} characters.` };
  return { title, notes, location, cost };
}

/** The most wanted wishes first; ones with the same number of votes, newest first. */
export function sortWishes(wishes: Wish[]): Wish[] {
  return [...wishes].sort(
    (a, b) => Object.keys(b.votes).length - Object.keys(a.votes).length || b.createdAt.getTime() - a.createdAt.getTime() || a.title.localeCompare(b.title),
  );
}

/** "Nobody yet", "1 person is in", "4 people are in" */
export function votesLabel(count: number): string {
  return count === 0 ? "Nobody's in yet" : count === 1 ? "1 person is in" : `${count} people are in`;
}

export async function createWish(db: Firestore, groupId: string, creator: { uid: string; name: string }, draft: WishDraft): Promise<void> {
  await addDoc(collection(db, "groups", groupId, "wishes"), {
    ...draft,
    createdBy: creator.uid,
    createdByName: creator.name,
    createdAt: serverTimestamp(),
    votes: {},
  });
}

/** Says you're in (with your name) or, with null, that you're not. You only ever touch your own entry. */
export async function setWishVote(db: Firestore, groupId: string, wishId: string, uid: string, name: string | null): Promise<void> {
  await updateDoc(doc(db, "groups", groupId, "wishes", wishId), { [`votes.${uid}`]: name ?? deleteField() });
}

export async function deleteWish(db: Firestore, groupId: string, wishId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId, "wishes", wishId));
}

/** Calls `onChange` with the group's wishes now and whenever they change. */
export function watchWishes(db: Firestore, groupId: string, onChange: (wishes: Wish[]) => void, onError: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, "groups", groupId, "wishes"), orderBy("createdAt", "desc")),
    (snapshot) => {
      onChange(
        snapshot.docs.map((wishDoc) => {
          const data = wishDoc.data({ serverTimestamps: "estimate" });
          return {
            id: wishDoc.id,
            title: String(data.title ?? ""),
            notes: String(data.notes ?? ""),
            location: String(data.location ?? ""),
            cost: String(data.cost ?? ""),
            createdBy: String(data.createdBy ?? ""),
            createdByName: String(data.createdByName ?? "Someone"),
            votes: (data.votes as Record<string, string> | undefined) ?? {},
            createdAt: data.createdAt?.toDate?.() ?? new Date(),
          };
        }),
      );
    },
    onError,
  );
}
