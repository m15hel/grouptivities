import { describe, expect, it } from "vitest";
import { appleLookupId, biggerArtwork, fallbackDetails, parseAppleDetails, parseSpotifyDetails, parseYouTubeDetails, platformLabel } from "./musicDetails";
import { parseMusicLink, type MusicLink } from "./musicLinks";

describe("Spotify's answer", () => {
  it("uses the title and cover picture", () => {
    const details = parseSpotifyDetails({ title: "Never Gonna Give You Up", thumbnail_url: "https://image.example/cover" }, "song");
    expect(details).toEqual({ title: "Never Gonna Give You Up", subtitle: "Song", artwork: "https://image.example/cover" });
  });

  it("gives up on an answer with no title, and ignores a cover that isn't https", () => {
    expect(parseSpotifyDetails({}, "song")).toBeNull();
    expect(parseSpotifyDetails({ title: "A", thumbnail_url: "http://image.example/cover" }, "album")?.artwork).toBeNull();
  });
});

describe("Apple Music's answer", () => {
  it("uses the song and artist, with a bigger cover picture", () => {
    const details = parseAppleDetails({
      results: [{ trackName: "Style", artistName: "Taylor Swift", artworkUrl100: "https://is1.example/art/100x100bb.jpg" }],
    });
    expect(details).toEqual({ title: "Style", subtitle: "Taylor Swift", artwork: "https://is1.example/art/400x400bb.jpg" });
  });

  it("shows an album by its name, and an artist without repeating their name", () => {
    expect(parseAppleDetails({ results: [{ collectionName: "1989", artistName: "Taylor Swift" }] })?.title).toBe("1989");
    expect(parseAppleDetails({ results: [{ artistName: "Taylor Swift" }] })?.subtitle).toBe("");
  });

  it("returns null when nothing was found", () => {
    expect(parseAppleDetails({ results: [] })).toBeNull();
    expect(parseAppleDetails(null)).toBeNull();
  });

  it("asks for the song's own number when one song of an album was picked", () => {
    expect(appleLookupId("https://music.apple.com/us/album/1989/1708308989?i=1708309021")).toBe("1708309021");
    expect(appleLookupId("https://music.apple.com/us/album/1989/1708308989")).toBe("1708308989");
    // Playlists have names like "pl.abc123", which Apple's lookup can't find.
    expect(appleLookupId("https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb")).toBeNull();
  });

  it("only enlarges pictures that follow Apple's size pattern", () => {
    expect(biggerArtwork("https://x/y/100x100bb.png")).toBe("https://x/y/400x400bb.png");
    expect(biggerArtwork("https://x/y/cover.jpg")).toBe("https://x/y/cover.jpg");
  });
});

describe("YouTube's answer", () => {
  it("uses the title, the channel, and the thumbnail without black bars", () => {
    const details = parseYouTubeDetails(
      { title: "Never Gonna Give You Up", author_name: "Rick Astley", thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" },
      "video",
    );
    expect(details).toEqual({
      title: "Never Gonna Give You Up",
      subtitle: "Rick Astley",
      artwork: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    });
  });

  it("falls back to the kind when there's no channel, and gives up with no title", () => {
    expect(parseYouTubeDetails({ title: "A video" }, "video")?.subtitle).toBe("Video");
    expect(parseYouTubeDetails({}, "video")).toBeNull();
  });

  it("is named YouTube on its card", () => {
    expect(platformLabel("youtube")).toBe("YouTube");
  });
});

describe("when a lookup fails", () => {
  it("still gives the card a name", () => {
    const link = parseMusicLink("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M") as MusicLink;
    expect(fallbackDetails(link)).toEqual({ title: "Playlist on Spotify", subtitle: "Playlist", artwork: null });
  });
});
