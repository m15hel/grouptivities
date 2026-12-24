// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInviteSection, gmailInviteUrl } from "./inviteByEmail";

const APP = "https://example.test/";
const groups = [
  { id: "a", name: "Study group" },
  { id: "b", name: "Lunch & Co" },
];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function section(options: Partial<Parameters<typeof createInviteSection>[0]> = {}) {
  const openTab = vi.fn();
  const addInvite = vi.fn().mockResolvedValue(undefined);
  const invite = createInviteSection({ appUrl: APP, openTab, addInvite, ...options });
  document.body.append(invite.element);
  const find = <T extends HTMLElement>(selector: string) => invite.element.querySelector<T>(selector)!;
  const send = (email: string) => {
    find<HTMLInputElement>("input").value = email;
    find<HTMLFormElement>("form").requestSubmit();
  };
  return { invite, openTab, addInvite, find, send, status: () => find("[role=status]").textContent };
}

afterEach(() => document.body.replaceChildren());

describe("the Gmail draft", () => {
  it("is addressed to the person, with the group's name and link written in", () => {
    const url = new URL(gmailInviteUrl("friend@gmail.com", groups[1], APP));
    expect(url.origin).toBe("https://mail.google.com");
    expect(url.searchParams.get("to")).toBe("friend@gmail.com");
    expect(url.searchParams.get("su")).toContain("Lunch & Co");
    expect(url.searchParams.get("body")).toContain("https://example.test/?group=b");
  });
});

describe("inviting someone from Settings", () => {
  it("asks you to sign in first", () => {
    const { find, status } = section();
    expect(find<HTMLFormElement>("form").hidden).toBe(true);
    expect(status()).toContain("Sign in");
  });

  it("lists your groups, with the one you came from already chosen", async () => {
    const { invite, find } = section({ currentGroupId: "b" });
    await invite.showGroups(async () => groups);
    expect(find<HTMLFormElement>("form").hidden).toBe(false);
    expect([...find<HTMLSelectElement>("select").options].map((option) => option.textContent)).toEqual(["Study group", "Lunch & Co"]);
    expect(find<HTMLSelectElement>("select").value).toBe("b");
  });

  it("opens a draft for the chosen group and says to press Send", async () => {
    const { invite, openTab, send, find, status } = section();
    await invite.showGroups(async () => groups);
    send("  friend@gmail.com ");
    await settle();
    expect(openTab).toHaveBeenCalledWith(gmailInviteUrl("friend@gmail.com", groups[0], APP));
    expect(status()).toContain("press Send");
    expect(find<HTMLAnchorElement>("a").href).toBe(gmailInviteUrl("friend@gmail.com", groups[0], APP));
  });

  it("also adds the group to their list, and says what's left to do", async () => {
    const { invite, addInvite, send, status } = section();
    await invite.showGroups(async () => groups);
    send("friend@gmail.com");
    await settle();
    expect(addInvite).toHaveBeenCalledWith("friend@gmail.com", groups[0]);
    expect(status()).toContain("will be on their home list");
    expect(status()).toContain("press Send");
  });

  it("opens the draft straight away, and says if the group couldn't be added", async () => {
    const addInvite = vi.fn().mockRejectedValue(new Error("not a member"));
    const { invite, openTab, send, status } = section({ addInvite });
    await invite.showGroups(async () => groups);
    send("friend@gmail.com");
    // Opened during the click itself, or the browser would block the new tab.
    expect(openTab).toHaveBeenCalled();
    await settle();
    expect(status()).toContain("Couldn't add the group to their list");
    expect(status()).toContain("added your calendar");
  });

  it.each(["", "friend", "friend@gmail", "a@gmail.com, b@gmail.com", "two words@gmail.com"])("explains a bad address (%s) and opens nothing", async (bad) => {
    const { invite, openTab, addInvite, send, status } = section();
    await invite.showGroups(async () => groups);
    send(bad);
    expect(openTab).not.toHaveBeenCalled();
    expect(addInvite).not.toHaveBeenCalled();
    expect(status()).toContain("one email address");
  });

  it("says so when you have no groups yet", async () => {
    const { invite, find, status } = section();
    await invite.showGroups(async () => []);
    expect(find<HTMLFormElement>("form").hidden).toBe(true);
    expect(status()).toContain("not in any groups");
  });

  it("explains when the groups can't be loaded", async () => {
    const { invite, status } = section();
    void invite.showGroups(async () => Promise.reject(new Error("offline")));
    await settle();
    expect(status()).toContain("Couldn't load your groups");
  });
});
