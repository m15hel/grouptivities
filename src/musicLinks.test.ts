import { describe, expect, it } from "vitest";
import { parseMusicLink, playerHeight, youtubeTarget, type MusicLink } from "./musicLinks";

const link = (raw: string) => parseMusicLink(raw) as MusicLink;

describe("Spotify links", () => {
  it("plays a song shared from Spotify, dropping the tracking part of the link", () => {
    const song = link("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc123");
    expect(song).toEqual({
      platform: "spotify",
      kind: "song",
      url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      embedUrl: "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT",
    });
  });

  it("handles playlists, links with a language in them, and spotify: links from the app", () => {
    expect(link("https://open.spotify.com/intl-fr/playlist/37i9dQZF1DXcBWIGoYBM5M").embedUrl).toBe(
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M",
    );
    expect(link("spotify:album:4aawyAB9vmqN3uQ7FjRGTy").url).toBe("https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy");
  });

  it("explains that short spotify.link links won't work", () => {
    expect(parseMusicLink("https://spotify.link/AbCdEf")).toHaveProperty("error");
  });
});

describe("Apple Music links", () => {
  it("plays an album, and a single song picked from an album", () => {
    const album = link("https://music.apple.com/us/album/1989-taylors-version/1708308989");
    expect(album.kind).toBe("album");
    expect(album.embedUrl).toBe("https://embed.music.apple.com/us/album/1989-taylors-version/1708308989");
    const song = link("https://music.apple.com/us/album/1989-taylors-version/1708308989?i=1708309021&ls=1");
    expect(song.kind).toBe("song");
    expect(song.url).toBe("https://music.apple.com/us/album/1989-taylors-version/1708308989?i=1708309021");
  });
});

describe("YouTube links", () => {
  const embed = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
  const saved = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

  it("plays a video from any of its usual links, saving one tidy link", () => {
    for (const raw of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVMdQw4w9WgXcQ",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30s",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
    ]) {
      expect(link(raw)).toEqual({ platform: "youtube", kind: "video", url: saved, embedUrl: embed });
    }
  });

  it("plays a playlist", () => {
    const playlist = link("https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI&si=x");
    expect(playlist).toEqual({
      platform: "youtube",
      kind: "playlist",
      url: "https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI",
      embedUrl: "https://www.youtube-nocookie.com/embed/videoseries?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI",
    });
  });

  it("explains when a YouTube link is a channel or the home page, not a video", () => {
    expect(parseMusicLink("https://www.youtube.com/@rickastley")).toHaveProperty("error");
    expect(parseMusicLink("https://www.youtube.com/")).toHaveProperty("error");
    expect(parseMusicLink("https://www.youtube.com/watch?v=tooShort")).toHaveProperty("error");
  });

  it("tells a video from a playlist by YouTube's own id, and ignores other services", () => {
    expect(youtubeTarget(link("https://youtu.be/dQw4w9WgXcQ"))).toEqual({ kind: "video", id: "dQw4w9WgXcQ" });
    expect(youtubeTarget(link("https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"))).toEqual({
      kind: "playlist",
      id: "PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI",
    });
    expect(youtubeTarget(link("spotify:track:4cOdK2wGLETKBW3PvgPWqT"))).toBeNull();
  });

  it("keeps the video at the smallest size YouTube allows (200 pixels tall)", () => {
    expect(playerHeight(link("https://youtu.be/dQw4w9WgXcQ"))).toBe(200);
  });
});

describe("links that can't be played", () => {
  it("turns away empty text, other websites, and plain http", () => {
    for (const raw of ["", "   ", "hello", "https://youtube.com/watch?v=123", "http://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"]) {
      expect(parseMusicLink(raw)).toHaveProperty("error");
    }
  });
});

describe("player size", () => {
  it("gives every service its smallest player, so the bar at the bottom stays slim", () => {
    expect(playerHeight(link("spotify:track:4cOdK2wGLETKBW3PvgPWqT"))).toBe(80);
    expect(playerHeight(link("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"))).toBe(80);
    expect(playerHeight(link("https://music.apple.com/us/album/1989/1708308989"))).toBe(150);
  });
});
