import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMyGroups, renameGroup } from "./groups";

const store = vi.hoisted(() => ({
  // What each group is called now; a missing group can't be read.
  current: {} as Record<string, string>,
  mine: [] as { id: string; name: string }[],
  updateDoc: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => path.join("/"),
  collection: () => "mine",
  query: (source: unknown) => source,
  orderBy: () => null,
  getDocs: async () => ({ docs: store.mine.map((group) => ({ id: group.id, data: () => ({ name: group.name }) })) }),
  getDoc: async (path: string) => {
    const name = store.current[path.split("/")[1]];
    if (name === "unreadable") throw new Error("offline");
    return { exists: () => name !== undefined, data: () => ({ name }) };
  },
  updateDoc: store.updateDoc,
}));

const db = {} as never;

beforeEach(() => {
  store.updateDoc.mockReset();
});

describe("group names", () => {
  it("lists each of your groups under its name now, even if someone else renamed it", async () => {
    store.mine = [{ id: "a", name: "Old name" }, { id: "b", name: "Kept" }, { id: "c", name: "Last known" }];
    store.current = { a: "New name", c: "unreadable" };
    expect((await fetchMyGroups(db, "me")).map((group) => group.name)).toEqual(["New name", "Kept", "Last known"]);
  });

  it("renames only the group's name", async () => {
    await renameGroup(db, "a", "Lunch crew");
    expect(store.updateDoc).toHaveBeenCalledWith("groups/a", { name: "Lunch crew" });
  });
});
