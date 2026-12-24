// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { MAX_ABOUT_LENGTH, normalizeProfile, renderAvatar, validateProfile, type Profile } from "./profiles";

const profile: Profile = {
  displayName: "Michelle",
  about: "CS 124 student, always busy",
  avatarType: "google",
  googlePhotoURL: "https://example.com/me.jpg",
  photoData: "",
  emoji: "🌸",
  emojiColor: "#fbcfe8",
  animal: "otter",
};

describe("validateProfile", () => {
  it("trims text and accepts a good profile", () => {
    expect(validateProfile({ ...profile, displayName: "  Michelle  " })).toEqual({ profile });
  });

  it("needs a display name", () => {
    expect(validateProfile({ ...profile, displayName: "  " })).toEqual({ error: "Add a display name." });
  });

  it("rejects an about me that's too long", () => {
    expect(validateProfile({ ...profile, about: "a".repeat(MAX_ABOUT_LENGTH + 1) })).toHaveProperty("error");
  });

  it("needs a photo when the avatar is an uploaded photo", () => {
    expect(validateProfile({ ...profile, avatarType: "photo", photoData: "" })).toEqual({ error: "Choose a photo to upload." });
  });
});

describe("renderAvatar", () => {
  it("shows the Google photo by default", () => {
    expect(renderAvatar(profile, "Michelle", "#38bdf8").querySelector("img")!.src).toBe("https://example.com/me.jpg");
  });

  it("shows the chosen emoji on its color", () => {
    const avatar = renderAvatar({ ...profile, avatarType: "emoji" }, "Michelle", "#38bdf8");
    expect(avatar.textContent).toBe("🌸");
    expect(avatar.querySelector("img")).toBeNull();
  });

  it("falls back to the person's initial without a profile", () => {
    expect(renderAvatar(null, "sam", "#f472b6").textContent).toBe("S");
  });

  it("falls back to the initial if the photo fails to load", () => {
    const avatar = renderAvatar(profile, "Michelle", "#38bdf8");
    avatar.querySelector("img")!.dispatchEvent(new Event("error"));
    expect(avatar.textContent).toBe("M");
  });
});

describe("animal pictures", () => {
  it("shows the chosen animal's drawing in place of a photo or emoji", () => {
    const avatar = renderAvatar({ ...profile, avatarType: "animal", animal: "seal" }, "Michelle", "#38bdf8");
    expect(avatar.querySelector("svg")).not.toBeNull();
    expect(avatar.querySelector("img")).toBeNull();
    expect(avatar.classList.contains("avatar-animal")).toBe(true);
  });

  it("gives each animal its own picture", () => {
    const pictureOf = (animal: Profile["animal"]) => renderAvatar({ ...profile, avatarType: "animal", animal }, "M", "#000").innerHTML;
    const pictures = new Set((["glowy", "puppy", "seal", "otter"] as const).map(pictureOf));
    expect(pictures.size).toBe(4);
  });

  it("fills in an animal for profiles saved before animal pictures existed", () => {
    const { animal: _animal, ...old } = profile;
    expect(normalizeProfile(old).animal).toBe("otter");
    expect(normalizeProfile({ ...old, animal: "puppy" }).animal).toBe("puppy");
    expect(normalizeProfile({ ...old, animal: "dragon" as Profile["animal"] }).animal).toBe("otter");
  });

  it("only accepts a real animal when saving", () => {
    expect(validateProfile({ ...profile, avatarType: "animal", animal: "glowy" })).toHaveProperty("profile");
    expect(validateProfile({ ...profile, avatarType: "animal", animal: "dragon" as Profile["animal"] })).toEqual({ error: "Pick an animal." });
  });
});
