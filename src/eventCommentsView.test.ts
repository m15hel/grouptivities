// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventComment } from "./eventComments";
import { createCommentsSection, type CommentStore } from "./eventCommentsView";

vi.mock("./dialog", () => ({ confirmDialog: vi.fn(async () => true) }));
import { confirmDialog } from "./dialog";

const comment = (over: Partial<EventComment> = {}): EventComment => ({
  id: "c1",
  uid: "ben",
  name: "Ben",
  text: "Can we start at 7?",
  createdAt: new Date(2026, 10, 25, 12, 0),
  edited: false,
  reactions: {},
  ...over,
});

let push: (comments: EventComment[]) => void;
let fail: (error: Error) => void;
let store: CommentStore;
const stop = vi.fn();

function section(viewer = "ann") {
  store = {
    watch: vi.fn((onChange, onError) => {
      push = onChange;
      fail = onError;
      return stop;
    }),
    add: vi.fn(async () => {}),
    edit: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    react: vi.fn(async () => {}),
  };
  const made = createCommentsSection(store, () => viewer);
  document.body.replaceChildren(made.element);
  return made;
}

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const $$ = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const button = (label: string, root: ParentNode = document) => [...root.querySelectorAll("button")].find((b) => b.textContent === label);
const toggle = () => $<HTMLButtonElement>(".comments-toggle");
const items = () => $$(".comment");
const submit = (form: HTMLFormElement) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  stop.mockClear();
  vi.mocked(confirmDialog).mockClear();
});

describe("the comments under an event", () => {
  it("start closed, show how many there are, and open when asked", () => {
    section();
    expect($(".comments-body").hidden).toBe(true);
    push([comment(), comment({ id: "c2" })]);
    expect(toggle().textContent).toBe("💬 Comments (2)");
    toggle().click();
    expect($(".comments-body").hidden).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("show who wrote each one and what it says", () => {
    section();
    push([comment()]);
    expect(items()[0].textContent).toContain("Ben");
    expect(items()[0].textContent).toContain("Can we start at 7?");
  });

  it("say there are none yet", () => {
    section();
    push([]);
    expect($(".comments-body").textContent).toContain("No comments yet");
  });

  it("explain when they can't be loaded", () => {
    section();
    fail(new Error("Missing or insufficient permissions."));
    expect($(".comments-status").textContent).toContain("Couldn't load the comments");
  });

  it("post what was typed and clear the box", async () => {
    section();
    push([]);
    const input = $<HTMLInputElement>(".comment-input");
    input.value = "  bring snacks ";
    submit($<HTMLFormElement>(".comment-form"));
    await settle();
    expect(store.add).toHaveBeenCalledWith("bring snacks");
    expect(input.value).toBe("");
  });

  it("do not post an empty comment, and say why", async () => {
    section();
    push([]);
    submit($<HTMLFormElement>(".comment-form"));
    await settle();
    expect(store.add).not.toHaveBeenCalled();
    expect($(".comments-status").textContent).toContain("Type a comment");
  });

  it("keep what was typed if posting fails", async () => {
    section();
    push([]);
    vi.mocked(store.add).mockRejectedValueOnce(new Error("offline"));
    const input = $<HTMLInputElement>(".comment-input");
    input.value = "see you";
    submit($<HTMLFormElement>(".comment-form"));
    await settle();
    expect(input.value).toBe("see you");
    expect($(".comments-status").textContent).toContain("Couldn't post");
  });

  it("stop listening when asked", () => {
    section().stop();
    expect(stop).toHaveBeenCalled();
  });
});

describe("editing and deleting", () => {
  it("is only offered on your own comments", () => {
    section("ann");
    push([comment({ id: "mine", uid: "ann" }), comment({ id: "theirs", uid: "ben" })]);
    expect(button("Edit", items()[0])).toBeTruthy();
    expect(button("Delete", items()[0])).toBeTruthy();
    expect(button("Edit", items()[1])).toBeUndefined();
    expect(button("Delete", items()[1])).toBeUndefined();
  });

  it("tucks Edit and Delete into a ⋯ menu, leaving the reaction button in view", () => {
    section("ben");
    push([comment()]);
    const menu = $(".comment .more-menu");
    expect(menu.querySelector("summary")!.textContent).toBe("⋯");
    expect([...menu.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Edit", "Delete"]);
    expect($(".reaction-add").closest(".more-menu")).toBeNull();
  });

  it("saves an edit", async () => {
    section("ben");
    push([comment()]);
    button("Edit")!.click();
    const input = $<HTMLInputElement>(".comment-edit-input");
    input.value = "Can we start at 8?";
    input.dispatchEvent(new Event("input"));
    submit($<HTMLFormElement>(".comment-editor"));
    await settle();
    expect(store.edit).toHaveBeenCalledWith("c1", "Can we start at 8?");
    expect(document.querySelector(".comment-editor")).toBeNull();
  });

  it("keeps a half-typed edit, and the cursor, when new comments arrive", () => {
    section("ben");
    push([comment()]);
    toggle().click();
    button("Edit")!.click();
    const input = $<HTMLInputElement>(".comment-edit-input");
    input.value = "half";
    input.dispatchEvent(new Event("input"));
    push([comment(), comment({ id: "c2", uid: "cy" })]);
    const after = $<HTMLInputElement>(".comment-edit-input");
    expect(after.value).toBe("half");
    expect(document.activeElement).toBe(after);
  });

  it("marks an edited comment", () => {
    section();
    push([comment({ edited: true })]);
    expect(items()[0].textContent).toContain("edited");
  });

  it("deletes only after you confirm", async () => {
    section("ben");
    push([comment()]);
    vi.mocked(confirmDialog).mockResolvedValueOnce(false);
    button("Delete")!.click();
    await settle();
    expect(store.remove).not.toHaveBeenCalled();
    button("Delete")!.click();
    await settle();
    expect(store.remove).toHaveBeenCalledWith("c1");
  });
});

describe("reacting to a comment", () => {
  it("shows each reaction with its count, and presses the ones you added", () => {
    section("ann");
    push([comment({ reactions: { ann: ["👍"], cy: ["👍", "🎉"] } })]);
    const chips = $$(".reaction-chip");
    expect(chips.map((chip) => chip.textContent)).toEqual(["👍 2", "🎉 1"]);
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  });

  it("takes yours back, or joins in, when a reaction is tapped", () => {
    section("ann");
    push([comment({ reactions: { ann: ["👍"], cy: ["🎉"] } })]);
    $$(".reaction-chip")[0].click();
    expect(store.react).toHaveBeenLastCalledWith("c1", "👍", false);
    $$(".reaction-chip")[1].click();
    expect(store.react).toHaveBeenLastCalledWith("c1", "🎉", true);
  });

  it("offers the quick emoji on anyone's comment, including your own", () => {
    section("ben");
    push([comment()]);
    $<HTMLButtonElement>(".reaction-add").click();
    expect($$(".reaction-quick button").map((b) => b.textContent)).toEqual(["👍", "❤️", "😂", "😮", "🎉"]);
    $$(".reaction-quick button")[1].click();
    expect(store.react).toHaveBeenCalledWith("c1", "❤️", true);
    expect(document.querySelector(".reaction-picker")).toBeNull();
  });

  it("opens a menu with all the emoji", () => {
    section("ann");
    push([comment()]);
    $<HTMLButtonElement>(".reaction-add").click();
    expect(document.querySelector(".emoji-menu")).toBeNull();
    button("All emoji")!.click();
    const choices = $$(".emoji-menu button");
    expect(choices.length).toBeGreaterThan(1000);
    choices.find((b) => b.textContent === "🍕")!.click();
    expect(store.react).toHaveBeenCalledWith("c1", "🍕", true);
  });

  it("keeps the picker open when new comments arrive", () => {
    section("ann");
    push([comment()]);
    $<HTMLButtonElement>(".reaction-add").click();
    push([comment()]);
    expect(document.querySelector(".reaction-picker")).toBeTruthy();
  });

  it("says so if a reaction can't be saved", async () => {
    section("ann");
    push([comment({ reactions: { cy: ["🎉"] } })]);
    vi.mocked(store.react).mockRejectedValueOnce(new Error("offline"));
    $$(".reaction-chip")[0].click();
    await settle();
    expect($(".comments-status").textContent).toContain("Couldn't save your reaction");
  });
});
