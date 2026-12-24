// Looking up a shared link's title and cover art for its card in the Music section.
// Spotify and Apple Music each have a public lookup that needs no sign-in.

import type { MusicLink } from "./musicLinks";

export interface MusicDetails {
  title: string;
  /** The artist when we know it, otherwise what kind of thing it is ("Playlist"). */
  subtitle: string;
  /** A square cover picture, or null when the service doesn't give one. */
  artwork: string | null;
}

const KIND_LABELS: Record<MusicLink["kind"], string> = {
  song: "Song",
  album: "Album",
  playlist: "Playlist",
  artist: "Artist",
  podcast: "Podcast",
  episode: "Episode",
  station: "Station",
  video: "Video",
};

export function kindLabel(kind: MusicLink["kind"]): string {
  return KIND_LABELS[kind];
}

export function platformLabel(platform: MusicLink["platform"]): string {
  return platform === "spotify" ? "Spotify" : platform === "apple" ? "Apple Music" : "YouTube";
}

/** What to show when a lookup fails, so the card still looks right. */
export function fallbackDetails(link: MusicLink): MusicDetails {
  return { title: `${kindLabel(link.kind)} on ${platformLabel(link.platform)}`, subtitle: kindLabel(link.kind), artwork: null };
}

/** Reads Spotify's lookup answer, or returns null if it isn't what we expect. */
export function parseSpotifyDetails(json: unknown, kind: MusicLink["kind"]): MusicDetails | null {
  const data = json as { title?: unknown; thumbnail_url?: unknown } | null;
  if (!data || typeof data.title !== "string" || data.title === "") return null;
  const artwork = typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://") ? data.thumbnail_url : null;
  return { title: data.title, subtitle: kindLabel(kind), artwork };
}

/**
 * Reads YouTube's lookup answer. Its thumbnails come with black bars above and below
 * ("hqdefault"), so ask for the bar-free one ("mqdefault") to crop nicely into a square.
 */
export function parseYouTubeDetails(json: unknown, kind: MusicLink["kind"]): MusicDetails | null {
  const data = json as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown } | null;
  if (!data || typeof data.title !== "string" || data.title === "") return null;
  const thumbnail = typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://") ? data.thumbnail_url : null;
  const author = typeof data.author_name === "string" && data.author_name !== "" ? data.author_name : kindLabel(kind);
  return { title: data.title, subtitle: author, artwork: thumbnail ? thumbnail.replace("/hqdefault.jpg", "/mqdefault.jpg") : null };
}

/** Apple's pictures come as ".../100x100bb.jpg"; ask for a bigger one so cards stay sharp. */
export function biggerArtwork(url: string): string {
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/, "/400x400bb.$1");
}

/** Reads Apple's lookup answer, or returns null if it found nothing. */
export function parseAppleDetails(json: unknown): MusicDetails | null {
  const results = (json as { results?: unknown } | null)?.results;
  const first = Array.isArray(results) ? (results[0] as Record<string, unknown> | undefined) : undefined;
  if (!first) return null;
  const title = [first.trackName, first.collectionName, first.artistName].find((name): name is string => typeof name === "string" && name !== "");
  if (!title) return null;
  const artist = typeof first.artistName === "string" ? first.artistName : "";
  const art = typeof first.artworkUrl100 === "string" && first.artworkUrl100.startsWith("https://") ? biggerArtwork(first.artworkUrl100) : null;
  return { title, subtitle: artist && artist !== title ? artist : "", artwork: art };
}

/** The number Apple's lookup wants: the song's own number if one song was picked, otherwise the album's or artist's. */
export function appleLookupId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const song = parsed.searchParams.get("i");
    if (song && /^\d+$/.test(song)) return song;
    const last = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    return /^\d+$/.test(last) ? last : null;
  } catch {
    return null;
  }
}

const cache = new Map<string, Promise<MusicDetails>>();

async function lookUp(link: MusicLink): Promise<MusicDetails> {
  if (link.platform === "spotify") {
    const response = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`);
    if (!response.ok) throw new Error("Spotify didn't answer");
    return parseSpotifyDetails(await response.json(), link.kind) ?? fallbackDetails(link);
  }
  if (link.platform === "youtube") {
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`);
    if (!response.ok) throw new Error("YouTube didn't answer");
    return parseYouTubeDetails(await response.json(), link.kind) ?? fallbackDetails(link);
  }
  const id = appleLookupId(link.url);
  // Apple's lookup knows songs, albums, and artists, but not playlists or stations.
  if (!id) return fallbackDetails(link);
  const country = new URL(link.url).pathname.split("/")[1];
  const response = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=${country}`);
  if (!response.ok) throw new Error("Apple Music didn't answer");
  return parseAppleDetails(await response.json()) ?? fallbackDetails(link);
}

/** Looks up a link's title and cover once, then reuses the answer. If it fails, it can be tried again later. */
export function getMusicDetails(link: MusicLink): Promise<MusicDetails> {
  let details = cache.get(link.url);
  if (!details) {
    details = lookUp(link);
    details.catch(() => cache.delete(link.url));
    cache.set(link.url, details);
  }
  return details.catch(() => fallbackDetails(link));
}
