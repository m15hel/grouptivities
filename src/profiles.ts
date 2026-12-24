// Each person's profile, stored in Firestore and visible to signed-in users:
//   profiles/{uid}   { displayName, about, avatarType, googlePhotoURL, photoData, emoji, emojiColor, animal, updatedAt }

import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type Firestore, type Unsubscribe } from "firebase/firestore";
import type { User } from "firebase/auth";
import { TOY_FACES } from "./toyDrawings";
import { TOY_IDS, type ToyId } from "./toyInfo";

export const MAX_DISPLAY_NAME_LENGTH = 40;
export const MAX_ABOUT_LENGTH = 200;
export const AVATAR_PIXELS = 256;
export const EMOJI_COLORS = ["#bae6fd", "#fbcfe8", "#ddd6fe", "#bfdbfe", "#f5d0fe", "#e0e7ff"];

export type AvatarType = "google" | "photo" | "emoji" | "animal";

/** The soft background color behind each animal's face in a round profile picture. */
const ANIMAL_BACKGROUNDS: Record<ToyId, string> = {
  glowy: "#e4f8d3",
  puppy: "#fdecd2",
  seal: "#e3eefc",
  otter: "#f6e6d8",
};

export interface Profile {
  displayName: string;
  about: string;
  avatarType: AvatarType;
  googlePhotoURL: string;
  /** A small square JPEG as a data URL, only when avatarType is "photo". */
  photoData: string;
  emoji: string;
  emojiColor: string;
  /** Which of the four Squish animals, only when avatarType is "animal". */
  animal: ToyId;
}

export function defaultProfile(user: User): Profile {
  return {
    displayName: (user.displayName || "Someone").slice(0, MAX_DISPLAY_NAME_LENGTH),
    about: "",
    avatarType: "google",
    googlePhotoURL: user.photoURL ?? "",
    photoData: "",
    emoji: "🙂",
    emojiColor: EMOJI_COLORS[0],
    animal: "otter",
  };
}

/** A saved profile with anything missing filled in (profiles saved before animal pictures have no `animal`). */
export function normalizeProfile(data: Partial<Profile>): Profile {
  const animal = TOY_IDS.includes(data.animal as ToyId) ? (data.animal as ToyId) : "otter";
  return { ...(data as Profile), animal };
}

/** Trims the profile's text and returns an error message if something can't be saved. */
export function validateProfile(profile: Profile): { profile: Profile } | { error: string } {
  const displayName = profile.displayName.trim();
  const about = profile.about.trim();
  const emoji = profile.emoji.trim();
  if (!displayName) return { error: "Add a display name." };
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) return { error: `Keep your name under ${MAX_DISPLAY_NAME_LENGTH} characters.` };
  if (about.length > MAX_ABOUT_LENGTH) return { error: `Keep your about me under ${MAX_ABOUT_LENGTH} characters.` };
  if (profile.avatarType === "photo" && !profile.photoData) return { error: "Choose a photo to upload." };
  if (profile.avatarType === "emoji" && !emoji) return { error: "Pick an emoji." };
  if (profile.avatarType === "animal" && !TOY_IDS.includes(profile.animal)) return { error: "Pick an animal." };
  return { profile: { ...profile, displayName, about, emoji } };
}

/** The person's profile, or null if they've never had one saved. */
export async function fetchProfile(db: Firestore, uid: string): Promise<Profile | null> {
  const snapshot = await getDoc(doc(db, "profiles", uid));
  return snapshot.exists() ? normalizeProfile(snapshot.data() as Partial<Profile>) : null;
}

export async function saveProfile(db: Firestore, uid: string, profile: Profile): Promise<void> {
  await setDoc(doc(db, "profiles", uid), { ...profile, updatedAt: serverTimestamp() });
}

/**
 * Makes sure the user has a profile, starting from their Google name and photo,
 * and keeps the Google photo link current. Returns the profile.
 */
export async function ensureProfile(db: Firestore, user: User): Promise<Profile> {
  const existing = await fetchProfile(db, user.uid);
  if (!existing) {
    const created = defaultProfile(user);
    await saveProfile(db, user.uid, created);
    return created;
  }
  const googlePhotoURL = user.photoURL ?? "";
  if (existing.googlePhotoURL !== googlePhotoURL) {
    const updated = { ...existing, googlePhotoURL };
    await saveProfile(db, user.uid, updated);
    return updated;
  }
  return existing;
}

export function watchProfile(db: Firestore, uid: string, onChange: (profile: Profile | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, "profiles", uid),
    (snapshot) => onChange(snapshot.exists() ? normalizeProfile(snapshot.data() as Partial<Profile>) : null),
    () => onChange(null),
  );
}

/**
 * A round avatar: the person's chosen photo or emoji, falling back to their
 * initial on a colored circle if there's no profile or the photo won't load.
 */
export function renderAvatar(profile: Profile | null, fallbackName: string, fallbackColor: string, size = 32): HTMLElement {
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.style.width = avatar.style.height = `${size}px`;
  avatar.style.fontSize = `${Math.round(size * 0.45)}px`;
  const name = profile?.displayName || fallbackName;

  const showInitial = () => {
    avatar.replaceChildren(name.charAt(0).toUpperCase());
    avatar.style.background = fallbackColor;
  };

  const photo = profile?.avatarType === "photo" ? profile.photoData : profile?.avatarType === "google" ? profile.googlePhotoURL : "";
  if (photo) {
    const image = document.createElement("img");
    image.src = photo;
    image.alt = "";
    // Google's photo links can refuse requests that say which site they came from.
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", showInitial);
    avatar.append(image);
  } else if (profile?.avatarType === "animal") {
    const animal = TOY_IDS.includes(profile.animal) ? profile.animal : "otter";
    avatar.classList.add("avatar-animal");
    avatar.style.background = ANIMAL_BACKGROUNDS[animal];
    avatar.innerHTML = TOY_FACES[animal];
  } else if (profile?.avatarType === "emoji" && profile.emoji) {
    avatar.textContent = profile.emoji;
    avatar.style.background = profile.emojiColor;
    avatar.style.fontSize = `${Math.round(size * 0.55)}px`;
  } else {
    showInitial();
  }
  return avatar;
}
