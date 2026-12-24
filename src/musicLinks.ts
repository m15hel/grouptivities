// Reading Spotify, Apple Music, and YouTube links: checking that a pasted link is one we can
// play, and turning it into the address of that service's embedded player.

export type MusicPlatform = "spotify" | "apple" | "youtube";

export interface MusicLink {
  platform: MusicPlatform;
  /** A song, album, playlist, and so on, for the player's height and its label. */
  kind: "song" | "album" | "playlist" | "artist" | "podcast" | "episode" | "station" | "video";
  /** The tidied-up link that gets saved, so the same song pasted twice is noticed. */
  url: string;
  /** Where the service's own player for it lives, to show in the page. */
  embedUrl: string;
}

const SPOTIFY_KINDS: Record<string, MusicLink["kind"]> = {
  track: "song",
  album: "album",
  playlist: "playlist",
  artist: "artist",
  show: "podcast",
  episode: "episode",
};

const APPLE_KINDS: Record<string, MusicLink["kind"]> = {
  song: "song",
  album: "album",
  playlist: "playlist",
  artist: "artist",
  station: "station",
};

const NOT_MUSIC = "That doesn't look like a Spotify, Apple Music, or YouTube link. In the app or site, use Share → Copy link, then paste it here.";

const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,60}$/;

/** A YouTube (or YouTube Music) video or playlist link, or null if it isn't one we can play. */
function youtubeLink(url: URL): MusicLink | null {
  const parts = url.pathname.split("/").filter(Boolean);
  let videoId: string | null = null;
  if (url.hostname === "youtu.be") videoId = parts[0] ?? null;
  else if (url.pathname === "/watch") videoId = url.searchParams.get("v");
  else if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) videoId = parts[1] ?? null;
  if (videoId && VIDEO_ID.test(videoId)) {
    return {
      platform: "youtube",
      kind: "video",
      url: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }
  const list = url.pathname === "/playlist" ? url.searchParams.get("list") : null;
  if (list && PLAYLIST_ID.test(list)) {
    return {
      platform: "youtube",
      kind: "playlist",
      url: `https://www.youtube.com/playlist?list=${list}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`,
    };
  }
  return null;
}

/** Checks a pasted link and works out how to play it, or explains what's wrong. */
export function parseMusicLink(raw: string): MusicLink | { error: string } {
  const text = raw.trim();
  if (!text) return { error: "Paste a Spotify, Apple Music, or YouTube link first." };

  // Spotify's app sometimes copies "spotify:track:…" instead of a web link.
  const uri = /^spotify:(track|album|playlist|artist|show|episode):([A-Za-z0-9]{22})$/.exec(text);
  if (uri) return spotifyLink(uri[1], uri[2]);

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { error: NOT_MUSIC };
  }
  if (url.protocol !== "https:") return { error: NOT_MUSIC };

  if (YOUTUBE_HOSTS.includes(url.hostname)) {
    return youtubeLink(url) ?? { error: "That YouTube link isn't a video or playlist. Open the video or playlist, then copy its link." };
  }
  if (url.hostname === "open.spotify.com") {
    // Links can start with a language, like /intl-fr/track/….
    const match = /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist|artist|show|episode)\/([A-Za-z0-9]{22})\/?$/i.exec(url.pathname);
    return match ? spotifyLink(match[1].toLowerCase(), match[2]) : { error: NOT_MUSIC };
  }
  if (url.hostname === "spotify.link") {
    return { error: "Short spotify.link links can't be opened here. Open the link, then copy the full open.spotify.com link and paste that." };
  }
  if (url.hostname === "music.apple.com") {
    // Like /us/album/album-name/1440857781, with ?i=… when it's one song on an album.
    const match = /^\/([a-z]{2})\/(song|album|playlist|artist|station)\/(?:[^/]+\/)?[A-Za-z0-9.-]+\/?$/.exec(url.pathname);
    if (!match) return { error: NOT_MUSIC };
    const [, country, type] = match;
    const songId = url.searchParams.get("i");
    const path = url.pathname.replace(/\/$/, "");
    const query = songId && /^\d+$/.test(songId) ? `?i=${songId}` : "";
    return {
      platform: "apple",
      kind: query ? "song" : APPLE_KINDS[type],
      url: `https://music.apple.com${path}${query}`,
      embedUrl: `https://embed.music.apple.com/${country}${path.slice(3)}${query}`,
    };
  }
  return { error: NOT_MUSIC };
}

function spotifyLink(type: string, id: string): MusicLink {
  return {
    platform: "spotify",
    kind: SPOTIFY_KINDS[type],
    url: `https://open.spotify.com/${type}/${id}`,
    embedUrl: `https://open.spotify.com/embed/${type}/${id}`,
  };
}

/** The video or playlist a saved YouTube link points to, by YouTube's own id, or null for other links. */
export function youtubeTarget(link: MusicLink): { kind: "video" | "playlist"; id: string } | null {
  if (link.platform !== "youtube") return null;
  const url = new URL(link.url);
  const video = url.searchParams.get("v");
  if (video) return { kind: "video", id: video };
  const list = url.searchParams.get("list");
  return list ? { kind: "playlist", id: list } : null;
}

/** Spotify's own address for a saved Spotify link (like "spotify:track:…"), or null for other links. */
export function spotifyUri(link: MusicLink): string | null {
  const match = /^https:\/\/open\.spotify\.com\/([a-z]+)\/([A-Za-z0-9]{22})$/.exec(link.url);
  return link.platform === "spotify" && match ? `spotify:${match[1]}:${match[2]}` : null;
}

/**
 * How tall each service's player is in the bar at the bottom: the smallest size each one
 * allows. Spotify has a slim bar, Apple Music's smallest player is a bit taller, and
 * YouTube requires the video to stay visible at 200 pixels or more.
 */
export function playerHeight(link: MusicLink): number {
  if (link.platform === "youtube") return 200;
  return link.platform === "spotify" ? 80 : 150;
}
