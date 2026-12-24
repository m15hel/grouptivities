// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { VersusApi, VersusUser } from "./versus";
import { createLobby } from "./versusLobby";
import type { MatchInfo } from "./versusSync";

const pat: MatchInfo = {
  id: "m1",
  hostUid: "pat",
  hostName: "Pat",
  hostToy: "seal",
  guestUid: "",
  guestName: "",
  guestToy: "otter",
  status: "waiting",
  createdAt: new Date(),
};

/** A pretend database: tests choose which matches are open and can trigger a match being joined. */
function fakeApi(user: VersusUser | null) {
  let sendOpen: (matches: MatchInfo[]) => void = () => undefined;
  let sendOwn: (match: MatchInfo | null) => void = () => undefined;
  const api = {
    user: () => user,
    watchOpenMatches: vi.fn((onChange: (matches: MatchInfo[]) => void) => {
      sendOpen = onChange;
      return () => undefined;
    }),
    createMatch: vi.fn(async () => "mine"),
    cancelMatch: vi.fn(async () => undefined),
    joinMatch: vi.fn(async () => undefined),
    watchMatch: vi.fn((_id: string, onChange: (match: MatchInfo | null) => void) => {
      sendOwn = onChange;
      return () => undefined;
    }),
    publish: vi.fn(),
    watchLive: vi.fn(() => () => undefined),
    finishMatch: vi.fn(async () => undefined),
  };
  return { api: api as unknown as VersusApi & typeof api, sendOpen: (m: MatchInfo[]) => sendOpen(m), sendOwn: (m: MatchInfo | null) => sendOwn(m) };
}

const me: VersusUser = { uid: "me", name: "Michelle" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the group lobby", () => {
  function open(user: VersusUser | null) {
    const fake = fakeApi(user);
    const ready = vi.fn();
    const back = vi.fn();
    const lobby = createLobby(fake.api, { myToy: () => "puppy", onReady: ready, onBack: back });
    lobby.show();
    return { ...fake, lobby, ready, back };
  }

  it("lists matches groupmates are waiting in, with a Join button", () => {
    const { lobby, sendOpen } = open(me);
    sendOpen([pat]);
    const item = lobby.element.querySelector(".versus-open li")!;
    expect(item.textContent).toContain("Pat is waiting");
  });

  it("joins a match and starts it as the guest, with your character", async () => {
    const { lobby, sendOpen, api, ready } = open(me);
    sendOpen([pat]);
    lobby.element.querySelector<HTMLButtonElement>(".versus-open button")!.click();
    await tick();
    expect(api.joinMatch).toHaveBeenCalledWith("m1", "puppy");
    expect(ready).toHaveBeenCalledOnce();
    const [match, role] = ready.mock.calls[0];
    expect(role).toBe("guest");
    expect(match).toMatchObject({ hostName: "Pat", guestUid: "me", guestToy: "puppy", status: "playing" });
  });

  it("explains when a match was taken before you could join, and goes back to the list", async () => {
    const { lobby, sendOpen, api, ready } = open(me);
    api.joinMatch.mockRejectedValueOnce(new Error("taken"));
    sendOpen([pat]);
    lobby.element.querySelector<HTMLButtonElement>(".versus-open button")!.click();
    await tick();
    expect(ready).not.toHaveBeenCalled();
    expect(lobby.element.querySelector(".versus-status")!.textContent).toContain("already taken");
  });

  it("starts a match and waits, then begins as the host when someone joins", async () => {
    const { lobby, sendOwn, api, ready } = open(me);
    lobby.element.querySelector<HTMLButtonElement>(".versus-start")!.click();
    await tick();
    expect(api.createMatch).toHaveBeenCalledWith("puppy");
    expect(lobby.element.querySelector(".versus-status")!.textContent).toContain("Waiting");
    expect(lobby.element.querySelector(".versus-start")!.textContent).toBe("Cancel");
    sendOwn({ ...pat, id: "mine", hostUid: "me", guestUid: "pat", guestName: "Pat", status: "playing" });
    expect(ready).toHaveBeenCalledOnce();
    expect(ready.mock.calls[0][1]).toBe("host");
  });

  it("cancels a match you're waiting in, including when you leave the lobby", async () => {
    const { lobby, api } = open(me);
    const startButton = lobby.element.querySelector<HTMLButtonElement>(".versus-start")!;
    startButton.click();
    await tick();
    startButton.click();
    await tick();
    expect(api.cancelMatch).toHaveBeenCalledWith("mine");
    startButton.click();
    await tick();
    lobby.hide();
    expect(api.cancelMatch).toHaveBeenCalledTimes(2);
  });

  it("doesn't list your own waiting match to you, and asks you to join the group when you haven't", () => {
    const own = { ...pat, hostUid: "me", hostName: "Michelle" };
    const { lobby, sendOpen } = open(me);
    sendOpen([own]);
    expect(lobby.element.querySelectorAll(".versus-open li")).toHaveLength(0);
    const signedOut = open(null);
    expect(signedOut.lobby.element.querySelector<HTMLButtonElement>(".versus-start")!.disabled).toBe(true);
    expect(signedOut.lobby.element.querySelector(".versus-status")!.textContent).toContain("Add your calendar");
  });

  it("goes back to playing alone", () => {
    const { lobby, back } = open(me);
    lobby.element.querySelector<HTMLButtonElement>(".versus-back")!.click();
    expect(back).toHaveBeenCalledOnce();
  });
});
