// Searching for a song by name. Apple's music search is free and needs no sign-in, so
// results are Apple Music songs; for Spotify or YouTube, paste a link instead.

import { parseMusicLink, type MusicLink } from "./musicLinks";

export const MAX_RESULTS = 8;
const MIN_SEARCH_LENGTH = 2;

export interface SearchResult {
  title: string;
  artist: string;
  /** A small square cover picture, or null. */
  artwork: string | null;
  link: MusicLink;
}

/** Whether what was typed is a link to paste, as opposed to words to search for. */
export function looksLikeLink(text: string): boolean {
  return /^(https?:\/\/|spotify:)/i.test(text.trim());
}

/** Whether there's enough typed to be worth searching for. */
export function isSearchable(text: string): boolean {
  const term = text.trim();
  return term.length >= MIN_SEARCH_LENGTH && !looksLikeLink(term);
}

/** Reads Apple's search answer into songs we can add, skipping anything that isn't a playable song. */
export function parseSearchResults(json: unknown): SearchResult[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  const songs: SearchResult[] = [];
  for (const item of results as Record<string, unknown>[]) {
    const { trackName, artistName, trackViewUrl, artworkUrl100 } = item;
    if (typeof trackName !== "string" || typeof trackViewUrl !== "string" || item.kind !== "song") continue;
    // Apple's links sometimes come from itunes.apple.com; the music.apple.com address is the one we play.
    const link = parseMusicLink(trackViewUrl.replace("://itunes.apple.com", "://music.apple.com"));
    if ("error" in link) continue;
    const art = typeof artworkUrl100 === "string" && artworkUrl100.startsWith("https://") ? artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, "/200x200bb.$1") : null;
    songs.push({ title: trackName, artist: typeof artistName === "string" ? artistName : "", artwork: art, link });
  }
  return songs;
}

/** Searches for songs matching `term`. Rejects if the search can't be reached. */
export async function searchSongs(term: string): Promise<SearchResult[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term.trim())}&media=music&entity=song&limit=${MAX_RESULTS}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("The music search didn't answer");
  return parseSearchResults(await response.json());
}
