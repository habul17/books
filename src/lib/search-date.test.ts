import { describe, expect, it } from "vitest";

import { isoOf, parseSearchDate } from "./search-date";

describe("parseSearchDate", () => {
  it("reads the date as the app shows it, day first", () => {
    expect(parseSearchDate("17-12-2026")).toEqual({ day: 17, month: 12, year: 2026 });
    expect(parseSearchDate("05-01-2026")).toEqual({ day: 5, month: 1, year: 2026 });
  });

  it("accepts slashes, dots, short years and ISO dates", () => {
    expect(parseSearchDate("17/12/2026")).toEqual({ day: 17, month: 12, year: 2026 });
    expect(parseSearchDate("17.12.2026")).toEqual({ day: 17, month: 12, year: 2026 });
    expect(parseSearchDate("5/1/26")).toEqual({ day: 5, month: 1, year: 2026 });
    expect(parseSearchDate("2026-12-17")).toEqual({ day: 17, month: 12, year: 2026 });
  });

  it("reads day and month without a year as any year", () => {
    expect(parseSearchDate("17-12")).toEqual({ day: 17, month: 12, year: null });
    expect(parseSearchDate("17/12")).toEqual({ day: 17, month: 12, year: null });
    expect(parseSearchDate("29-02")).toEqual({ day: 29, month: 2, year: null });
  });

  it("rejects dates that do not exist", () => {
    expect(parseSearchDate("31-02-2026")).toBeNull();
    expect(parseSearchDate("29-02-2025")).toBeNull();
    expect(parseSearchDate("12-13-2026")).toBeNull();
    expect(parseSearchDate("0-12-2026")).toBeNull();
  });

  it("leaves numbers and other words alone", () => {
    for (const word of ["26-27", "0017", "2026", "INV/26-27/0001", "1.5", "Rajaram", "17-12-1999", "9876543210"]) {
      expect(parseSearchDate(word)).toBeNull();
    }
  });

  it("writes a dated match as YYYY-MM-DD", () => {
    expect(isoOf({ day: 5, month: 1, year: 2026 })).toBe("2026-01-05");
  });
});
