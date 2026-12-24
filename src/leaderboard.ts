// The group leaderboard: points from every game. Where the results come from:
//   groups/{groupId}/scores/{uid}   { name, basketball, kartWins?, gulp?, room?, updatedAt }
//       each person's best solo Basketball score, Karts races won, and whether they finished Gulp and Squish Room
//   groups/{groupId}/matches/{id}   finished Basketball matches: `winnerUid` gets a win

import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { GameResults } from "./gameResults";

/** Points for each win in a live Basketball match. */
export const POINTS_PER_WIN = 10;
/** The most a solo Basketball score can be, which the database rules also enforce. */
export const MAX_BASKETBALL_SCORE = 500;
export const POINTS_PER_KART_WIN = 10;
/** Only this many kart wins earn points, which the database rules also enforce. */
export const MAX_KART_WINS = 10;
/** Points for finishing Gulp, and again for finishing Squish Room. */
export const POINTS_PER_FINISH = 100;

/** One person's saved results in a group. */
export interface PersonScore {
  basketball: number;
  kartWins: number;
  gulp: boolean;
  room: boolean;
}

const NO_SCORE: PersonScore = { basketball: 0, kartWins: 0, gulp: false, room: false };

/** Reads a saved score document, treating anything missing as not done yet. */
export function scoreFrom(data: Record<string, unknown> | undefined): PersonScore {
  return {
    basketball: Number(data?.basketball) || 0,
    kartWins: Number(data?.kartWins) || 0,
    gulp: data?.gulp === true,
    room: data?.room === true,
  };
}

/** The saved score with new results added. Nothing already earned is ever lowered. */
export function mergeScore(saved: PersonScore, news: { basketball: number } & GameResults): PersonScore {
  return {
    basketball: Math.min(Math.max(saved.basketball, news.basketball), MAX_BASKETBALL_SCORE),
    kartWins: Math.min(Math.max(saved.kartWins, news.kartWins), MAX_KART_WINS),
    gulp: saved.gulp || news.gulpFinished,
    room: saved.room || news.roomFinished,
  };
}

export interface ScorePerson {
  id: string;
  name: string;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  /** 1 for the leader; people with the same points share a place. */
  place: number;
  basketball: number;
  matchWins: number;
  kartWins: number;
  gulp: boolean;
  room: boolean;
  points: number;
}

/** Ranks every person by their points from all the games. Highest first. */
export function rankLeaderboard(
  people: ScorePerson[],
  scores: Map<string, PersonScore>,
  matchWins: Map<string, number>,
): LeaderboardRow[] {
  const rows = people.map((person) => {
    const score = scores.get(person.id) ?? NO_SCORE;
    const match = matchWins.get(person.id) ?? 0;
    const kartWins = Math.min(score.kartWins, MAX_KART_WINS);
    const finishes = Number(score.gulp) + Number(score.room);
    const points = match * POINTS_PER_WIN + score.basketball + kartWins * POINTS_PER_KART_WIN + finishes * POINTS_PER_FINISH;
    return { id: person.id, name: person.name, place: 0, ...score, kartWins, matchWins: match, points };
  });
  rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  rows.forEach((row, index) => {
    row.place = index > 0 && row.points === rows[index - 1].points ? rows[index - 1].place : index + 1;
  });
  return rows;
}

/** Wins per person from finished Basketball matches that recorded a winner. */
export function matchWinsFrom(matches: { winnerUid?: unknown }[]): Map<string, number> {
  const wins = new Map<string, number>();
  for (const match of matches) {
    if (typeof match.winnerUid === "string" && match.winnerUid) wins.set(match.winnerUid, (wins.get(match.winnerUid) ?? 0) + 1);
  }
  return wins;
}

/** What the games need to report results to the group. */
export interface ScoresApi {
  /** Saves `score` as the person's best, if it beats the one already saved. */
  recordBasketball(score: number): Promise<void>;
  /** Adds the results from the other games. Resolves false if nobody who can save them is signed in. */
  recordGames(results: GameResults): Promise<boolean>;
}

export interface ScoreUser {
  uid: string;
  name: string;
}

export function createFirestoreScores(db: Firestore, groupId: string, getUser: () => ScoreUser | null): ScoresApi {
  // Saves run one at a time, so two results arriving together can't overwrite each other.
  let queue: Promise<unknown> = Promise.resolve();

  function save(news: { basketball: number } & GameResults): Promise<boolean> {
    const run = async () => {
      const user = getUser();
      if (!user) return false;
      const ref = doc(db, "groups", groupId, "scores", user.uid);
      const saved = scoreFrom((await getDoc(ref)).data());
      const next = mergeScore(saved, news);
      if (JSON.stringify(next) === JSON.stringify(saved)) return true;
      // The other games' fields are left out until they're earned, so a Basketball score alone keeps its old shape.
      await setDoc(ref, {
        name: user.name,
        basketball: next.basketball,
        ...(next.kartWins > 0 && { kartWins: next.kartWins }),
        ...(next.gulp && { gulp: true }),
        ...(next.room && { room: true }),
        updatedAt: serverTimestamp(),
      });
      return true;
    };
    const result = queue.then(run);
    queue = result.catch(() => undefined);
    return result;
  }

  return {
    async recordBasketball(score) {
      const whole = Math.floor(score);
      if (!Number.isFinite(whole) || whole <= 0) return;
      await save({ basketball: whole, kartWins: 0, gulpFinished: false, roomFinished: false });
    },
    recordGames(results) {
      if (results.kartWins <= 0 && !results.gulpFinished && !results.roomFinished) return Promise.resolve(true);
      return save({ basketball: 0, ...results });
    },
  };
}

export interface LeaderboardData {
  scores: Map<string, PersonScore>;
  matchWins: Map<string, number>;
}

/** Calls `onChange` with everyone's results now and whenever any of them change. Any one source failing is reported once. */
export function watchLeaderboard(db: Firestore, groupId: string, onChange: (data: LeaderboardData) => void, onError: (error: Error) => void): Unsubscribe {
  const data: LeaderboardData = { scores: new Map(), matchWins: new Map() };
  const group = (name: string) => collection(db, "groups", groupId, name);
  const stops = [
    onSnapshot(
      group("scores"),
      (snapshot) => {
        data.scores = new Map(snapshot.docs.map((scoreDoc) => [scoreDoc.id, scoreFrom(scoreDoc.data())]));
        onChange(data);
      },
      onError,
    ),
    onSnapshot(
      query(group("matches"), where("status", "==", "finished"), limit(300)),
      (snapshot) => {
        data.matchWins = matchWinsFrom(snapshot.docs.map((matchDoc) => matchDoc.data()));
        onChange(data);
      },
      onError,
    ),
  ];
  return () => stops.forEach((stop) => stop());
}
