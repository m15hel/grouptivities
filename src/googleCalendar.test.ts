import { afterEach, describe, expect, it, vi } from "vitest";
import { eventsToBusyBlocks, updateInGoogleCalendar, type GoogleEvent } from "./googleCalendar";

const timed = (summary: string, extra: Partial<GoogleEvent> = {}): GoogleEvent => ({
  summary,
  start: { dateTime: "2026-10-08T14:00:00-05:00" },
  end: { dateTime: "2026-10-08T16:00:00-05:00" },
  ...extra,
});

describe("eventsToBusyBlocks", () => {
  it("keeps a normal event with its name and times", () => {
    expect(eventsToBusyBlocks([timed("Study group")], "me")).toEqual([
      {
        person: "me",
        title: "Study group",
        start: new Date("2026-10-08T14:00:00-05:00"),
        end: new Date("2026-10-08T16:00:00-05:00"),
      },
    ]);
  });

  it("skips events marked free, cancelled, or declined", () => {
    const events = [
      timed("Optional reading", { transparency: "transparent" }),
      timed("Cancelled", { status: "cancelled" }),
      timed("Declined meeting", { attendees: [{ self: true, responseStatus: "declined" }] }),
    ];
    expect(eventsToBusyBlocks(events, "me")).toEqual([]);
  });

  it("keeps an event someone else declined", () => {
    const event = timed("Team call", { attendees: [{ self: false, responseStatus: "declined" }, { self: true, responseStatus: "accepted" }] });
    expect(eventsToBusyBlocks([event], "me")).toHaveLength(1);
  });

  it("hides the name of a private event", () => {
    expect(eventsToBusyBlocks([timed("Doctor", { visibility: "private" })], "me")[0].title).toBe("Busy");
  });

  it("reads an all-day event as local midnight to midnight", () => {
    const allDay: GoogleEvent = { summary: "Trip", start: { date: "2026-10-08" }, end: { date: "2026-10-09" } };
    const [block] = eventsToBusyBlocks([allDay], "me");
    expect(block.start).toEqual(new Date(2026, 9, 8));
    expect(block.end).toEqual(new Date(2026, 9, 9));
  });

  it("gives untitled events a placeholder name", () => {
    expect(eventsToBusyBlocks([timed("  ")], "me")[0].title).toBe("(No title)");
  });
});

describe("updateInGoogleCalendar", () => {
  afterEach(() => vi.unstubAllGlobals());

  const details = { title: "Trip", location: "Chicago", notes: "", start: new Date(2026, 10, 6, 18), end: new Date(2026, 10, 8, 14) };

  it("sends the new details to the copy of the event on the calendar", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    await updateInGoogleCalendar("token", "abc123", details, "From your group");
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/events\/abc123$/);
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toMatchObject({ summary: "Trip", location: "Chicago", end: { dateTime: details.end.toISOString() } });
  });

  it("says so when Google refuses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    await expect(updateInGoogleCalendar("token", "abc123", details, "")).rejects.toThrow(/403/);
  });
});
