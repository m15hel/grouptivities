// The music bar that stays at the bottom of a group's page in every section, so the music
// keeps playing when you move around. It shows what's playing, lets you skip to the next
// song, and opens the queue where you can remove or reorder what's up next.

import { SpotifyEndDetector, youtubeEnded, youtubePlayerState, type SpotifyPlayback } from "./musicEnd";
import { getMusicDetails, platformLabel } from "./musicDetails";
import { playerHeight, spotifyUri, youtubeTarget } from "./musicLinks";
import {
  EMPTY_QUEUE,
  addToQueue,
  advance,
  clearQueue,
  playNext,
  playNow,
  removeFromQueue,
  reorderQueue,
  type QueueState,
  type QueuedTrack,
} from "./musicQueue";
import { makeSortable } from "./sortable";

export interface MusicDock {
  element: HTMLElement;
  /** Plays this track right now; the queue stays as it is. */
  playNow(track: QueuedTrack): void;
  /** Plays this track right after the current one. */
  playNext(track: QueuedTrack): void;
  /** Adds this track to the end of the queue. */
  addToQueue(track: QueuedTrack): void;
  state(): QueueState;
  /** Calls `listener` now and whenever what's playing or queued changes. */
  onChange(listener: (state: QueueState) => void): void;
  /** Stops the music and puts the bar away. */
  close(): void;
  /**
   * Compact: a small card floating in the corner, for when another section is showing.
   * Not compact: the wide bar, for the Music section itself.
   */
  setCompact(compact: boolean): void;
}

// --- Spotify's player API, loaded the first time a Spotify track plays. ---

interface SpotifyController {
  loadUri(uri: string): void;
  play(): void;
  pause(): void;
  togglePlay(): void;
  addListener(event: string, callback: (message: { data: SpotifyPlayback }) => void): void;
}

interface SpotifyIFrameApi {
  createController(
    element: HTMLElement,
    options: { uri: string; width: string; height: number },
    callback: (controller: SpotifyController) => void,
  ): void;
}

let spotifyApi: Promise<SpotifyIFrameApi> | null = null;

function loadSpotifyApi(): Promise<SpotifyIFrameApi> {
  spotifyApi ??= new Promise((resolve, reject) => {
    (window as unknown as { onSpotifyIframeApiReady: (api: SpotifyIFrameApi) => void }).onSpotifyIframeApiReady = resolve;
    const script = document.createElement("script");
    script.src = "https://open.spotify.com/embed/iframe-api/v1";
    script.async = true;
    script.onerror = () => {
      spotifyApi = null;
      reject(new Error("Couldn't load Spotify's player"));
    };
    document.head.append(script);
  });
  return spotifyApi;
}

const YOUTUBE_ORIGIN = "https://www.youtube-nocookie.com";

/** A YouTube player's address with its messages turned on, so we hear when a video ends. */
function withYouTubeMessages(embedUrl: string): string {
  const url = new URL(embedUrl);
  url.searchParams.set("enablejsapi", "1");
  url.searchParams.set("origin", location.origin);
  url.searchParams.set("autoplay", "1");
  return url.toString();
}

const MINIMIZED_KEY = "busy.musicMinimized";
const CORNER_KEY = "busy.musicCorner";

/** Which corner of the screen the small card (or pill) sits in. */
type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
const CORNERS: Corner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

function loadCorner(): Corner {
  try {
    const saved = localStorage.getItem(CORNER_KEY) as Corner | null;
    return saved !== null && CORNERS.includes(saved) ? saved : "bottom-right";
  } catch {
    return "bottom-right";
  }
}

function saveCorner(corner: Corner): void {
  try {
    localStorage.setItem(CORNER_KEY, corner);
  } catch {
    // Remembering the corner is just a convenience.
  }
}

/** The corner nearest a point on the screen. */
export function nearestCorner(x: number, y: number, width: number, height: number): Corner {
  return `${y < height / 2 ? "top" : "bottom"}-${x < width / 2 ? "left" : "right"}` as Corner;
}

function loadMinimized(): boolean {
  try {
    return localStorage.getItem(MINIMIZED_KEY) === "yes";
  } catch {
    return false;
  }
}

function saveMinimized(minimized: boolean): void {
  try {
    localStorage.setItem(MINIMIZED_KEY, minimized ? "yes" : "no");
  } catch {
    // Remembering it is just a convenience.
  }
}

export function createMusicDock(): MusicDock {
  const element = document.createElement("section");
  element.className = "music-dock";
  element.hidden = true;
  element.setAttribute("aria-label", "Music player");
  element.innerHTML = `
    <div class="music-queue" hidden>
      <div class="music-queue-head">
        <strong>Up next</strong>
        <button type="button" class="link music-queue-clear">Clear queue</button>
      </div>
      <ul class="music-queue-list"></ul>
      <p class="music-queue-empty">Nothing queued. Use "Play next" or "Add to queue" on a card in Music.</p>
    </div>
    <div class="music-dock-bar">
      <div class="music-mini">
        <span class="music-now-cover"></span>
        <span class="music-now-text">
          <strong class="music-now-title"></strong>
          <span class="music-now-by"></span>
        </span>
        <div class="music-dock-controls">
          <button type="button" class="music-icon-button music-play" aria-label="Pause" title="Pause" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="music-icon-pause" d="M6 5h4v14H6zM14 5h4v14h-4z" /><path class="music-icon-play" d="M8 5v14l11-7z" /></svg>
          </button>
          <button type="button" class="music-icon-button music-next" aria-label="Play the next song" title="Next song">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5l9 7-9 7zM17 5h2v14h-2z" /></svg>
          </button>
          <button type="button" class="music-icon-button music-queue-toggle" aria-expanded="false" aria-label="Show the queue" title="Queue">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v2H4zM4 11h16v2H4zM4 16h10v2H4z" /></svg>
            <span class="music-queue-count"></span>
          </button>
          <button type="button" class="music-icon-button music-minimize" aria-label="Minimize the player" title="Minimize">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path class="music-icon-down" d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
              <path class="music-icon-up" d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <button type="button" class="music-icon-button music-now-close" aria-label="Stop and close the player" title="Stop and close">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
          </button>
        </div>
      </div>
      <div class="music-dock-player">
        <iframe class="music-player" title="Music player" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>
        <div class="music-spotify-host" hidden></div>
      </div>
    </div>
  `;
  const queuePanel = element.querySelector<HTMLElement>(".music-queue")!;
  const queueList = element.querySelector<HTMLUListElement>(".music-queue-list")!;
  const queueEmpty = element.querySelector<HTMLElement>(".music-queue-empty")!;
  const queueToggle = element.querySelector<HTMLButtonElement>(".music-queue-toggle")!;
  const queueCount = element.querySelector<HTMLElement>(".music-queue-count")!;
  const nextButton = element.querySelector<HTMLButtonElement>(".music-next")!;
  const nowCover = element.querySelector<HTMLElement>(".music-now-cover")!;
  const nowTitle = element.querySelector<HTMLElement>(".music-now-title")!;
  const nowBy = element.querySelector<HTMLElement>(".music-now-by")!;
  const playButton = element.querySelector<HTMLButtonElement>(".music-play")!;
  const minimizeButton = element.querySelector<HTMLButtonElement>(".music-minimize")!;
  const frame = element.querySelector<HTMLIFrameElement>(".music-player")!;
  const spotifyHost = element.querySelector<HTMLElement>(".music-spotify-host")!;

  let state: QueueState = EMPTY_QUEUE;
  const listeners: ((state: QueueState) => void)[] = [];
  /** Which track is loaded in a player right now, so a re-render doesn't restart it. */
  let loadedId: string | null = null;
  let spotify: SpotifyController | null = null;
  const spotifyEnd = new SpotifyEndDetector();
  /** Whether the music is playing (as far as the service has told us), for the play/pause button. */
  let playing = false;
  /** Whether a YouTube player is loaded in the frame and listening for commands. */
  let youtubeReady = false;
  let compact = false;
  /** Whether the corner card is shrunk to a small pill; remembered in this browser. */
  let minimized = loadMinimized();
  let corner = loadCorner();

  // --- Playing ---

  /** Shows a track's cover and title, which come from the music service a moment later. */
  function showInfo(track: QueuedTrack): void {
    nowTitle.textContent = platformLabel(track.link.platform);
    nowBy.textContent = `Added by ${track.addedBy}`;
    setMediaInfo(track);
    nowCover.replaceChildren();
    void getMusicDetails(track.link).then((details) => {
      if (state.current?.id !== track.id) return;
      setMediaInfo(track, details.title, details.artwork);
      nowTitle.textContent = details.title;
      if (details.artwork) {
        const picture = document.createElement("img");
        picture.src = details.artwork;
        picture.alt = "";
        nowCover.replaceChildren(picture);
      }
    });
  }

  /** Plays a track in the plain player (YouTube, Apple Music, or Spotify if its own player can't load). */
  function loadFrame(track: QueuedTrack): void {
    spotify?.pause();
    spotifyHost.hidden = true;
    frame.hidden = false;
    frame.title = `${platformLabel(track.link.platform)} player`;
    frame.height = String(playerHeight(track.link));
    const isYouTube = track.link.platform === "youtube";
    const target = youtubeTarget(track.link);
    // A YouTube player that's already running is told which video to play next, instead of
    // being reloaded. A reloaded player in a background tab can be refused permission to
    // start by itself, so the music would stop when you're tabbed out; this keeps it going.
    if (isYouTube && youtubeReady && target) {
      const command =
        target.kind === "video"
          ? { func: "loadVideoById", args: [target.id] }
          : { func: "loadPlaylist", args: [{ list: target.id, listType: "playlist" }] };
      frame.contentWindow?.postMessage(JSON.stringify({ event: "command", ...command }), YOUTUBE_ORIGIN);
      return;
    }
    youtubeReady = false;
    frame.src = isYouTube ? withYouTubeMessages(track.link.embedUrl) : track.link.embedUrl;
  }

  /** Plays a Spotify track in Spotify's own player, which tells us when the track ends. */
  function loadSpotify(track: QueuedTrack): void {
    const uri = spotifyUri(track.link);
    if (!uri) {
      loadFrame(track);
      return;
    }
    frame.removeAttribute("src");
    youtubeReady = false;
    frame.hidden = true;
    spotifyHost.hidden = false;
    spotifyEnd.reset();
    void loadSpotifyApi()
      .then((api) => {
        if (loadedId !== track.id) return;
        if (spotify) {
          spotify.loadUri(uri);
          spotify.play();
          return;
        }
        const target = document.createElement("div");
        spotifyHost.replaceChildren(target);
        api.createController(target, { uri, width: "100%", height: playerHeight(track.link) }, (controller) => {
          spotify = controller;
          // Now that its player can be controlled, the play/pause button can show.
          showPlaying();
          controller.addListener("playback_update", (message) => {
            if (state.current?.link.platform !== "spotify") return;
            setPlaying(!message.data.isPaused);
            if (spotifyEnd.update(message.data)) goNext();
          });
          controller.addListener("ready", () => controller.play());
        });
      })
      .catch(() => {
        // Spotify's player script couldn't load; fall back to the plain player (no automatic next song).
        if (loadedId === track.id) loadFrame(track);
      });
  }

  /** Makes the players match the current track: starts a new one, or stops everything. */
  function syncPlayers(): void {
    const track = state.current;
    if (!track) {
      loadedId = null;
      playing = false;
      youtubeReady = false;
      showPlaying();
      setMediaInfo(null);
      frame.removeAttribute("src");
      spotify?.pause();
      spotifyHost.hidden = true;
      return;
    }
    applyClasses();
    if (loadedId === track.id) return;
    loadedId = track.id;
    // Spotify and YouTube are asked to start by themselves; Apple Music is started in its own player.
    setPlaying(track.link.platform !== "apple");
    showInfo(track);
    if (track.link.platform === "spotify") loadSpotify(track);
    else loadFrame(track);
  }

  // --- Play and pause ---

  /** Play and pause only work for players that let the page control them: Spotify and YouTube. */
  function canControl(): boolean {
    const platform = state.current?.link.platform;
    return platform === "youtube" || (platform === "spotify" && spotify !== null);
  }

  function showPlaying(): void {
    if (mediaSession && state.current) mediaSession.playbackState = playing ? "playing" : "paused";
    playButton.hidden = !canControl();
    playButton.classList.toggle("is-paused", !playing);
    playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
    playButton.title = playing ? "Pause" : "Play";
  }

  function setPlaying(next: boolean): void {
    playing = next;
    showPlaying();
  }

  /** Plays or pauses the music, for the button here and for the keyboard's media keys. */
  function togglePlay(): void {
    const platform = state.current?.link.platform;
    if (platform === "spotify") spotify?.togglePlay();
    else if (platform === "youtube") {
      const command = playing ? "pauseVideo" : "playVideo";
      frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func: command, args: [] }), YOUTUBE_ORIGIN);
    }
    // The player confirms with its own message a moment later; show the change right away.
    setPlaying(!playing);
  }
  playButton.addEventListener("click", togglePlay);

  // --- Controls outside the page ---
  // The browser can show what's playing and offer play, pause, and next outside the page
  // (the media keys on a keyboard, the browser's player controls), including while tabbed out.

  const mediaSession = typeof navigator !== "undefined" ? (navigator as Navigator & { mediaSession?: MediaSession }).mediaSession : undefined;

  function setMediaInfo(track: QueuedTrack | null, title?: string, artwork?: string | null): void {
    if (!mediaSession || typeof MediaMetadata === "undefined") return;
    mediaSession.metadata = track
      ? new MediaMetadata({
          title: title ?? platformLabel(track.link.platform),
          artist: `Added by ${track.addedBy}`,
          album: "Grouptivities",
          artwork: artwork ? [{ src: artwork, sizes: "320x320" }] : [],
        })
      : null;
    mediaSession.playbackState = track ? (playing ? "playing" : "paused") : "none";
  }

  if (mediaSession) {
    const handlers: [MediaSessionAction, () => void][] = [
      ["play", () => !playing && canControl() && togglePlay()],
      ["pause", () => playing && canControl() && togglePlay()],
      ["nexttrack", () => state.queue.length > 0 && goNext()],
    ];
    for (const [action, handler] of handlers) {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // This browser doesn't offer that button.
      }
    }
  }

  /** The classes that say which player is showing and which look the bar has. */
  function applyClasses(): void {
    const platform = state.current?.link.platform;
    element.className = [
      "music-dock",
      platform && `is-${platform}`,
      compact && "is-compact",
      compact && minimized && "is-minimized",
      compact && `at-${corner}`,
    ]
      .filter(Boolean)
      .join(" ");
    minimizeButton.setAttribute("aria-label", minimized ? "Open the player" : "Minimize the player");
    minimizeButton.title = minimized ? "Open" : "Minimize";
  }

  // Drag the card (or the pill) by its cover and title; it snaps to the nearest corner when let go.
  const mini = element.querySelector<HTMLElement>(".music-mini")!;
  let drag: { startX: number; startY: number; moved: boolean } | null = null;
  mini.addEventListener("pointerdown", (event) => {
    if (!compact || (event.target as Element).closest("button")) return;
    drag = { startX: event.clientX, startY: event.clientY, moved: false };
    mini.setPointerCapture?.((event as PointerEvent).pointerId);
  });
  mini.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    element.classList.add("is-dragging");
    element.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  const endDrag = (event: PointerEvent) => {
    const finished = drag;
    drag = null;
    if (!finished?.moved) return;
    element.classList.remove("is-dragging");
    // Slide from where it was let go into its corner, instead of jumping.
    const before = element.getBoundingClientRect();
    element.style.transform = "";
    corner = nearestCorner(event.clientX, event.clientY, window.innerWidth, window.innerHeight);
    saveCorner(corner);
    applyClasses();
    const after = element.getBoundingClientRect();
    element.style.transition = "none";
    element.style.transform = `translate(${before.left - after.left}px, ${before.top - after.top}px)`;
    void element.offsetWidth;
    element.style.transition = "transform 0.2s ease";
    element.style.transform = "";
    window.setTimeout(() => (element.style.transition = ""), 250);
  };
  mini.addEventListener("pointerup", endDrag);
  mini.addEventListener("pointercancel", endDrag);

  minimizeButton.addEventListener("click", () => {
    minimized = !minimized;
    saveMinimized(minimized);
    applyClasses();
    reserveSpace();
  });

  // --- The queue panel ---

  function renderQueue(): void {
    queueList.replaceChildren(
      ...state.queue.map((track) => {
        const item = document.createElement("li");
        item.className = "music-queue-item";
        item.dataset.id = track.id;
        item.title = "Drag to reorder";
        const cover = document.createElement("span");
        cover.className = "music-queue-cover";
        const text = document.createElement("span");
        text.className = "music-queue-text";
        const title = document.createElement("strong");
        title.textContent = platformLabel(track.link.platform);
        const by = document.createElement("span");
        by.textContent = `Added by ${track.addedBy}`;
        text.append(title, by);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "music-queue-remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Remove from the queue");
        remove.addEventListener("click", () => setState(removeFromQueue(state, track.id)));
        item.append(cover, text, remove);
        void getMusicDetails(track.link).then((details) => {
          title.textContent = details.title;
          if (details.artwork) {
            const picture = document.createElement("img");
            picture.src = details.artwork;
            picture.alt = "";
            cover.replaceChildren(picture);
          }
        });
        return item;
      }),
    );
    queueEmpty.hidden = state.queue.length > 0;
    queueCount.textContent = state.queue.length > 0 ? String(state.queue.length) : "";
    nextButton.disabled = state.queue.length === 0;
  }

  makeSortable(queueList, ".music-queue-item", (ids) => setState(reorderQueue(state, ids)));

  function setQueueOpen(open: boolean): void {
    queuePanel.hidden = !open;
    queueToggle.setAttribute("aria-expanded", String(open));
    reserveSpace();
  }

  // --- State ---

  function setState(next: QueueState): void {
    state = next;
    element.hidden = state.current === null;
    if (state.current === null) setQueueOpen(false);
    syncPlayers();
    renderQueue();
    for (const listener of listeners) listener(state);
  }

  function goNext(): void {
    if (state.queue.length > 0) setState(advance(state));
    else setState(EMPTY_QUEUE);
  }

  nextButton.addEventListener("click", goNext);
  queueToggle.addEventListener("click", () => setQueueOpen(queueToggle.getAttribute("aria-expanded") !== "true"));
  element.querySelector(".music-queue-clear")!.addEventListener("click", () => setState(clearQueue(state)));
  element.querySelector(".music-now-close")!.addEventListener("click", () => setState(EMPTY_QUEUE));
  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !queuePanel.hidden) setQueueOpen(false);
  });

  // When a YouTube video ends, move on to the next song (a playlist plays on its own, so it's left alone).
  frame.addEventListener("load", () => {
    if (state.current?.link.platform !== "youtube" || !frame.getAttribute("src")) return;
    frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YOUTUBE_ORIGIN);
    youtubeReady = true;
  });
  window.addEventListener("message", (event) => {
    if (event.origin !== YOUTUBE_ORIGIN || event.source !== frame.contentWindow) return;
    if (state.current?.link.platform !== "youtube") return;
    const playerState = youtubePlayerState(event.data);
    // 1 is playing and 3 is buffering (about to play); 2 is paused.
    if (playerState === 1 || playerState === 3) setPlaying(true);
    else if (playerState === 2) setPlaying(false);
    if (state.current.link.kind === "video" && youtubeEnded(playerState)) goNext();
  });

  // Keep the page's own content from hiding behind the bar by telling the layout how tall it is.
  const reserveSpace = () => {
    // The compact card floats over the page's corner, so it doesn't push the page's content up.
    const height = element.hidden || compact ? 0 : Math.ceil(element.getBoundingClientRect().height);
    document.documentElement.style.setProperty("--dock-height", `${height}px`);
    document.body.classList.toggle("has-music-dock", height > 0);
  };
  // Watch the whole player (the queue included), so the page always leaves room for all of it.
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(reserveSpace).observe(element);
  listeners.push(reserveSpace);

  return {
    element,
    playNow: (track) => setState(playNow(state, track)),
    playNext: (track) => setState(playNext(state, track)),
    addToQueue: (track) => setState(addToQueue(state, track)),
    state: () => state,
    onChange(listener) {
      listeners.push(listener);
      listener(state);
    },
    close: () => setState(EMPTY_QUEUE),
    setCompact(next) {
      compact = next;
      applyClasses();
      reserveSpace();
    },
  };
}
