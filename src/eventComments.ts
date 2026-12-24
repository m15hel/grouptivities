// Comments under a group event, stored in Firestore:
//   groups/{groupId}/events/{eventId}/comments/{commentId}   { uid, name, text, createdAt, editedAt?, reactions }
// `reactions` maps each person's uid to the emoji they added, so everyone only ever changes their own list.

import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";

export const MAX_COMMENT_LENGTH = 300;
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "🎉"];

export interface EventComment {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAt: Date;
  edited: boolean;
  reactions: Record<string, string[]>;
}

export interface ReactionCount {
  emoji: string;
  count: number;
  mine: boolean;
}

/** Trims a comment and returns an error if it can't be posted. */
export function validateComment(rawText: string): { text: string } | { error: string } {
  const text = rawText.trim();
  if (!text) return { error: "Type a comment first." };
  if (text.length > MAX_COMMENT_LENGTH) return { error: `Keep comments under ${MAX_COMMENT_LENGTH} characters.` };
  return { text };
}

const LONGEST_EMOJI = 16;
const EMOJI_PARTS = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|️|‍|[\u{E0020}-\u{E007F}])+$/u;

const isEmoji = (value: unknown): value is string => typeof value === "string" && value.length <= LONGEST_EMOJI && EMOJI_PARTS.test(value);

/** The saved reactions, keeping only emoji, so nobody can slip other text into a reaction button. */
export function readReactions(saved: unknown): Record<string, string[]> {
  const reactions: Record<string, string[]> = {};
  if (typeof saved !== "object" || saved === null) return reactions;
  for (const [uid, list] of Object.entries(saved)) {
    if (!Array.isArray(list)) continue;
    const emojis = [...new Set(list.filter(isEmoji))];
    if (emojis.length > 0) reactions[uid] = emojis;
  }
  return reactions;
}

/** One entry per emoji with how many people added it, in the order first seen. */
export function summarizeReactions(reactions: Record<string, string[]>, viewerUid: string): ReactionCount[] {
  const counts = new Map<string, ReactionCount>();
  for (const [uid, emojis] of Object.entries(reactions)) {
    for (const emoji of emojis) {
      const entry = counts.get(emoji) ?? { emoji, count: 0, mine: false };
      entry.count += 1;
      entry.mine ||= uid === viewerUid;
      counts.set(emoji, entry);
    }
  }
  return [...counts.values()];
}

const commentsPath = (db: Firestore, groupId: string, eventId: string) => collection(db, "groups", groupId, "events", eventId, "comments");
const commentDoc = (db: Firestore, groupId: string, eventId: string, commentId: string) => doc(commentsPath(db, groupId, eventId), commentId);

export async function addComment(db: Firestore, groupId: string, eventId: string, author: { uid: string; name: string }, text: string): Promise<void> {
  await addDoc(commentsPath(db, groupId, eventId), { uid: author.uid, name: author.name, text, createdAt: serverTimestamp(), reactions: {} });
}

export async function editComment(db: Firestore, groupId: string, eventId: string, commentId: string, text: string): Promise<void> {
  await updateDoc(commentDoc(db, groupId, eventId, commentId), { text, editedAt: serverTimestamp() });
}

export async function deleteComment(db: Firestore, groupId: string, eventId: string, commentId: string): Promise<void> {
  await deleteDoc(commentDoc(db, groupId, eventId, commentId));
}

/** Adds or takes back one of the person's own emoji on a comment. */
export async function setReaction(db: Firestore, groupId: string, eventId: string, commentId: string, uid: string, emoji: string, isOn: boolean): Promise<void> {
  await updateDoc(commentDoc(db, groupId, eventId, commentId), { [`reactions.${uid}`]: isOn ? arrayUnion(emoji) : arrayRemove(emoji) });
}

/** Calls `onChange` with the event's comments, oldest first, whenever any change. */
export function watchComments(
  db: Firestore,
  groupId: string,
  eventId: string,
  onChange: (comments: EventComment[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(commentsPath(db, groupId, eventId), orderBy("createdAt")),
    (snapshot) => {
      onChange(
        snapshot.docs.map((saved) => {
          // A just-posted comment has no server time yet; estimate it so it shows right away.
          const data = saved.data({ serverTimestamps: "estimate" });
          return {
            id: saved.id,
            uid: data.uid,
            name: data.name,
            text: data.text,
            createdAt: data.createdAt.toDate(),
            edited: Boolean(data.editedAt),
            reactions: readReactions(data.reactions),
          };
        }),
      );
    },
    onError,
  );
}
