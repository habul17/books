import { describe, expect, it } from "vitest";

import { areaMatches, editDistance, matchingAreas } from "./area-match";

describe("areaMatches", () => {
  it("finds the area from a close spelling", () => {
    expect(areaMatches("sundrapuram", "Sundarapuram")).toBe(true);
    expect(areaMatches("Sundarapuram", "Sundrapuram")).toBe(true);
    expect(areaMatches("kuniamuthur", "Kuniyamuthur")).toBe(true);
  });

  it("ignores case, spaces and dots", () => {
    expect(areaMatches("rs puram", "R.S. Puram")).toBe(true);
    expect(areaMatches("RSPURAM", "R S Puram")).toBe(true);
  });

  it("finds the area while it is still being typed", () => {
    expect(areaMatches("sundar", "Sundarapuram")).toBe(true);
    expect(areaMatches("sundra", "Sundarapuram")).toBe(true);
  });

  it("does not match different areas", () => {
    expect(areaMatches("sundarapuram", "Saibaba Colony")).toBe(false);
    expect(areaMatches("ukkadam", "Gandhipuram")).toBe(false);
    expect(areaMatches("puram", "Gandhipuram")).toBe(false);
    expect(areaMatches("raja", "Ramanathapuram")).toBe(false);
    expect(areaMatches("gana", "Gandhipuram")).toBe(false);
  });

  it("needs at least three letters", () => {
    expect(areaMatches("su", "Sundarapuram")).toBe(false);
    expect(areaMatches("", "Sundarapuram")).toBe(false);
  });
});

describe("matchingAreas", () => {
  it("returns every known area the text names", () => {
    const areas = ["Sundarapuram", "Sundrapuram", "Kovaipudur", "Ukkadam"];
    expect(matchingAreas("sundarapuram", areas)).toEqual(["Sundarapuram", "Sundrapuram"]);
  });
});

describe("editDistance", () => {
  it("counts single-letter changes", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("same", "same")).toBe(0);
  });
});
