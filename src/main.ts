import "./style.css";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { renderAvailabilityGrid } from "./availabilityGrid";
import { renderBestTimes } from "./bestTimes";
import { createFirestoreScores } from "./leaderboard";
import { createLeaderboardView } from "./leaderboardView";
import { createMemoriesView } from "./memoriesView";
import { createWishlistView } from "./wishlistView";
import { createWrappedView } from "./wrappedView";
import { createChatView } from "./chat";
import { createMusicDock } from "./musicDock";
import { createMusicView } from "./musicView";
import { confirmDialog, noticeDialog } from "./dialog";
import { createCallView, createFirestoreCallApi } from "./callView";
import { createYouTubePlayer } from "./watchPlayer";
import { createFirestoreWatchApi, createWatchView } from "./watchTogether";
import { GROUP_TOUR_STEPS, hasSeenTour, requestTour, startTour, takeTourRequest } from "./tour";
import { handleFunTabToggle, handleGamesTabToggle } from "./funTabSetting";
import { createFirestoreVersus } from "./games/versus";
import { renderCombinedCalendar } from "./combinedCalendar";
import { peekingToys, toySticker } from "./decor";
import { CHECK, CHEVRON_DOWN, CHEVRON_LEFT, CHEVRON_RIGHT, SIDEBAR_ICON } from "./icons";
import { createAssistantView } from "./assistantView";
import { createEventsView } from "./eventsView";
import { renderMemberCalendar, renderMembersOverview } from "./membersView";
import {
  EMOJI_COLORS,
  MAX_ABOUT_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  ensureProfile,
  renderAvatar,
  saveProfile,
  validateProfile,
  watchProfile,
  type AvatarType,
  type Profile,
} from "./profiles";
import {
  MENU_SECTIONS,
  MERGED_SECTIONS,
  THEMES,
  THEME_IDS,
  applySettings,
  buildCustomTheme,
  getSettings,
  loadLocalSettings,
  syncSettingsFromAccount,
  updateSettings,
  type Mode,
  type Settings,
} from "./settings";
import { createCropEditor, loadPhoto } from "./photoCrop";
import { makeSortable } from "./sortable";
import { TOYS, TOY_IDS } from "./toyInfo";
import { clearSettingsReturn, loadLastView, loadSettingsReturn, loadSubTab, rememberSettingsReturn, saveLastView, saveSubTab } from "./navigation";
import { createAutoRefresher } from "./autoRefresh";
import { renderSectionTabs } from "./sectionTabs";
import { createFunView, createGamesView, type FunTab } from "./funView";
import { createSquishyView } from "./squishy";
import { freedEventsMessage, hideFreeTimeNotice, isFreeTimeNoticeHidden, leaveOutFreeTimeEvents } from "./busyJudge";
import { upcomingDays, type BusyBlock } from "./busyTimes";
import { auth, db, isFirebaseConfigured } from "./firebase";
import { fetchGoogleBusyBlocks, getFreshGoogleAccess, getGoogleAccess, signInWithGoogle, type GoogleSignIn } from "./googleCalendar";
import {
  MAX_GROUP_NAME_LENGTH,
  createGroup,
  fetchGroupName,
  fetchMyGroups,
  leaveGroup,
  rememberGroup,
  saveMyBusyTimes,
  validateGroupName,
  watchMembers,
  type GroupMember,
  type MyGroup,
  renameGroup,
  watchGroupName,
} from "./groups";
import { openRenameGroupDialog } from "./renameGroupDialog";
import { createInviteSection } from "./inviteByEmail";
import { acceptInvites, saveInvite } from "./groupInvites";

const DAYS_SHOWN = 7;
// Save two weeks ahead of busy times so a member's data still covers the shown week
// if they signed in a few days before someone else looks.
const DAYS_SAVED = 14;
// And a month back, which is what the Wrapped recap looks at.
const DAYS_SAVED_BACK = 30;

const app = document.querySelector<HTMLDivElement>("#app")!;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/**
 * Reads the signed-in user's events from the past month and the next two weeks, saves them to this group,
 * and refreshes them in every other group the user is in.
 * Events the AI is confident are free time (a "Break") are left out, and are returned so the person can be told.
 */
async function saveCalendarToGroup(
  firestore: Firestore,
  groupId: string,
  groupName: string,
  { user, accessToken }: GoogleSignIn,
): Promise<{ freed: BusyBlock[] }> {
  const [today] = upcomingDays(new Date(), 1);
  const from = new Date(today);
  from.setDate(from.getDate() - DAYS_SAVED_BACK);
  const to = new Date(today);
  to.setDate(to.getDate() + DAYS_SAVED);
  const { busy, freed } = await leaveOutFreeTimeEvents(await fetchGoogleBusyBlocks(accessToken, user.uid, from, to));
  // Free-time events are saved too, marked, so they can still show on the person's own calendar page.
  const saved = [...busy, ...freed.map((block) => ({ ...block, free: true }))];
  await saveMyBusyTimes(firestore, groupId, user, saved, from);
  await rememberGroup(firestore, user.uid, groupId, groupName);
  await ensureProfile(firestore, user);
  const otherGroups = (await fetchMyGroups(firestore, user.uid)).filter((group) => group.id !== groupId);
  // A group that can't be updated shouldn't stop the one the user is looking at.
  await Promise.allSettled(otherGroups.map((group) => saveMyBusyTimes(firestore, group.id, user, saved, from)));
  return { freed };
}

// Each member's color, used for their chip and their blocks in the combined calendar.
const MEMBER_COLORS = ["#38bdf8", "#f472b6", "#a78bfa", "#60a5fa", "#e879f9", "#c4b5fd"];

function memberColor(index: number): string {
  return MEMBER_COLORS[index % MEMBER_COLORS.length];
}

type GroupView = "combined" | "create" | "chat" | "connect" | "games" | "fun" | "members";
/** The views listed in the sidebar menu; "members" is reached from the Group members section instead. */
type MenuView = Exclude<GroupView, "members">;

const VIEW_LABELS: Record<MenuView, string> = {
  combined: "Combined Calendar",
  create: "Create an Event",
  chat: "Chat",
  connect: "Connect",
  games: "Games",
  fun: "Fun",
};

// Each view's highlight color in the sidebar menu.
const VIEW_COLORS: Record<MenuView, string> = {
  combined: "#8b5cf6",
  create: "#db2777",
  chat: "#6366f1",
  connect: "#0d9488",
  games: "#f59e0b",
  fun: "#a78bfa",
};

/** The tabs inside the sections that hold more than one view; the first is the one shown by default. */
const SECTION_TABS = {
  combined: [
    { id: "heatmap", label: "Heatmap" },
    { id: "calendar", label: "Combined calendar" },
    { id: "best", label: "Best times" },
  ],
  create: [
    { id: "events", label: "Events" },
    { id: "wishlist", label: "Wishlist" },
  ],
  chat: [
    { id: "group", label: "Chat" },
    { id: "ai", label: "AI chat" },
  ],
  connect: [
    { id: "call", label: "Call" },
    { id: "watch", label: "Watch together" },
  ],
} as const;

type SectionWithTabs = keyof typeof SECTION_TABS;

/** A member's chip in the sidebar: their avatar and name. Clicking it opens their page. */
function renderMemberChip(name: string, profile: Profile | null, color: string, onOpen: () => void): HTMLElement {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.setAttribute("aria-label", `See ${name}'s profile and calendar`);
  const text = document.createElement("span");
  const nameLabel = document.createElement("span");
  nameLabel.className = "chip-name";
  nameLabel.textContent = name;
  const detail = document.createElement("span");
  detail.className = "chip-detail";
  detail.textContent = profile?.about || "Google Calendar added";
  text.append(nameLabel, detail);
  chip.append(renderAvatar(profile, name, color, 30), text);
  chip.addEventListener("click", onOpen);
  return chip;
}

/** Asks before leaving, since it removes the user's calendar from the group. */
function confirmLeave(groupName: string): Promise<boolean> {
  return confirmDialog({
    title: `Leave "${groupName}"?`,
    message: "Your calendar will be removed from this group.",
    confirmLabel: "Leave group",
    danger: true,
  });
}

function showSetupError(): void {
  app.innerHTML = `
    <main>
      <h1 class="hero app-name">Grouptivities</h1>
      <p class="status error">Firebase isn't set up yet. Copy .env.example to .env and fill it in (see README).</p>
    </main>
  `;
}

const NEW_GROUP_LINK = "?new";
const SETTINGS_LINK = "?settings";

const SIDEBAR_HIDDEN_KEY = "busy.sidebarHidden";
const BACK_TO_GROUPS = `<p class="back"><a class="back-link" href="./">${CHEVRON_LEFT}Your groups</a></p>`;

/** The first screen: the signed-in user's groups, with a button to start a new one. */
function showHomePage(firestore: Firestore): void {
  clearSettingsReturn();
  app.innerHTML = `
    <a id="profile-link" class="profile-link" href="${SETTINGS_LINK}" title="Settings" hidden></a>
    <main class="home">
      <header class="home-hero">
        <h1 class="app-name home-title">Grouptivities</h1>
        <p class="home-tagline">Pick a time without the endless group-chat back-and-forth.</p>
      </header>
      <section class="panel home-groups">
        <div class="panel-head">
          <h2>Your groups</h2>
          <a class="button" href="${NEW_GROUP_LINK}">+ New group</a>
        </div>
        <p id="my-groups-status" class="status" role="status">Loading…</p>
        <ul id="my-groups-list" class="group-list"></ul>
        <button id="home-sign-in" type="button" hidden>Sign in with Google</button>
      </section>
      <footer class="home-footer"><a href="/privacy.html">Privacy policy</a></footer>
    </main>
  `;
  // Plush stickers, unless the person turned decorations off in Settings.
  if (getSettings().calendarToys) {
    document.querySelector(".home-hero")!.append(toySticker("otter", "sticker-title-left"), toySticker("glowy", "sticker-title"));
    const card = document.querySelector(".home-groups")!;
    card.append(toySticker("seal", "sticker-card-top"), toySticker("puppy", "sticker-card-corner"));
  }

  const status = document.querySelector<HTMLParagraphElement>("#my-groups-status")!;
  const signInButton = document.querySelector<HTMLButtonElement>("#home-sign-in")!;

  const profileLink = document.querySelector<HTMLAnchorElement>("#profile-link")!;

  onAuthStateChanged(auth!, (user) => {
    signInButton.hidden = user !== null;
    // Shows up once the profile has loaded, as the person's avatar and name.
    profileLink.hidden = true;
    if (user) {
      void showMyGroups(firestore, user);
      void ensureProfile(firestore, user).then((profile) => {
        const name = document.createElement("span");
        name.textContent = profile.displayName;
        profileLink.replaceChildren(renderAvatar(profile, profile.displayName, memberColor(0), 28), name);
        profileLink.setAttribute("aria-label", `${profile.displayName}: settings`);
        profileLink.hidden = false;
      });
    } else {
      status.textContent = "Sign in to see your groups, or start a new one.";
    }
  });

  signInButton.addEventListener("click", async () => {
    signInButton.disabled = true;
    status.classList.remove("error");
    status.textContent = "Signing in…";
    try {
      await signInWithGoogle(auth!);
    } catch (error) {
      status.textContent = errorMessage(error);
      status.classList.add("error");
    } finally {
      signInButton.disabled = false;
    }
  });
}

/** Lists the signed-in user's groups on the home page, each with a Leave button. */
async function showMyGroups(firestore: Firestore, user: User): Promise<void> {
  const status = document.querySelector<HTMLParagraphElement>("#my-groups-status")!;
  const list = document.querySelector<HTMLUListElement>("#my-groups-list")!;
  status.classList.remove("error");
  status.textContent = "Loading your groups…";
  const showEmptyMessage = () => {
    if (list.children.length > 0) return;
    status.textContent = "You're not in any groups yet. Start one with + New group.";
  };
  try {
    // Groups someone invited this address to join the list first. If that fails, the rest still shows.
    await acceptInvites(firestore, user).catch(() => undefined);
    const groups = await fetchMyGroups(firestore, user.uid);
    status.textContent = "";
    list.replaceChildren(
      ...groups.map((group, index) => {
        const item = document.createElement("li");
        const dot = document.createElement("span");
        dot.className = "group-dot";
        dot.style.background = memberColor(index);
        const link = document.createElement("a");
        link.href = `?group=${encodeURIComponent(group.id)}`;
        const groupName = document.createElement("span");
        groupName.textContent = group.name;
        const arrow = document.createElement("span");
        arrow.className = "group-arrow";
        arrow.innerHTML = CHEVRON_RIGHT;
        link.append(groupName, arrow);
        const leaveButton = document.createElement("button");
        leaveButton.type = "button";
        leaveButton.className = "link";
        leaveButton.textContent = "Leave";
        leaveButton.setAttribute("aria-label", `Leave ${group.name}`);
        leaveButton.addEventListener("click", async () => {
          if (!(await confirmLeave(group.name))) return;
          leaveButton.disabled = true;
          leaveButton.textContent = "Leaving…";
          try {
            await leaveGroup(firestore, user.uid, group.id);
            item.remove();
            showEmptyMessage();
          } catch (error) {
            status.textContent = `Couldn't leave "${group.name}". ${errorMessage(error)}`;
            status.classList.add("error");
            leaveButton.disabled = false;
            leaveButton.textContent = "Leave";
          }
        });
        item.append(dot, link, leaveButton);
        return item;
      }),
    );
    showEmptyMessage();
  } catch (error) {
    status.textContent = `Couldn't load your groups. ${errorMessage(error)}`;
    status.classList.add("error");
  }
}

/** Settings: the person's profile (name, about me, picture) and how the app looks for them. */
function showSettingsPage(firestore: Firestore): void {
  app.innerHTML = `
    <main>
      ${BACK_TO_GROUPS}
      <h1 class="hero">Settings</h1>
      <section id="appearance" class="panel settings-section">
        <h2>Appearance</h2>
        <p class="setting-label">Color theme</p>
        <div class="theme-choices" role="radiogroup" aria-label="Color theme"></div>
        <p class="setting-label">Mode</p>
        <div class="segmented mode-choices" role="radiogroup" aria-label="Light or dark mode"></div>
        <p class="setting-label">Highlight color</p>
        <div class="highlight-choices" role="radiogroup" aria-label="Highlight color"></div>
        <label class="toggle"><input id="toggle-toys" type="checkbox" /> Plush toy decorations</label>
        <label class="toggle"><input id="toggle-squish" type="checkbox" /> Fun tab (Squish, music, leaderboard, Wrapped, and memories)</label>
        <label class="toggle"><input id="toggle-games" type="checkbox" /> Games tab (basketball, karts, Squish Room, and Gulp)</label>
        <p id="appearance-status" class="status" role="status"></p>
      </section>
      <h2 class="section-title">Profile</h2>
      <p class="subtitle">People in your groups see this when they click your name.</p>
      <form id="profile-form" class="panel profile-form" hidden>
        <div class="profile-preview"></div>
        <fieldset class="avatar-choice">
          <legend>Picture</legend>
          <div class="avatar-tabs">
            <label><input type="radio" name="avatar-type" value="google" /> Google photo</label>
            <label><input type="radio" name="avatar-type" value="photo" /> Upload a photo</label>
            <label><input type="radio" name="avatar-type" value="emoji" /> Emoji</label>
            <label><input type="radio" name="avatar-type" value="animal" /> Animal</label>
          </div>
        </fieldset>
        <div class="avatar-option" data-type="photo">
          <label class="photo-drop" for="photo-file">
            <svg class="photo-drop-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 16V5m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="photo-drop-title">Choose a photo</span>
            <span class="photo-drop-hint">or drop one here. We'll crop it to a square.</span>
          </label>
          <input id="photo-file" class="photo-file" type="file" accept="image/*" />
        </div>
        <div class="avatar-option" data-type="emoji">
          <div class="row">
            <input id="emoji" type="text" maxlength="8" aria-label="Emoji" class="emoji-input" />
            <div class="emoji-colors" role="radiogroup" aria-label="Background color"></div>
          </div>
        </div>
        <div class="avatar-option" data-type="animal">
          <div class="animal-choices" role="radiogroup" aria-label="Animal"></div>
        </div>
        <label for="display-name">Display name</label>
        <input id="display-name" type="text" maxlength="${MAX_DISPLAY_NAME_LENGTH}" autocomplete="off" />
        <label for="about">About me</label>
        <textarea id="about" maxlength="${MAX_ABOUT_LENGTH}" rows="3" placeholder="e.g. CS 124 student, free most evenings"></textarea>
        <p class="char-count"></p>
        <div class="row">
          <button type="submit">Save profile</button>
        </div>
        <p id="status" class="status" role="status"></p>
      </form>
      <p id="profile-message" class="status">Loading…</p>
      <h2 class="section-title">Invite someone</h2>
      <div id="invite-slot"></div>
      <h2 class="section-title">Help</h2>
      <section class="panel settings-section">
        <p id="tour-help" class="setting-label">A short guide that points at the buttons on your group page.</p>
        <button id="show-tour" type="button" class="secondary">How this works</button>
      </section>
    </main>
  `;
  // Opened from a group? Then "back" returns to that group and the section that was open.
  const cameFrom = loadSettingsReturn(location.origin);
  if (cameFrom) {
    const backLink = document.querySelector<HTMLAnchorElement>(".back-link")!;
    backLink.href = cameFrom.href;
    backLink.lastChild!.textContent = cameFrom.label;
  }
  // The guide points at a group page's buttons, so it needs a group to go back to.
  const tourButton = document.querySelector<HTMLButtonElement>("#show-tour")!;
  if (cameFrom) {
    tourButton.addEventListener("click", () => {
      requestTour();
      location.assign(cameFrom.href);
    });
  } else {
    tourButton.hidden = true;
    document.querySelector("#tour-help")!.textContent = "To see the guide, open one of your groups, then choose Settings there.";
  }
  const invite = createInviteSection({
    appUrl: new URL("./", location.href).href,
    openTab: (url) => void window.open(url, "_blank", "noopener"),
    addInvite: async (email, group) => {
      if (!user) throw new Error("Not signed in");
      await saveInvite(firestore, email, group, user.uid);
    },
    currentGroupId: cameFrom ? new URL(cameFrom.href, location.href).searchParams.get("group") : null,
  });
  document.querySelector("#invite-slot")!.append(invite.element);
  const form = document.querySelector<HTMLFormElement>("#profile-form")!;
  const message = document.querySelector<HTMLParagraphElement>("#profile-message")!;
  const preview = form.querySelector<HTMLDivElement>(".profile-preview")!;
  const nameInput = form.querySelector<HTMLInputElement>("#display-name")!;
  const aboutInput = form.querySelector<HTMLTextAreaElement>("#about")!;
  const charCount = form.querySelector<HTMLParagraphElement>(".char-count")!;
  const fileInput = form.querySelector<HTMLInputElement>("#photo-file")!;
  const photoDrop = form.querySelector<HTMLLabelElement>(".photo-drop")!;
  // After a photo is chosen, this lets the person move and zoom it to pick the crop.
  const cropEditor = createCropEditor();
  form.querySelector(".avatar-option[data-type=photo]")!.append(cropEditor.element);
  const photoDropTitle = form.querySelector<HTMLSpanElement>(".photo-drop-title")!;
  const photoDropHint = form.querySelector<HTMLSpanElement>(".photo-drop-hint")!;
  const emojiInput = form.querySelector<HTMLInputElement>("#emoji")!;
  const colorChoices = form.querySelector<HTMLDivElement>(".emoji-colors")!;
  const animalChoices = form.querySelector<HTMLDivElement>(".animal-choices")!;
  const status = form.querySelector<HTMLParagraphElement>("#status")!;
  const saveButton = form.querySelector<HTMLButtonElement>("button[type=submit]")!;

  let user: User | null = null;
  let draft: Profile | null = null;

  // Appearance: every change applies right away and is saved without a Save button.
  const themeChoices = document.querySelector<HTMLDivElement>(".theme-choices")!;
  const modeChoices = document.querySelector<HTMLDivElement>(".mode-choices")!;
  const highlightChoices = document.querySelector<HTMLDivElement>(".highlight-choices")!;
  const toysToggle = document.querySelector<HTMLInputElement>("#toggle-toys")!;
  const squishToggle = document.querySelector<HTMLInputElement>("#toggle-squish")!;
  const gamesToggle = document.querySelector<HTMLInputElement>("#toggle-games")!;
  const appearanceStatus = document.querySelector<HTMLParagraphElement>("#appearance-status")!;
  const modeLabels: Record<Mode, string> = { system: "System", light: "Light", dark: "Dark" };

  async function changeSettings(changes: Partial<Settings>): Promise<void> {
    const updated = { ...getSettings(), ...changes };
    renderAppearance(updated);
    try {
      await updateSettings(updated, firestore, user?.uid);
      appearanceStatus.textContent = user ? "Saved to your account." : "Saved in this browser.";
      appearanceStatus.classList.remove("error");
    } catch (error) {
      appearanceStatus.textContent = `Applied here, but couldn't save to your account. ${errorMessage(error)}`;
      appearanceStatus.classList.add("error");
    }
  }

  /** The "Custom" tile: a color picker that builds a theme from any color. */
  function renderCustomThemeChoice(settings: Settings): HTMLElement {
    const choice = document.createElement("label");
    choice.className = "theme-choice custom-theme";
    choice.setAttribute("aria-checked", String(settings.theme === "custom"));
    const preview = document.createElement("span");
    preview.className = "theme-preview";
    const showPreview = (color: string) => {
      preview.style.background = `linear-gradient(135deg, ${buildCustomTheme(color).gradient.join(", ")})`;
    };
    showPreview(settings.customColor);
    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = settings.customColor;
    picker.className = "custom-color-input";
    picker.setAttribute("aria-label", "Pick your own theme color");
    // Preview live while dragging; save once a color is chosen.
    picker.addEventListener("input", () => {
      showPreview(picker.value);
      applySettings({ ...getSettings(), theme: "custom", customColor: picker.value });
    });
    picker.addEventListener("change", () => void changeSettings({ theme: "custom", customColor: picker.value }));
    choice.addEventListener("click", (event) => {
      // Clicking the tile (not the picker itself) switches to the saved custom color.
      if (event.target !== picker && getSettings().theme !== "custom") void changeSettings({ theme: "custom" });
    });
    const label = document.createElement("span");
    label.className = "custom-theme-label";
    label.append("Custom", picker);
    choice.append(preview, label);
    return choice;
  }

  /** Colors to pick the highlight from, plus "Match theme" and a picker for any color. */
  const HIGHLIGHT_COLORS = ["#ec4899", "#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6"];

  function renderHighlightChoices(settings: Settings): HTMLElement[] {
    const matchTheme = document.createElement("button");
    matchTheme.type = "button";
    matchTheme.className = "secondary small segment highlight-match";
    matchTheme.setAttribute("role", "radio");
    matchTheme.setAttribute("aria-checked", String(settings.highlightColor === ""));
    matchTheme.textContent = "Match theme";
    matchTheme.addEventListener("click", () => void changeSettings({ highlightColor: "" }));

    const swatches = HIGHLIGHT_COLORS.map((color) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "color-swatch";
      swatch.style.background = color;
      swatch.setAttribute("role", "radio");
      swatch.setAttribute("aria-label", `Highlight color ${color}`);
      swatch.setAttribute("aria-checked", String(settings.highlightColor === color));
      swatch.addEventListener("click", () => void changeSettings({ highlightColor: color }));
      return swatch;
    });

    // Any other color: preview live while dragging, save once one is chosen.
    const picker = document.createElement("input");
    picker.type = "color";
    picker.className = "highlight-picker";
    picker.value = settings.highlightColor || "#8b5cf6";
    picker.setAttribute("aria-label", "Pick your own highlight color");
    const isOwnColor = settings.highlightColor !== "" && !HIGHLIGHT_COLORS.includes(settings.highlightColor);
    picker.setAttribute("aria-checked", String(isOwnColor));
    picker.addEventListener("input", () => applySettings({ ...getSettings(), highlightColor: picker.value }));
    picker.addEventListener("change", () => void changeSettings({ highlightColor: picker.value }));
    return [matchTheme, ...swatches, picker];
  }

  function renderAppearance(settings: Settings): void {
    highlightChoices.replaceChildren(...renderHighlightChoices(settings));
    themeChoices.replaceChildren(
      ...THEME_IDS.map((id) => {
        const theme = THEMES[id];
        const choice = document.createElement("button");
        choice.type = "button";
        choice.className = "theme-choice";
        choice.setAttribute("role", "radio");
        choice.setAttribute("aria-checked", String(id === settings.theme));
        const preview = document.createElement("span");
        preview.className = "theme-preview";
        preview.style.background = `linear-gradient(135deg, ${theme.gradient.join(", ")})`;
        choice.append(preview, theme.label);
        choice.addEventListener("click", () => void changeSettings({ theme: id }));
        return choice;
      }),
      renderCustomThemeChoice(settings),
    );
    modeChoices.replaceChildren(
      ...(Object.keys(modeLabels) as Mode[]).map((mode) => {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.className = "secondary small segment";
        choice.setAttribute("role", "radio");
        choice.setAttribute("aria-checked", String(mode === settings.mode));
        choice.textContent = modeLabels[mode];
        choice.addEventListener("click", () => void changeSettings({ mode }));
        return choice;
      }),
    );
    toysToggle.checked = settings.calendarToys;
    squishToggle.checked = settings.squishTab;
    gamesToggle.checked = settings.gamesTab;
  }
  toysToggle.addEventListener("change", () => void changeSettings({ calendarToys: toysToggle.checked }));
  squishToggle.addEventListener("change", () => void handleFunTabToggle(squishToggle, (squishTab) => changeSettings({ squishTab })));
  gamesToggle.addEventListener("change", () => void handleGamesTabToggle(gamesToggle, (gamesTab) => changeSettings({ gamesTab })));
  renderAppearance(getSettings());

  function showStatus(text: string, isError = false): void {
    status.textContent = text;
    status.classList.toggle("error", isError);
  }

  function refresh(): void {
    if (!draft) return;
    preview.replaceChildren(renderAvatar(draft, draft.displayName || "?", memberColor(0), 96));
    for (const option of form.querySelectorAll<HTMLElement>(".avatar-option")) {
      option.hidden = option.dataset.type !== draft.avatarType;
    }
    for (const swatch of colorChoices.querySelectorAll<HTMLButtonElement>("button")) {
      swatch.setAttribute("aria-checked", String(swatch.dataset.color === draft.emojiColor));
    }
    for (const choice of animalChoices.querySelectorAll<HTMLButtonElement>("button")) {
      choice.setAttribute("aria-checked", String(choice.dataset.animal === draft.animal));
    }
    photoDropTitle.textContent = draft.photoData ? "Change your photo" : "Choose a photo";
    photoDropHint.textContent = draft.photoData ? "Click here or drop a new one." : "or drop one here. We'll crop it to a square.";
    charCount.textContent = `${aboutInput.value.length} / ${MAX_ABOUT_LENGTH}`;
  }

  colorChoices.append(
    ...EMOJI_COLORS.map((color) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "color-swatch";
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.setAttribute("role", "radio");
      swatch.setAttribute("aria-label", `Color ${color}`);
      swatch.addEventListener("click", () => {
        if (draft) draft.emojiColor = color;
        refresh();
      });
      return swatch;
    }),
  );

  // One round picture for each animal; the chosen one is outlined.
  animalChoices.append(
    ...TOY_IDS.map((toy) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "animal-choice";
      choice.dataset.animal = toy;
      choice.setAttribute("role", "radio");
      choice.setAttribute("aria-label", TOYS[toy].label);
      choice.title = TOYS[toy].label;
      const picture: Profile = {
        displayName: TOYS[toy].label,
        about: "",
        avatarType: "animal",
        googlePhotoURL: "",
        photoData: "",
        emoji: "",
        emojiColor: "",
        animal: toy,
      };
      const name = document.createElement("span");
      name.textContent = TOYS[toy].label;
      choice.append(renderAvatar(picture, TOYS[toy].label, "#cbd5e1", 72), name);
      choice.addEventListener("click", () => {
        if (draft) draft.animal = toy;
        refresh();
      });
      return choice;
    }),
  );

  for (const radio of form.querySelectorAll<HTMLInputElement>("input[name=avatar-type]")) {
    radio.addEventListener("change", () => {
      if (draft) draft.avatarType = radio.value as AvatarType;
      refresh();
    });
  }
  nameInput.addEventListener("input", () => {
    if (draft) draft.displayName = nameInput.value;
    refresh();
  });
  aboutInput.addEventListener("input", () => {
    if (draft) draft.about = aboutInput.value;
    refresh();
  });
  emojiInput.addEventListener("input", () => {
    if (draft) draft.emoji = emojiInput.value;
    refresh();
  });
  // Dropping a photo on the box works the same as choosing one.
  for (const type of ["dragenter", "dragover"]) {
    photoDrop.addEventListener(type, (event) => {
      event.preventDefault();
      photoDrop.classList.add("dragging");
    });
  }
  photoDrop.addEventListener("dragleave", () => photoDrop.classList.remove("dragging"));
  photoDrop.addEventListener("drop", (event) => {
    event.preventDefault();
    photoDrop.classList.remove("dragging");
    const dropped = event.dataTransfer?.files;
    if (!dropped || dropped.length === 0) return;
    fileInput.files = dropped;
    fileInput.dispatchEvent(new Event("change"));
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file || !draft) return;
    if (file.size > 15 * 1024 * 1024) {
      showStatus("That photo is too big. Choose one under 15 MB.", true);
      return;
    }
    showStatus("Preparing your photo…");
    try {
      const photo = await loadPhoto(file);
      // The picture at the top follows the crop as it's moved and zoomed.
      cropEditor.open(photo, (dataUrl) => {
        if (!draft) return;
        draft.photoData = dataUrl;
        refresh();
      });
      showStatus("");
    } catch (error) {
      showStatus(errorMessage(error), true);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!user || !draft) return;
    const validated = validateProfile(draft);
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    saveButton.disabled = true;
    showStatus("Saving…");
    try {
      await saveProfile(firestore, user.uid, validated.profile);
      draft = validated.profile;
      showStatus("Saved! Your groups will see the update right away.");
    } catch (error) {
      showStatus(`Couldn't save your profile. ${errorMessage(error)}`, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  onAuthStateChanged(auth!, async (signedIn) => {
    user = signedIn;
    if (signedIn) void invite.showGroups(() => fetchMyGroups(firestore, signedIn.uid));
    else invite.showSignedOut();
    if (!signedIn) {
      form.hidden = true;
      message.hidden = false;
      message.innerHTML = `Sign in from <a href="./">your groups</a> to edit your profile and save these settings to your account.`;
      return;
    }
    try {
      renderAppearance(await syncSettingsFromAccount(firestore, signedIn.uid));
    } catch {
      // Keep the settings from this browser if the account copy can't be read.
    }
    try {
      draft = { ...(await ensureProfile(firestore, signedIn)) };
    } catch (error) {
      message.textContent = `Couldn't load your profile. ${errorMessage(error)}`;
      message.classList.add("error");
      return;
    }
    nameInput.value = draft.displayName;
    aboutInput.value = draft.about;
    emojiInput.value = draft.emoji;
    form.querySelector<HTMLInputElement>(`input[value=${draft.avatarType}]`)!.checked = true;
    message.hidden = true;
    form.hidden = false;
    refresh();
  });
}

/** The "name a group" page: creates the group, adds the creator's calendar, and opens it. */
function showNewGroupPage(firestore: Firestore): void {
  app.innerHTML = `
    <main>
      ${BACK_TO_GROUPS}
      <h1 class="hero">Name your group</h1>
      <p class="subtitle">You'll sign in with Google, then get an invite link to share. Everyone in a group can see each other's event names and times.</p>
      <form id="create-group" class="panel">
        <label for="group-name">Group name</label>
        <div class="row">
          <input id="group-name" type="text" maxlength="${MAX_GROUP_NAME_LENGTH}" placeholder="e.g. Study group" autocomplete="off" />
          <button type="submit">Create group</button>
        </div>
        <p id="status" class="status" role="status"></p>
      </form>
    </main>
  `;
  const form = document.querySelector<HTMLFormElement>("#create-group")!;
  const nameInput = document.querySelector<HTMLInputElement>("#group-name")!;
  const submitButton = form.querySelector<HTMLButtonElement>("button")!;
  const status = document.querySelector<HTMLParagraphElement>("#status")!;
  nameInput.focus();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const validated = validateGroupName(nameInput.value);
    if ("error" in validated) {
      status.textContent = validated.error;
      status.classList.add("error");
      return;
    }
    submitButton.disabled = true;
    status.classList.remove("error");
    status.textContent = "Signing in…";
    try {
      const signIn = await signInWithGoogle(auth!);
      status.textContent = "Creating your group…";
      const groupId = await createGroup(firestore, validated.name, signIn.user);
      status.textContent = "Adding your calendar…";
      await saveCalendarToGroup(firestore, groupId, validated.name, signIn);
      location.search = `?group=${groupId}`;
    } catch (error) {
      status.textContent = errorMessage(error);
      status.classList.add("error");
      submitButton.disabled = false;
    }
  });
}

/**
 * Clicking the group name opens a menu of the person's groups, so they can jump
 * between them, plus links to start a new group or go back to all groups.
 */
function setUpGroupSwitcher(
  firestore: Firestore,
  currentGroupId: string,
  /** What "Rename group" should do, or null if this person can't rename the group. */
  renameAction: () => (() => void) | null,
): void {
  const button = document.querySelector<HTMLButtonElement>("#group-title")!;
  const menu = document.querySelector<HTMLDivElement>("#group-menu")!;

  const close = () => {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
  };

  const menuLink = (text: string, href: string, className = "group-menu-item") => {
    const link = document.createElement("a");
    link.className = className;
    link.href = href;
    link.setAttribute("role", "menuitem");
    link.textContent = text;
    return link;
  };

  /** The "Rename group" choice, for people who can use it. */
  function renameItems(): HTMLElement[] {
    const rename = renameAction();
    if (!rename) return [];
    const item = document.createElement("button");
    item.type = "button";
    item.className = "group-menu-item secondary-item";
    item.setAttribute("role", "menuitem");
    item.textContent = "Rename group";
    item.addEventListener("click", () => {
      close();
      // The dialog hands the focus back here when it closes, since the menu item is gone by then.
      button.focus();
      rename();
    });
    return [item];
  }

  async function open(): Promise<void> {
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const note = document.createElement("p");
    note.className = "group-menu-note";
    note.textContent = "Loading your groups…";
    menu.replaceChildren(note);
    const user = auth!.currentUser;
    let groups: MyGroup[] = [];
    try {
      groups = user ? await fetchMyGroups(firestore, user.uid) : [];
    } catch {
      note.textContent = "Couldn't load your groups.";
      return;
    }
    if (menu.hidden) return;
    const items = groups.map((group, index) => {
      const item = menuLink(group.name, `?group=${encodeURIComponent(group.id)}`);
      const dot = document.createElement("span");
      dot.className = "group-dot";
      dot.style.background = memberColor(index);
      item.prepend(dot);
      if (group.id === currentGroupId) {
        item.setAttribute("aria-current", "page");
        item.insertAdjacentHTML("beforeend", `<span class="group-menu-check">${CHECK}</span>`);
      }
      return item;
    });
    if (items.length === 0) note.textContent = "You're not in any other groups yet.";
    const divider = document.createElement("hr");
    menu.replaceChildren(
      ...(items.length ? items : [note]),
      divider,
      ...renameItems(),
      menuLink("+ New group", NEW_GROUP_LINK, "group-menu-item secondary-item"),
      menuLink("All groups", "./", "group-menu-item secondary-item"),
    );
    menu.querySelector<HTMLElement>(".group-menu-item")?.focus();
  }

  button.addEventListener("click", () => {
    if (menu.hidden) void open();
    else close();
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !(event.target as Element).closest(".group-switcher")) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      close();
      button.focus();
    }
  });
}

async function showGroupPage(firestore: Firestore, groupId: string): Promise<void> {
  app.innerHTML = `<main><p class="status">Loading group…</p></main>`;
  let foundName: string | null;
  try {
    foundName = await fetchGroupName(firestore, groupId);
  } catch (error) {
    app.innerHTML = `<main><p class="status error"></p></main>`;
    app.querySelector(".status")!.textContent = `Couldn't load this group. ${errorMessage(error)}`;
    return;
  }
  if (foundName === null) {
    app.innerHTML = `
      <main>
        <h1 class="hero">Group not found</h1>
        <p class="subtitle">This group link doesn't work. Check that you copied the whole link, or <a href="${NEW_GROUP_LINK}">start a new group</a>.</p>
      </main>
    `;
    return;
  }

  app.innerHTML = `
    <div class="group-layout">
      <button id="show-sidebar" type="button" class="sidebar-toggle floating" aria-label="Show sidebar" title="Show sidebar">
        ${SIDEBAR_ICON}
      </button>
      <aside class="sidebar">
        <div class="sidebar-top">
          ${BACK_TO_GROUPS}
          <button id="hide-sidebar" type="button" class="sidebar-toggle" aria-label="Hide sidebar" title="Hide sidebar">
            ${SIDEBAR_ICON}
          </button>
        </div>
        <div class="group-switcher">
          <h1 class="sidebar-title">
            <button id="group-title" type="button" class="group-switcher-button" aria-haspopup="menu" aria-expanded="false">
              <span class="group-switcher-name"></span>${CHEVRON_DOWN}
            </button>
          </h1>
          <div id="group-menu" class="group-menu" role="menu" hidden></div>
        </div>
        <nav id="view-nav" class="side-nav" aria-label="Group views"></nav>
        <div class="members-section">
          <button id="members-heading" type="button" class="members-heading">Group members</button>
          <div id="members" class="members"></div>
        </div>
        <div class="sidebar-actions">
          <button id="add-calendar" type="button">Add my calendar</button>
          <button id="copy-link" type="button" class="secondary">Copy invite link</button>
          <a class="secondary sidebar-link" href="${SETTINGS_LINK}">Settings</a>
          <div class="row">
            <button id="leave-group" type="button" class="link" hidden>Leave group</button>
            <button id="sign-out" type="button" class="link" hidden>Sign out</button>
          </div>
          <p id="status" class="status" role="status"></p>
        </div>
      </aside>
      <main id="grid-container" class="group-main"></main>
    </div>
  `;
  let groupName = foundName;
  // Settings is its own page; note where it was opened from so its back link returns here.
  document.querySelector(`.sidebar-actions a[href="${SETTINGS_LINK}"]`)!.addEventListener("click", () => {
    rememberSettingsReturn(location.href, groupName);
  });
  function showGroupName(name: string): void {
    groupName = name;
    document.title = `${name} · Grouptivities`;
    document.querySelector("#group-title .group-switcher-name")!.textContent = `Group: ${name}`;
  }
  showGroupName(groupName);
  watchGroupName(firestore, groupId, showGroupName);
  let canRename = false;
  setUpGroupSwitcher(firestore, groupId, () => {
    if (!canRename) return null;
    return () =>
      void openRenameGroupDialog(groupName, async (name) => {
        await renameGroup(firestore, groupId, name);
        showStatus(`Group renamed to "${name}".`);
      });
  });
  // The plush toys peek over the "Update my calendar" button, unless turned off in Settings.
  if (getSettings().calendarToys) document.querySelector("#add-calendar")!.before(peekingToys());

  const copyButton = document.querySelector<HTMLButtonElement>("#copy-link")!;
  const addButton = document.querySelector<HTMLButtonElement>("#add-calendar")!;
  const signOutButton = document.querySelector<HTMLButtonElement>("#sign-out")!;
  const leaveButton = document.querySelector<HTMLButtonElement>("#leave-group")!;
  const status = document.querySelector<HTMLParagraphElement>("#status")!;
  const membersList = document.querySelector<HTMLDivElement>("#members")!;
  const gridContainer = document.querySelector<HTMLElement>("#grid-container")!;
  const viewNav = document.querySelector<HTMLElement>("#view-nav")!;
  const layout = document.querySelector<HTMLDivElement>(".group-layout")!;

  // Hiding the sidebar gives the selected view the whole screen; remember the choice in this browser.
  function setSidebarHidden(hidden: boolean): void {
    layout.classList.toggle("sidebar-hidden", hidden);
    try {
      localStorage.setItem(SIDEBAR_HIDDEN_KEY, String(hidden));
    } catch {
      // Not being able to remember this is fine; it just resets next visit.
    }
  }
  let startHidden = false;
  try {
    startHidden = localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "true";
  } catch {
    startHidden = false;
  }
  setSidebarHidden(startHidden);
  document.querySelector("#hide-sidebar")!.addEventListener("click", () => setSidebarHidden(true));
  document.querySelector("#show-sidebar")!.addEventListener("click", () => setSidebarHidden(false));

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      copyButton.textContent = "Copied!";
      setTimeout(() => (copyButton.textContent = "Copy invite link"), 2000);
    } catch {
      // Some browsers block clipboard access; show the link so it can be copied by hand.
      showStatus(`Copy this link to invite people: ${location.href}`);
    }
  });

  let currentUser: User | null = null;
  let members: GroupMember[] = [];
  // Live profiles for everyone in the group, so name and photo changes show right away.
  const profilesById = new Map<string, Profile | null>();
  const profileWatchers = new Map<string, () => void>();
  function watchMemberProfiles(): void {
    for (const member of members) {
      if (profileWatchers.has(member.uid)) continue;
      profileWatchers.set(
        member.uid,
        watchProfile(firestore, member.uid, (profile) => {
          profilesById.set(member.uid, profile);
          render();
        }),
      );
    }
  }
  let stopWatching: (() => void) | undefined;
  // Reopen the section that was open last time in this group (Music, Chat, ...), not always the heatmap.
  // (A section saved from before the menu was merged opens the section that now holds it.)
  const savedView: string | null = loadLastView(groupId, [...MENU_SECTIONS, ...Object.keys(MERGED_SECTIONS)]);
  let activeView: GroupView = savedView ? (MERGED_SECTIONS[savedView] ?? (savedView as GroupView)) : "combined";
  // Which tab is open inside each section that has tabs.
  const openTabs: Record<SectionWithTabs, string> = {
    combined: loadSubTab(groupId, "combined", SECTION_TABS.combined.map((tab) => tab.id)),
    create: loadSubTab(groupId, "create", SECTION_TABS.create.map((tab) => tab.id)),
    chat: loadSubTab(groupId, "chat", SECTION_TABS.chat.map((tab) => tab.id)),
    connect: loadSubTab(groupId, "connect", SECTION_TABS.connect.map((tab) => tab.id)),
  };
  // An old saved view like "wishlist" or "assistant" also says which tab to open inside its new section.
  if (savedView && savedView in MERGED_SECTIONS && MERGED_SECTIONS[savedView] !== "fun") {
    const section = MERGED_SECTIONS[savedView] as SectionWithTabs;
    openTabs[section] = savedView === "assistant" ? "ai" : savedView;
  }
  // On the Group members page: whose calendar is open, or null for everyone's cards.
  let selectedMemberId: string | null = null;
  function openMembers(memberId: string | null): void {
    activeView = "members";
    selectedMemberId = memberId;
    render();
  }
  document.querySelector("#members-heading")!.addEventListener("click", () => openMembers(null));

  // Drag the menu sections into any order; it's saved with the person's settings.
  makeSortable(viewNav, ".side-nav-item", (order) => {
    // Fun or Games may be hidden from the menu; keep their places in the saved order.
    const hidden = getSettings().menuOrder.filter((id) => !order.includes(id));
    void updateSettings({ ...getSettings(), menuOrder: [...order, ...hidden] }, firestore, currentUser?.uid).catch(() => undefined);
    render();
  });
  const chatView = createChatView(firestore, groupId);
  const callView = createCallView(createFirestoreCallApi(firestore, groupId, () => auth!.currentUser?.uid ?? null));
  const watchView = createWatchView(createFirestoreWatchApi(firestore, groupId, () => auth!.currentUser?.uid ?? null), createYouTubePlayer);
  // The Connect section keeps its page between redraws: moving a call or a video around the page would reload it.
  const connectSection: { tab: string; element: HTMLElement | null } = { tab: "", element: null };
  // The music bar stays at the bottom of every section, so the music keeps playing as you move around.
  const musicDock = createMusicDock();
  layout.append(musicDock.element);
  const musicView = createMusicView(firestore, groupId, musicDock);
  const eventsView = createEventsView(firestore, auth!, groupId, () => groupName);
  // "Schedule it" on a wish opens the Events form with the wish filled in.
  const wishlistView = createWishlistView(firestore, groupId, (wish, removeWish) => {
    activeView = "create";
    openTabs.create = "events";
    eventsView.startFromWish(wish, removeWish);
    render();
  });
  const wrappedView = createWrappedView(firestore, groupId);
  const memoriesView = createMemoriesView(firestore, groupId);
  const leaderboardView = createLeaderboardView(firestore, groupId);
  // Live basketball with the group: who's playing is whoever is signed in and has added their calendar.
  const versusApi = createFirestoreVersus(firestore, groupId, () => {
    if (currentUser === null || !members.some((member) => member.uid === currentUser!.uid)) return null;
    return { uid: currentUser.uid, name: profilesById.get(currentUser.uid)?.displayName || currentUser.displayName || "Someone" };
  });
  const scoresApi = createFirestoreScores(firestore, groupId, () => versusApi.user());
  // The wide music bar shows in the Music section itself; in every other section it's a small corner card.
  let funTab: FunTab = "squish";
  const updateMusicBarMode = () => musicDock.setCompact(!(activeView === "fun" && funTab === "music"));
  const gamesView = createGamesView(versusApi, scoresApi);
  const funView = createFunView({ squish: createSquishyView().element, music: musicView.element, leaderboard: leaderboardView.element, wrapped: wrappedView.element, memories: memoriesView.element }, (tab) => {
    funTab = tab;
    updateMusicBarMode();
  });
  const assistantView = createAssistantView(auth!, (signIn) => saveCalendarToGroup(firestore, groupId, groupName, signIn).then(() => undefined));

  function renderViewNav(): HTMLElement[] {
    // The person's own order (from Settings), hiding Squish if they turned it off.
    const views = (getSettings().menuOrder as MenuView[]).filter(
      (view) => (view !== "fun" || getSettings().squishTab) && (view !== "games" || getSettings().gamesTab),
    );
    return views.map((view) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "side-nav-item";
      item.dataset.id = view;
      item.title = "Drag to reorder";
      item.style.setProperty("--view-color", VIEW_COLORS[view]);
      if (view === activeView) item.setAttribute("aria-current", "page");
      item.textContent = VIEW_LABELS[view];
      item.addEventListener("click", () => {
        activeView = view;
        saveLastView(groupId, view);
        render();
      });
      return item;
    });
  }

  /** A friendly message in the main area when there's nothing to show yet. */
  function renderEmptyState(message: string): HTMLElement {
    const empty = document.createElement("section");
    empty.className = "panel empty-state";
    empty.textContent = message;
    return empty;
  }

  function render(): void {
    const isMember = currentUser !== null && members.some((member) => member.uid === currentUser!.uid);
    addButton.textContent = isMember ? "Update my calendar" : "Add my calendar";
    signOutButton.hidden = currentUser === null;
    leaveButton.hidden = !isMember;
    canRename = isMember;

    if (currentUser === null) {
      chatView.update(null, false, []);
      musicView.update(null, false, []);
      eventsView.update(null, false, "");
      membersList.replaceChildren();
      viewNav.replaceChildren();
      gridContainer.replaceChildren(
        renderEmptyState("Sign in with Google (Add my calendar) to see when this group is free."),
      );
      return;
    }
    if (members.length === 0) {
      membersList.replaceChildren();
      viewNav.replaceChildren();
      gridContainer.replaceChildren(renderEmptyState("No one has added a calendar yet. Be the first with Add my calendar!"));
      return;
    }
    const people = members.map((member, index) => ({
      id: member.uid,
      name: profilesById.get(member.uid)?.displayName || member.name,
      color: memberColor(index),
    }));
    membersList.replaceChildren(
      ...people.map((person) => {
        const profile = profilesById.get(person.id) ?? null;
        const chip = renderMemberChip(person.name, profile, person.color, () => openMembers(person.id));
        if (activeView === "members" && selectedMemberId === person.id) chip.setAttribute("aria-current", "page");
        return chip;
      }),
    );
    const myName = people.find((person) => person.id === currentUser!.uid)?.name ?? "Someone";
    eventsView.update(currentUser, isMember, myName);
    wishlistView.update(currentUser, isMember, myName);
    memoriesView.update(currentUser, isMember, myName);
    assistantView.update({ meId: currentUser.uid, people, blocks: members.flatMap((member) => member.busy).filter((block) => !block.free) });
    musicView.update(currentUser, isMember, people);
    if (isMember) void gamesView.syncResults();
    leaderboardView.update(people, isMember, (uid, fallbackName) => {
      const person = people.find((candidate) => candidate.id === uid);
      return renderAvatar(profilesById.get(uid) ?? null, person?.name ?? fallbackName, person?.color ?? "#cbd5e1", 28);
    });
    wrappedView.update(
      members,
      new Map(people.map((person) => [person.id, person.name])),
      isMember,
    );
    callView.update(currentUser, isMember, myName);
    watchView.update(currentUser, isMember, myName);
    chatView.update(currentUser, isMember, people, (uid, fallbackName) => {
      const person = people.find((candidate) => candidate.id === uid);
      return renderAvatar(profilesById.get(uid) ?? null, person?.name ?? fallbackName, person?.color ?? "#cbd5e1", 30);
    });
    // The heatmap, combined calendar and best times only count events that make someone busy; a person's own page shows all of theirs.
    const allBlocks = members.flatMap((member) => member.busy);
    const blocks = allBlocks.filter((block) => !block.free);
    const days = upcomingDays(new Date(), DAYS_SHOWN);
    const { squishTab, gamesTab } = getSettings();
    if ((!squishTab && activeView === "fun") || (!gamesTab && activeView === "games")) activeView = "combined";
    // A section with tabs shows the chosen tab's content under a row of tabs (like the Fun section).
    const withTabs = (section: SectionWithTabs, content: Record<string, () => HTMLElement>): HTMLElement =>
      renderSectionTabs(SECTION_TABS[section], openTabs[section], content[openTabs[section]](), (tab) => {
        openTabs[section] = tab;
        saveSubTab(groupId, section, tab);
        render();
      });
    const views: Record<GroupView, () => HTMLElement> = {
      combined: () =>
        withTabs("combined", {
          heatmap: () => renderAvailabilityGrid(people, blocks, days),
          calendar: () => renderCombinedCalendar(people, blocks, days),
          best: () => renderBestTimes(people.map((person) => person.id), blocks, days),
        }),
      create: () => withTabs("create", { events: () => eventsView.element, wishlist: () => wishlistView.element }),
      chat: () => withTabs("chat", { group: () => chatView.element, ai: () => assistantView.element }),
      connect: () => {
        if (!connectSection.element || connectSection.tab !== openTabs.connect) {
          connectSection.element = withTabs("connect", { call: () => callView.element, watch: () => watchView.element });
          connectSection.tab = openTabs.connect;
        }
        return connectSection.element;
      },
      games: () => gamesView.element,
      fun: () => funView.element,
      members: () => {
        const membersWithProfiles = people.map((person) => ({ ...person, profile: profilesById.get(person.id) ?? null }));
        const selected = membersWithProfiles.find((member) => member.id === selectedMemberId);
        return selected
          ? renderMemberCalendar(selected, allBlocks, days, () => openMembers(null))
          : renderMembersOverview(membersWithProfiles, allBlocks, days, (id) => openMembers(id));
      },
    };
    const membersHeading = document.querySelector("#members-heading")!;
    if (activeView === "members" && !selectedMemberId) membersHeading.setAttribute("aria-current", "page");
    else membersHeading.removeAttribute("aria-current");
    viewNav.replaceChildren(...renderViewNav());
    const shown = views[activeView]();
    // The same page that is already showing is left alone, so an open call or video isn't reloaded.
    if (gridContainer.firstElementChild !== shown || gridContainer.childElementCount !== 1) gridContainer.replaceChildren(shown);
    updateMusicBarMode();
  }

  onAuthStateChanged(auth!, (user) => {
    currentUser = user;
    stopWatching?.();
    stopWatching = undefined;
    members = [];
    if (user) {
      showStatus("Loading the group's calendars…");
      stopWatching = watchMembers(
        firestore,
        groupId,
        (updatedMembers) => {
          members = updatedMembers;
          watchMemberProfiles();
          showStatus("");
          render();
          // On a first visit, or when asked for in Settings: show the guide, after the page has drawn its buttons.
          if (takeTourRequest() || !hasSeenTour()) setTimeout(() => startTour(GROUP_TOUR_STEPS), 600);
        },
        (error) => showStatus(`Couldn't load the group's calendars. ${error.message}`, true),
      );
    }
    render();
  });

  addButton.addEventListener("click", async () => {
    addButton.disabled = true;
    showStatus("");
    try {
      // Reuses this session's Google sign-in while it is still fresh, so the popup only opens when it has to.
      const signIn = await getGoogleAccess(auth!);
      const { freed } = await saveCalendarToGroup(firestore, groupId, groupName, signIn);
      const freedMessage = freedEventsMessage(freed);
      if (freedMessage && !isFreeTimeNoticeHidden()) {
        const neverAgain = await noticeDialog({ title: "Some events count as free time", message: freedMessage, hideLabel: "Don't show this again" });
        if (neverAgain) hideFreeTimeNotice();
      }
    } catch (error) {
      showStatus(errorMessage(error), true);
    } finally {
      addButton.disabled = false;
    }
  });

  // Once you've pressed the button (which signs you in to Google), your calendar is re-read every few minutes
  // and when you come back to the page, so new Google Calendar events show up without pressing it again.
  // Google's sign-in lasts under an hour and can't be renewed without a click, so after that it waits for the button.
  const autoRefresher = createAutoRefresher({
    intervalMs: 5 * 60 * 1000,
    minGapMs: 60 * 1000,
    isVisible: () => document.visibilityState === "visible",
    run: async () => {
      const signIn = getFreshGoogleAccess(auth!);
      const isMember = currentUser !== null && members.some((member) => member.uid === currentUser!.uid);
      if (!signIn || !isMember || addButton.disabled) return false;
      await saveCalendarToGroup(firestore, groupId, groupName, signIn);
      return true;
    },
  });
  autoRefresher.start();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") autoRefresher.onVisible();
  });

  leaveButton.addEventListener("click", async () => {
    if (!currentUser || !(await confirmLeave(groupName))) return;
    leaveButton.disabled = true;
    showStatus("Leaving the group…");
    try {
      await leaveGroup(firestore, currentUser.uid, groupId);
      location.href = "./";
    } catch (error) {
      showStatus(`Couldn't leave the group. ${errorMessage(error)}`, true);
      leaveButton.disabled = false;
    }
  });

  signOutButton.addEventListener("click", () => signOut(auth!));
}

applySettings(loadLocalSettings());

if (!isFirebaseConfigured || !db) {
  showSetupError();
} else {
  const firestore = db;
  // Bring in settings saved on the account (e.g. chosen on another device).
  onAuthStateChanged(auth!, (user) => {
    if (user) void syncSettingsFromAccount(firestore, user.uid).catch(() => undefined);
  });
  const params = new URLSearchParams(location.search);
  const groupId = params.get("group");
  if (groupId) {
    void showGroupPage(db, groupId);
  } else if (params.has("new")) {
    showNewGroupPage(db);
  } else if (params.has("settings") || params.has("profile")) {
    showSettingsPage(db);
  } else {
    showHomePage(db);
  }
}
