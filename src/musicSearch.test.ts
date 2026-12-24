import { describe, expect, it } from "vitest";
import { isSearchable, looksLikeLink, parseSearchResults } from "./musicSearch";

describe("telling words from links", () => {
  it("treats web links and spotify: links as links, and anything else as words", () => {
    expect(looksLikeLink("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT")).toBe(true);
    expect(looksLikeLink("spotify:track:4cOdK2wGLETKBW3PvgPWqT")).toBe(true);
    expect(looksLikeLink("never gonna give you up")).toBe(false);
  });

  it("only searches once there are a couple of letters, and never for a link", () => {
    expect(isSearchable("a")).toBe(false);
    expect(isSearchable("   ")).toBe(false);
    expect(isSearchable("ab")).toBe(true);
    expect(isSearchable("https://youtu.be/dQw4w9WgXcQ")).toBe(false);
  });
});

describe("Apple's search answer", () => {
  const song = {
    kind: "song",
    trackName: "Style",
    artistName: "Taylor Swift",
    trackViewUrl: "https://music.apple.com/us/album/style/1708308989?i=1708309021&uo=4",
    artworkUrl100: "https://is1.example/art/100x100bb.jpg",
  };

  it("turns each song into something that can be added, with a bigger cover", () => {
    const [result] = parseSearchResults({ results: [song] });
    expect(result.title).toBe("Style");
    expect(result.artist).toBe("Taylor Swift");
    expect(result.artwork).toBe("https://is1.example/art/200x200bb.jpg");
    expect(result.link).toMatchObject({ platform: "apple", kind: "song", url: "https://music.apple.com/us/album/style/1708308989?i=1708309021" });
  });

  it("fixes links that come from itunes.apple.com", () => {
    const [result] = parseSearchResults({ results: [{ ...song, trackViewUrl: "https://itunes.apple.com/us/album/style/1708308989?i=1708309021" }] });
    expect(result.link.url).toContain("https://music.apple.com/");
  });

  it("skips anything that isn't a playable song, and handles an empty or odd answer", () => {
    expect(parseSearchResults({ results: [{ ...song, kind: "music-video" }, { ...song, trackViewUrl: "https://example.com/x" }, { kind: "song" }] })).toEqual([]);
    expect(parseSearchResults({ results: [] })).toEqual([]);
    expect(parseSearchResults(null)).toEqual([]);
    expect(parseSearchResults({ results: "nope" })).toEqual([]);
  });
});
