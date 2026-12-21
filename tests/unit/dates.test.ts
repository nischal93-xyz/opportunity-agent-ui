import { describe, expect, it } from "vitest";
import { daysBetween, isoDateInZone, localIsoDate, longDate, resolveToday } from "../../src/core/dates.ts";
import { statusOf } from "../../src/core/opportunities.ts";
import { base } from "../fixtures/opportunities.synthetic.ts";

describe("date-only helpers", () => {
  it("formats YYYY-MM-DD without any time zone shift", () => {
    expect(longDate("2026-12-21")).toBe("December 21, 2026");
    expect(longDate("2027-01-01")).toBe("January 1, 2027");
  });

  it("reads today's date in the user's zone, not UTC", () => {
    const evening = new Date("2026-12-22T03:30:00Z"); // 10:30 pm Dec 21 in New York
    expect(isoDateInZone("America/New_York", evening)).toBe("2026-12-21");
    expect(isoDateInZone("UTC", evening)).toBe("2026-12-22");
    expect(isoDateInZone("Asia/Kathmandu", new Date("2026-12-21T19:00:00Z"))).toBe("2026-12-22");
    expect(localIsoDate(new Date(2026, 11, 21, 23, 59))).toBe("2026-12-21");
  });

  it("counts calendar days across DST and year ends", () => {
    expect(daysBetween("2026-12-21", "2027-01-05")).toBe(15);
    expect(daysBetween("2027-03-13", "2027-03-15")).toBe(2); // U.S. DST starts Mar 14, 2027
    expect(daysBetween("2027-01-05", "2026-12-21")).toBe(-15);
  });

  it("gives the same days-left the user sees on their own calendar", () => {
    const o = { ...base, deadline: "2027-01-05" };
    expect(statusOf(o, isoDateInZone("America/Los_Angeles", new Date("2026-12-22T07:30:00Z")))).toEqual({ status: "open", days_left: 15 });
  });

  it("accepts a client date only within a day of the server's UTC date", () => {
    const now = new Date("2026-12-22T03:30:00Z");
    expect(resolveToday("2026-12-21", now)).toBe("2026-12-21");
    expect(resolveToday("2026-12-23", now)).toBe("2026-12-23");
    expect(resolveToday("2026-12-25", now)).toBe("2026-12-21"); // ignored, New York fallback
    expect(resolveToday("garbage", now)).toBe("2026-12-21");
    expect(resolveToday(undefined, now, "UTC")).toBe("2026-12-22");
  });
});
