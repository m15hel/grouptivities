import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptInvites, saveInvite } from "./groupInvites";

const store = vi.hoisted(() => ({
  waiting: [] as { id: string; name: string }[],
  listed: new Set<string>(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  collection: (_db: unknown, ...path: string[]) => path.join("/"),
  getDocs: async () => ({ docs: store.waiting.map((invite) => ({ id: invite.id, data: () => ({ groupName: invite.name }) })) }),
  getDoc: async (path: string) => ({ exists: () => store.listed.has(path) }),
  setDoc: store.setDoc,
  deleteDoc: store.deleteDoc,
  serverTimestamp: () => "now",
}));

const db = {} as never;
const me = { uid: "me", email: "Friend@Gmail.com", emailVerified: true };

beforeEach(() => {
  store.waiting = [];
  store.listed = new Set();
  store.setDoc.mockReset();
  store.deleteDoc.mockReset();
});

describe("inviting someone to a group", () => {
  it("saves the invite under their address in lower case", async () => {
    await saveInvite(db, "  Friend@Gmail.com ", { id: "g1", name: "Study group" }, "inviter");
    expect(store.setDoc).toHaveBeenCalledWith("invites/friend@gmail.com/groups/g1", { groupName: "Study group", invitedBy: "inviter", createdAt: "now" });
  });
});

describe("picking up invites after signing in", () => {
  it("puts each invited group on your list, then removes the invite", async () => {
    store.waiting = [{ id: "g1", name: "Study group" }];
    await acceptInvites(db, me);
    expect(store.setDoc).toHaveBeenCalledWith("users/me/groups/g1", { name: "Study group", lastUsedAt: "now" });
    expect(store.deleteDoc).toHaveBeenCalledWith("invites/friend@gmail.com/groups/g1");
  });

  it("leaves a group that's already on your list as it was", async () => {
    store.waiting = [{ id: "g1", name: "Study group" }];
    store.listed.add("users/me/groups/g1");
    await acceptInvites(db, me);
    expect(store.setDoc).not.toHaveBeenCalled();
    expect(store.deleteDoc).toHaveBeenCalled();
  });

  it("keeps the invite for next time if the group couldn't be added", async () => {
    store.waiting = [{ id: "g1", name: "Study group" }, { id: "g2", name: "Other" }];
    store.setDoc.mockRejectedValueOnce(new Error("offline"));
    await acceptInvites(db, me);
    expect(store.deleteDoc).toHaveBeenCalledTimes(1);
    expect(store.deleteDoc).toHaveBeenCalledWith("invites/friend@gmail.com/groups/g2");
  });

  it.each([
    ["no email address", { uid: "me", email: null, emailVerified: true }],
    ["an address Google hasn't confirmed", { uid: "me", email: "a@b.com", emailVerified: false }],
  ])("does nothing for an account with %s", async (_why, user) => {
    store.waiting = [{ id: "g1", name: "Study group" }];
    await acceptInvites(db, user);
    expect(store.setDoc).not.toHaveBeenCalled();
  });
});
