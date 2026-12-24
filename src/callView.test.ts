// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { callUrl, createCallView, isCallActive, isValidRoomName, newRoomName, type CallApi, type GroupCall } from "./callView";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-11-09T18:00:00");
const user = { uid: "u1" } as never;

function aCall(over: Partial<GroupCall> = {}): GroupCall {
  return { room: "grouptivities-abcdefghij0123456789", startedBy: "u2", startedByName: "Ashna", startedAt: new Date(now.getTime() - 5 * 60 * 1000), endedAt: null, ...over };
}

/** A fake database: remembers the current call and lets a test push a change in. */
function fakeApi(initial: GroupCall | null = null) {
  let onChange: (call: GroupCall | null) => void = () => undefined;
  const api: CallApi & { push(call: GroupCall | null): void } = {
    watch: vi.fn((listener) => {
      onChange = listener;
      listener(initial);
      return () => undefined;
    }),
    start: vi.fn(async () => undefined),
    end: vi.fn(async () => undefined),
    push: (call) => onChange(call),
  };
  return api;
}

const buttonLabeled = (root: HTMLElement, text: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the call room name", () => {
  it("is long, made only of safe characters, and different every time", () => {
    const first = newRoomName();
    expect(first).toMatch(/^grouptivities-[a-z0-9]{20}$/);
    expect(newRoomName()).not.toBe(first);
  });

  it("only accepts names of that shape, so a stored value can't point somewhere else", () => {
    expect(isValidRoomName("grouptivities-abcdefghij0123456789")).toBe(true);
    expect(isValidRoomName("grouptivities-short")).toBe(false);
    expect(isValidRoomName("../evil")).toBe(false);
    expect(isValidRoomName("")).toBe(false);
  });
});

describe("whether a call is still going", () => {
  it("is not when there is no call, or it was ended", () => {
    expect(isCallActive(null, now)).toBe(false);
    expect(isCallActive(aCall({ endedAt: now }), now)).toBe(false);
  });

  it("is when it started recently, and stops counting after four hours in case nobody ended it", () => {
    expect(isCallActive(aCall(), now)).toBe(true);
    expect(isCallActive(aCall({ startedAt: new Date(now.getTime() - 5 * HOUR) }), now)).toBe(false);
  });
});

describe("the call link", () => {
  it("opens the room on the call service with the person's name filled in", () => {
    const url = callUrl("grouptivities-abcdefghij0123456789", "Michelle Lee");
    expect(url.startsWith("https://meet.jit.si/grouptivities-abcdefghij0123456789")).toBe(true);
    expect(url).toContain("displayName");
    expect(url).not.toContain(" ");
  });
});

describe("the Call tab", () => {
  it("tells people who haven't added their calendar that calls are for the group", () => {
    const view = createCallView(fakeApi());
    view.update(user, false, "Michelle");
    expect(view.element.textContent).toContain("Add your calendar to join this group's calls");
    expect(buttonLabeled(view.element, "Start a call")).toBeUndefined();
  });

  it("says there is no call, and offers Start a call, when nobody is calling", () => {
    const view = createCallView(fakeApi());
    view.update(user, true, "Michelle");
    expect(view.element.textContent).toContain("No call right now");
    expect(buttonLabeled(view.element, "Start a call")).toBeTruthy();
  });

  it("starts a call with a private room name and the person's name", () => {
    const api = fakeApi();
    const view = createCallView(api);
    view.update(user, true, "Michelle");
    buttonLabeled(view.element, "Start a call")!.click();
    expect(api.start).toHaveBeenCalledTimes(1);
    const [room, name] = (api.start as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(isValidRoomName(room)).toBe(true);
    expect(name).toBe("Michelle");
  });

  it("shows another member that a call is going and lets them join it, inside the page", () => {
    const view = createCallView(fakeApi(aCall()), () => now);
    view.update(user, true, "Michelle");
    expect(view.element.textContent).toContain("Ashna started a call");
    expect(view.element.querySelector("iframe")).toBeNull();
    buttonLabeled(view.element, "Join the call")!.click();
    const frame = view.element.querySelector("iframe")!;
    expect(frame.src).toContain("meet.jit.si/grouptivities-abcdefghij0123456789");
    expect(frame.getAttribute("allow")).toContain("camera");
    expect(frame.getAttribute("allow")).toContain("microphone");
    const link = view.element.querySelector<HTMLAnchorElement>("a.call-new-tab")!;
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
  });

  it("takes the person out of the call when they leave it, without ending it for the others", () => {
    const api = fakeApi(aCall());
    const view = createCallView(api, () => now);
    view.update(user, true, "Michelle");
    buttonLabeled(view.element, "Join the call")!.click();
    buttonLabeled(view.element, "Leave the call")!.click();
    expect(view.element.querySelector("iframe")).toBeNull();
    expect(api.end).not.toHaveBeenCalled();
    expect(buttonLabeled(view.element, "Join the call")).toBeTruthy();
  });

  it("ends the call for everyone, and everyone then sees no call", () => {
    const api = fakeApi(aCall());
    const view = createCallView(api, () => now);
    view.update(user, true, "Michelle");
    buttonLabeled(view.element, "End the call for everyone")!.click();
    expect(api.end).toHaveBeenCalledTimes(1);
    api.push(aCall({ endedAt: now }));
    expect(view.element.textContent).toContain("No call right now");
  });

  it("never builds a link from a room name that isn't one of ours", () => {
    const view = createCallView(fakeApi(aCall({ room: "../evil" })), () => now);
    view.update(user, true, "Michelle");
    expect(view.element.textContent).toContain("No call right now");
    expect(view.element.querySelector("iframe")).toBeNull();
  });
});
