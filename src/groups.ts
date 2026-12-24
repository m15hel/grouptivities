// Groups and their members' busy times, stored in Firestore:
//   groups/{groupId}                 { name, createdBy, createdAt }
//   groups/{groupId}/members/{uid}   { name, busy: [{ start, end, title }], updatedAt }
//   users/{uid}/groups/{groupId}     { name, lastUsedAt }   (each person's own list of groups)

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import type { BusyBlock } from "./busyTimes";

export const MAX_GROUP_NAME_LENGTH = 80;
const MAX_EVENT_TITLE_LENGTH = 100;

export interface MyGroup {
  id: string;
  name: string;
}

export interface GroupMember {
  uid: string;
  name: string;
  busy: BusyBlock[];
  /** The start of the calendar data saved for them: before this moment we know nothing about their time. Null if unknown. */
  knownFrom: Date | null;
}

interface StoredMember {
  name: string;
  busy: { start: string; end: string; title?: string; free?: boolean }[];
  /** Where the saved calendar data starts (an ISO time). Older saves don't have it. */
  from?: string;
  updatedAt?: { toDate?: () => Date } | null;
}

/** Midnight at the start of the day `date` falls on. */
function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

/**
 * Where a member's saved calendar data starts. Saves record it; for older ones, the day they were
 * saved is the earliest we can vouch for, since those only looked forward from that day.
 */
function knownFromOf(data: StoredMember): Date | null {
  if (data.from) {
    const from = new Date(data.from);
    if (!Number.isNaN(from.getTime())) return from;
  }
  const savedAt = data.updatedAt?.toDate?.();
  return savedAt ? startOfDay(savedAt) : null;
}

/** Trims a group name and returns an error message if it isn't usable. */
export function validateGroupName(rawName: string): { name: string } | { error: string } {
  const name = rawName.trim();
  if (!name) return { error: "Give your group a name." };
  if (name.length > MAX_GROUP_NAME_LENGTH) return { error: `Keep the name under ${MAX_GROUP_NAME_LENGTH} characters.` };
  return { name };
}

export async function createGroup(db: Firestore, name: string, creator: User): Promise<string> {
  const group = await addDoc(collection(db, "groups"), {
    name,
    createdBy: creator.uid,
    createdAt: serverTimestamp(),
  });
  return group.id;
}

/** The group's name, or null if no group has this ID. */
export async function fetchGroupName(db: Firestore, groupId: string): Promise<string | null> {
  const snapshot = await getDoc(doc(db, "groups", groupId));
  return snapshot.exists() ? (snapshot.data().name as string) : null;
}

export async function renameGroup(db: Firestore, groupId: string, name: string): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), { name });
}

/** Calls `onChange` with the group's name now and again whenever anyone renames it. */
export function watchGroupName(db: Firestore, groupId: string, onChange: (name: string) => void): Unsubscribe {
  return onSnapshot(
    doc(db, "groups", groupId),
    (snapshot) => {
      const name: unknown = snapshot.data()?.name;
      if (typeof name === "string") onChange(name);
    },
    // The page already has the name it loaded with, so losing live updates isn't worth interrupting anyone.
    () => undefined,
  );
}

export async function saveMyBusyTimes(db: Firestore, groupId: string, user: User, busy: BusyBlock[], from: Date): Promise<void> {
  const stored: StoredMember = {
    name: user.displayName || "Someone",
    from: from.toISOString(),
    busy: busy.map((block) => ({
      start: block.start.toISOString(),
      end: block.end.toISOString(),
      ...(block.title ? { title: block.title.slice(0, MAX_EVENT_TITLE_LENGTH) } : {}),
      ...(block.free ? { free: true } : {}),
    })),
  };
  await setDoc(doc(db, "groups", groupId, "members", user.uid), { ...stored, updatedAt: serverTimestamp() });
}

/** Calls `onChange` with the group's members now and again whenever anyone's busy times change. */
export function watchMembers(
  db: Firestore,
  groupId: string,
  onChange: (members: GroupMember[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "groups", groupId, "members"),
    (snapshot) => {
      const members = snapshot.docs.map((memberDoc) => {
        const data = memberDoc.data() as StoredMember;
        return {
          uid: memberDoc.id,
          name: data.name,
          busy: data.busy.map((block) => ({
            person: memberDoc.id,
            start: new Date(block.start),
            end: new Date(block.end),
            title: block.title,
            free: block.free,
          })),
          knownFrom: knownFromOf(data),
        };
      });
      members.sort((a, b) => a.name.localeCompare(b.name));
      onChange(members);
    },
    onError,
  );
}

/** Adds the group to the user's own list, or moves it to the top if it's already there. */
export async function rememberGroup(db: Firestore, uid: string, groupId: string, name: string): Promise<void> {
  await setDoc(doc(db, "users", uid, "groups", groupId), { name, lastUsedAt: serverTimestamp() });
}

/** The groups the user has created or added their calendar to, most recently used first. */
export async function fetchMyGroups(db: Firestore, uid: string): Promise<MyGroup[]> {
  const snapshot = await getDocs(query(collection(db, "users", uid, "groups"), orderBy("lastUsedAt", "desc")));
  // The list keeps a copy of each name, which goes stale when someone renames the group, so ask for the current one.
  return Promise.all(
    snapshot.docs.map(async (groupDoc) => {
      const current = await fetchGroupName(db, groupDoc.id).catch(() => null);
      return { id: groupDoc.id, name: current ?? (groupDoc.data().name as string) };
    }),
  );
}

/** Removes the user's calendar from the group and the group from their list. */
export async function leaveGroup(db: Firestore, uid: string, groupId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId, "members", uid));
  await deleteDoc(doc(db, "users", uid, "groups", groupId));
}
