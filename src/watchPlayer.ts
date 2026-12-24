// The real video player for Watch together: YouTube's own player, controlled through YouTube's iframe API so the
// group's plays, pauses and skips can be shared. It tells the page when the person plays, pauses or skips, and it
// stays quiet while it is matching someone else's change, so the group doesn't echo each other forever.

import type { VideoPlayer } from "./watchTogether";

/** The few parts of YouTube's player that are used here. */
interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
}

interface YouTubeApi {
  Player: new (
    target: HTMLElement,
    options: {
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: { onReady: () => void; onStateChange: (event: { data: number }) => void };
    },
  ) => YouTubePlayer;
}

type YouTubeWindow = Window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };

const PLAYING = 1;
const PAUSED = 2;
/** After matching someone else, the player's own events for this long are not the person's doing. */
const QUIET_MS = 1500;
/** The video jumping by more than this between checks means the person skipped. */
const SKIP_SECONDS = 2.5;
const CHECK_MS = 1000;

let apiReady: Promise<YouTubeApi> | null = null;

/** Loads YouTube's player code once, and resolves when it is ready. */
function loadYouTubeApi(): Promise<YouTubeApi> {
  apiReady ??= new Promise((resolve, reject) => {
    const youTubeWindow = window as YouTubeWindow;
    if (youTubeWindow.YT?.Player) return resolve(youTubeWindow.YT);
    youTubeWindow.onYouTubeIframeAPIReady = () => resolve(youTubeWindow.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiReady = null;
      reject(new Error("Couldn't load YouTube."));
    };
    document.head.append(script);
  });
  return apiReady;
}

export function createYouTubePlayer(): VideoPlayer {
  const element = document.createElement("div");
  element.className = "watch-player";
  const target = document.createElement("div");
  element.append(target);

  let player: YouTubePlayer | null = null;
  let listener: (change: { playing: boolean; position: number }) => void = () => undefined;
  let quietUntil = 0;
  let destroyed = false;
  let lastTime = 0;
  let lastCheck = 0;
  let timer: number | undefined;
  /** What to do the moment the player is ready, if the page asked for something before then. */
  let pending: (() => void) | null = null;

  const quiet = (): void => {
    quietUntil = Date.now() + QUIET_MS;
  };

  /** Notices a skip: while playing, the video moves forward about a second per second, so a bigger jump is a skip. */
  function checkForSkip(): void {
    if (!player || Date.now() < quietUntil) {
      lastTime = player?.getCurrentTime() ?? 0;
      lastCheck = Date.now();
      return;
    }
    const time = player.getCurrentTime();
    const expected = player.getPlayerState() === PLAYING ? lastTime + (Date.now() - lastCheck) / 1000 : lastTime;
    if (Math.abs(time - expected) > SKIP_SECONDS) listener({ playing: player.getPlayerState() === PLAYING, position: time });
    lastTime = time;
    lastCheck = Date.now();
  }

  return {
    element,
    load(videoId, startSeconds, playing) {
      loadYouTubeApi()
        .then((YT) => {
          if (destroyed) return;
          quiet();
          player = new YT.Player(target, {
            videoId,
            width: "100%",
            height: "100%",
            playerVars: { start: Math.floor(startSeconds), autoplay: playing ? 1 : 0, rel: 0, playsinline: 1, modestbranding: 1 },
            events: {
              onReady: () => {
                pending?.();
                pending = null;
                timer = window.setInterval(checkForSkip, CHECK_MS);
              },
              onStateChange: (event) => {
                if (Date.now() < quietUntil || !player) return;
                if (event.data === PLAYING || event.data === PAUSED) listener({ playing: event.data === PLAYING, position: player.getCurrentTime() });
              },
            },
          });
        })
        .catch(() => {
          target.textContent = "Couldn't load YouTube. Check your connection and try again.";
        });
    },
    apply(playing, position) {
      const match = (): void => {
        if (!player) return;
        quiet();
        if (Math.abs(player.getCurrentTime() - position) > 1.5) player.seekTo(position, true);
        if (playing) player.playVideo();
        else player.pauseVideo();
      };
      if (player) match();
      else pending = match;
    },
    onUserChange(next) {
      listener = next;
    },
    destroy() {
      destroyed = true;
      window.clearInterval(timer);
      player?.destroy();
      player = null;
    },
  };
}
