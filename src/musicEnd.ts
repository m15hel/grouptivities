// Noticing when a song or video has finished, so the queue can move on by itself.
// YouTube and Spotify tell the page what their players are doing; Apple Music doesn't.

/** The state number YouTube's player sends when a video has ended. */
const YOUTUBE_ENDED = 0;

/**
 * Reads a message from a YouTube player: its playing state (0 ended, 1 playing, 2 paused, …),
 * or null if the message is about something else.
 */
export function youtubePlayerState(data: unknown): number | null {
  let message: unknown = data;
  if (typeof data === "string") {
    try {
      message = JSON.parse(data);
    } catch {
      return null;
    }
  }
  const { event, info } = (message ?? {}) as { event?: unknown; info?: unknown };
  if (event === "onStateChange" && typeof info === "number") return info;
  if (event === "infoDelivery" && info && typeof info === "object") {
    const state = (info as { playerState?: unknown }).playerState;
    return typeof state === "number" ? state : null;
  }
  return null;
}

export const youtubeEnded = (state: number | null): boolean => state === YOUTUBE_ENDED;

/** What Spotify's player reports each moment, in milliseconds. */
export interface SpotifyPlayback {
  isPaused: boolean;
  position: number;
  duration: number;
}

/**
 * Works out from Spotify's playback updates when a track has played to its end: it was
 * playing, then stopped at (or wound back from) the end. Pausing in the middle doesn't count.
 */
export class SpotifyEndDetector {
  private wasPlaying = false;
  private lastPosition = 0;
  private lastDuration = 0;

  /** Feed each update; returns true once, when the track has just finished. */
  update({ isPaused, position, duration }: SpotifyPlayback): boolean {
    if (!isPaused) {
      this.wasPlaying = true;
      this.lastPosition = position;
      this.lastDuration = duration;
      return false;
    }
    const atEnd = duration > 0 && position >= duration - 1000;
    const wound = position === 0 && this.lastDuration > 0 && this.lastPosition >= this.lastDuration - 3000;
    const finished = this.wasPlaying && (atEnd || wound);
    this.wasPlaying = false;
    return finished;
  }

  /** Forget everything, when a different track is loaded. */
  reset(): void {
    this.wasPlaying = false;
    this.lastPosition = 0;
    this.lastDuration = 0;
  }
}
