// "Invite someone" in Settings: pick a group and type an address. The group is put on that person's home list for when
// they sign in with it, and a Gmail draft opens with the group's link already written, for the inviter to send.

import type { MyGroup } from "./groups";

/** One plain address: something@something.something, with no spaces or commas. */
const ONE_ADDRESS = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** A link that opens a new Gmail message with the invitation filled in. */
export function gmailInviteUrl(email: string, group: MyGroup, appUrl: string): string {
  const link = new URL(`?group=${encodeURIComponent(group.id)}`, appUrl).href;
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: email,
    su: `Join "${group.name}" on Grouptivities`,
    body: `Hi! I'd like you to join my group "${group.name}" on Grouptivities, so we can see when everyone is free.\n\nSign in with Google using this email address, open the group, and choose "Add my calendar". Here is the link:\n${link}`,
  });
  return `https://mail.google.com/mail/?${params}`;
}

export interface InviteOptions {
  /** The app's own address, which the group link is built from. */
  appUrl: string;
  openTab: (url: string) => void;
  /** Saves the invite, so the group is on their home list when they sign in. */
  addInvite: (email: string, group: MyGroup) => Promise<void>;
  /** The group Settings was opened from, which starts out chosen. */
  currentGroupId?: string | null;
}

export interface InviteSection {
  element: HTMLElement;
  /** Fills in the signed-in person's groups. */
  showGroups(load: () => Promise<MyGroup[]>): Promise<void>;
  showSignedOut(): void;
}

export function createInviteSection({ appUrl, openTab, addInvite, currentGroupId }: InviteOptions): InviteSection {
  const element = document.createElement("section");
  element.className = "panel settings-section invite-section";
  element.innerHTML = `
    <p class="setting-label">The group will be on their home list when they sign in with this address. Gmail also opens a ready-written email to tell them. You press Send.</p>
    <form class="invite-form" novalidate>
      <label>Group <select></select></label>
      <label>Their Gmail address <input type="email" autocomplete="off" placeholder="name@gmail.com" /></label>
      <button type="submit">Add and write email</button>
    </form>
    <p class="status" role="status"></p>
    <p class="invite-fallback" hidden><a target="_blank" rel="noopener">No new tab? Open the email here.</a></p>
  `;
  const form = element.querySelector("form")!;
  const select = element.querySelector("select")!;
  const input = element.querySelector("input")!;
  const button = element.querySelector("button")!;
  const status = element.querySelector<HTMLParagraphElement>(".status")!;
  const fallback = element.querySelector<HTMLParagraphElement>(".invite-fallback")!;
  let groups: MyGroup[] = [];

  function explain(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
    fallback.hidden = true;
  }

  function showSignedOut(): void {
    form.hidden = true;
    explain("Sign in from your groups to invite someone.");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    const group = groups.find((candidate) => candidate.id === select.value);
    if (!group) return;
    if (!ONE_ADDRESS.test(email)) return explain("Type one email address, like name@gmail.com.", true);
    const url = gmailInviteUrl(email, group, appUrl);
    // The tab has to open during the click itself, before waiting on the database, or the browser blocks it.
    openTab(url);
    button.disabled = true;
    explain("Adding them…");
    try {
      await addInvite(email, group);
      explain(`Added. "${group.name}" will be on their home list when they sign in with ${email}. To tell them, press Send in the new Gmail tab. Nothing has been sent yet.`);
    } catch {
      explain("Couldn't add the group to their list. Check your connection, and that you've added your calendar to this group. The email's link still works if you send it.", true);
    } finally {
      button.disabled = false;
    }
    fallback.querySelector("a")!.href = url;
    fallback.hidden = false;
  });

  showSignedOut();

  return {
    element,
    showSignedOut,
    async showGroups(load) {
      form.hidden = true;
      explain("Loading your groups…");
      try {
        groups = await load();
      } catch {
        explain("Couldn't load your groups. Check your connection, then reload this page.", true);
        return;
      }
      if (groups.length === 0) return explain("You're not in any groups yet. Start one first, then invite people.");
      select.replaceChildren(...groups.map((group) => new Option(group.name, group.id)));
      if (groups.some((group) => group.id === currentGroupId)) select.value = currentGroupId!;
      explain("");
      form.hidden = false;
    },
  };
}
