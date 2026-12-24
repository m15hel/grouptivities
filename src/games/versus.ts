// Live head-to-head basketball, stored in Firestore under the group:
//   groups/{groupId}/matches/{matchId}              the match: who's in it and whether it has started
//   groups/{groupId}/matches/{matchId}/live/{uid}   each player's latest position, ball, and score

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { TOY_IDS, type ToyId } from "../toyInfo";
import type { LiveState, MatchInfo } from "./versusSync";

/** Who's playing: the signed-in person, if they've added their calendar to the group. */
export interface VersusUser {
  uid: string;
  name: string;
}

/** Everything the game and lobby need from the database, so tests can stand in a fake one. */
export interface VersusApi {
  /** The person playing, or null when they haven't signed in and joined the group. */
  user(): VersusUser | null;
  watchOpenMatches(onChange: (matches: MatchInfo[]) => void, onError: (error: Error) => void): Unsubscribe;
  createMatch(toy: ToyId): Promise<string>;
  cancelMatch(matchId: string): Promise<void>;
  joinMatch(matchId: string, toy: ToyId): Promise<void>;
  watchMatch(matchId: string, onChange: (match: MatchInfo | null) => void, onError: (error: Error) => void): Unsubscribe;
  /** Sends this player's latest state. Failures are ignored: the next send replaces it. */
  publish(matchId: string, state: LiveState): void;
  watchLive(matchId: string, uid: string, onChange: (state: unknown) => void, onError: (error: Error) => void): Unsubscribe;
  finishMatch(matchId: string): Promise<void>;
  /** Notes who won a finished match (an empty string for a tie), for the group leaderboard. Only the first note counts. */
  recordWinner(matchId: string, winnerUid: string): Promise<void>;
}

const asToy = (value: unknown): ToyId => (TOY_IDS.includes(value as ToyId) ? (value as ToyId) : "otter");

function readMatch(id: string, data: Record<string, unknown>): MatchInfo {
  const createdAt = data.createdAt as { toDate?: () => Date } | null;
  return {
    id,
    hostUid: String(data.hostUid ?? ""),
    hostName: String(data.hostName ?? "Someone"),
    hostToy: asToy(data.hostToy),
    guestUid: String(data.guestUid ?? ""),
    guestName: String(data.guestName ?? ""),
    guestToy: asToy(data.guestToy),
    status: data.status === "playing" || data.status === "finished" ? data.status : "waiting",
    createdAt: createdAt?.toDate?.() ?? new Date(),
  };
}

export function createFirestoreVersus(db: Firestore, groupId: string, getUser: () => VersusUser | null): VersusApi {
  const matches = collection(db, "groups", groupId, "matches");
  const requireUser = (): VersusUser => {
    const user = getUser();
    if (!user) throw new Error("Add your calendar to the group first.");
    return user;
  };

  return {
    user: getUser,

    watchOpenMatches(onChange, onError) {
      const open = query(matches, where("status", "==", "waiting"), limit(20));
      return onSnapshot(
        open,
        (snapshot) => onChange(snapshot.docs.map((matchDoc) => readMatch(matchDoc.id, matchDoc.data({ serverTimestamps: "estimate" })))),
        onError,
      );
    },

    async createMatch(toy) {
      const user = requireUser();
      const created = await addDoc(matches, {
        hostUid: user.uid,
        hostName: user.name,
        hostToy: toy,
        guestUid: "",
        guestName: "",
        guestToy: "otter",
        status: "waiting",
        createdAt: serverTimestamp(),
      });
      return created.id;
    },

    async cancelMatch(matchId) {
      await deleteDoc(doc(matches, matchId));
    },

    async joinMatch(matchId, toy) {
      const user = requireUser();
      await updateDoc(doc(matches, matchId), { status: "playing", guestUid: user.uid, guestName: user.name, guestToy: toy });
    },

    watchMatch(matchId, onChange, onError) {
      return onSnapshot(
        doc(matches, matchId),
        (snapshot) => onChange(snapshot.exists() ? readMatch(snapshot.id, snapshot.data({ serverTimestamps: "estimate" })) : null),
        onError,
      );
    },

    publish(matchId, state) {
      const user = getUser();
      if (!user) return;
      void setDoc(doc(matches, matchId, "live", user.uid), state).catch(() => undefined);
    },

    watchLive(matchId, uid, onChange, onError) {
      return onSnapshot(doc(matches, matchId, "live", uid), (snapshot) => onChange(snapshot.data()), onError);
    },

    async finishMatch(matchId) {
      await updateDoc(doc(matches, matchId), { status: "finished" });
    },

    async recordWinner(matchId, winnerUid) {
      await updateDoc(doc(matches, matchId), { winnerUid });
    },
  };
}
