import { describe, expect, it } from "vitest";

import {
  DEFAULT_PARTNERS,
  expenseDates,
  hasEnded,
  parsePartners,
  parseShareExpense,
  readPartners,
  readShareExpenses,
  scheduleLabel,
  scheduleSentence,
  shareProfit,
  type ShareExpense,
} from "./share";

const expense = (over: Partial<ShareExpense> = {}): ShareExpense => ({
  id: "e1",
  name: "Shop rent",
  amounts: { ashi: 1500, dad: 1500 },
  repeat: "monthly",
  start: "2026-11-01",
  end: null,
  ...over,
});

describe("expenseDates", () => {
  it("takes a monthly expense off on the 1st of every month from its start", () => {
    expect(expenseDates(expense(), "2026-11-01", "2026-11-25")).toEqual(["2026-11-01"]);
    expect(expenseDates(expense(), "2026-06-01", "2027-01-31")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
  });

  it("starts mid-month on the start date, then moves to the 1st", () => {
    const e = expense({ start: "2026-11-15" });
    expect(expenseDates(e, "2026-11-01", "2026-11-14")).toEqual([]);
    expect(expenseDates(e, "2026-11-01", "2026-11-30")).toEqual(["2026-11-15"]);
    expect(expenseDates(e, "2026-11-01", "2027-01-10")).toEqual(["2026-11-15", "2026-12-01", "2027-01-01"]);
  });

  it("stops at the end date", () => {
    const e = expense({ end: "2027-01-31" });
    expect(expenseDates(e, "2026-01-01", "2027-12-31")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
    // An end date part way through a month still counts that month (it came off on the 1st).
    expect(expenseDates(expense({ end: "2026-12-10" }), "2026-11-01", "2027-03-31")).toEqual(["2026-11-01", "2026-12-01"]);
  });

  it("counts only the days inside the period", () => {
    expect(expenseDates(expense(), "2026-12-02", "2026-12-31")).toEqual([]);
    expect(expenseDates(expense(), "2026-12-01", "2026-12-01")).toEqual(["2026-12-01"]);
    expect(expenseDates(expense(), "2026-10-01", "2026-10-31")).toEqual([]);
  });

  it("takes a one-time expense off on its date only", () => {
    const e = expense({ repeat: "once", start: "2026-11-05" });
    expect(expenseDates(e, "2026-11-01", "2026-11-30")).toEqual(["2026-11-05"]);
    expect(expenseDates(e, "2026-12-01", "2027-06-30")).toEqual([]);
  });

  it("never counts a monthly expense that ends before it starts", () => {
    expect(expenseDates(expense({ end: "2026-10-01" }), "2026-01-01", "2027-12-31")).toEqual([]);
  });
});

const P = DEFAULT_PARTNERS;

describe("shareProfit", () => {
  it("splits the profit half and half and takes each one's expenses off", () => {
    const s = shareProfit(12000, [expense()], "2026-11-01", "2026-11-25", P);
    expect(s.shares.ashi).toEqual({ pct: 50, share: 6000, expenses: 1500, final: 4500 });
    expect(s.shares.dad).toEqual({ pct: 50, share: 6000, expenses: 1500, final: 4500 });
    expect(s.counted).toEqual({ e1: 1 });
  });

  it("keeps each partner's expenses apart", () => {
    const s = shareProfit(
      10000,
      [expense({ amounts: { ashi: 500 } }), expense({ id: "e2", amounts: { dad: 2000 }, repeat: "once", start: "2026-11-20" })],
      "2026-11-01",
      "2026-11-30",
      P,
    );
    expect(s.shares.ashi).toEqual({ pct: 50, share: 5000, expenses: 500, final: 4500 });
    expect(s.shares.dad).toEqual({ pct: 50, share: 5000, expenses: 2000, final: 3000 });
  });

  it("takes a monthly expense off once for every month in the period", () => {
    const s = shareProfit(60000, [expense({ start: "2026-06-01" })], "2026-06-01", "2026-11-25", P);
    expect(s.shares.ashi).toEqual({ pct: 50, share: 30000, expenses: 9000, final: 21000 });
    expect(s.counted).toEqual({ e1: 6 });
  });

  it("gives the odd paisa to Dad, as before, and can go below zero", () => {
    expect(shareProfit(100.01, [], "2026-11-01", "2026-11-30", P).shares.ashi.share).toBe(50.01);
    expect(shareProfit(100.01, [], "2026-11-01", "2026-11-30", P).shares.dad.share).toBe(50);
    expect(shareProfit(1000, [expense()], "2026-11-01", "2026-11-30", P).shares.ashi.final).toBe(-1000);
  });

  it("splits by each partner's %, the last one taking the odd paisa", () => {
    const three = [
      { id: "a", name: "A", pct: 50 },
      { id: "b", name: "B", pct: 30 },
      { id: "c", name: "C", pct: 20 },
    ];
    const s = shareProfit(1000.01, [], "2026-11-01", "2026-11-30", three);
    expect(s.shares.a.share).toBe(500.01);
    expect(s.shares.b.share).toBe(300);
    expect(s.shares.c.share).toBe(200);
    expect(shareProfit(5000, [], "2026-11-01", "2026-11-30", [{ id: "dad", name: "Dad", pct: 100 }]).shares.dad.share).toBe(5000);
  });

  it("leaves out expenses that do not fall in the period", () => {
    const s = shareProfit(1000, [expense({ start: "2027-01-01" })], "2026-11-01", "2026-11-30", P);
    expect(s.shares.ashi).toEqual({ pct: 50, share: 500, expenses: 0, final: 500 });
    expect(s.counted).toEqual({});
  });
});

describe("schedule text", () => {
  it("describes when an expense comes off", () => {
    expect(scheduleLabel(expense())).toBe("Every month from 01-11-2026");
    expect(scheduleLabel(expense({ end: "2027-01-31" }))).toBe("Every month from 01-11-2026 to 31-01-2027");
    expect(scheduleLabel(expense({ repeat: "once", start: "2026-11-05" }))).toBe("Once, on 05-11-2026");
    expect(scheduleSentence(expense())).toBe("Comes off on the 1st of every month, from 01-11-2026.");
    expect(scheduleSentence(expense({ start: "2026-11-25", end: "2027-01-31" }))).toBe(
      "Comes off on 25-11-2026, then on the 1st of every month until 31-01-2027.",
    );
    expect(scheduleSentence(expense({ repeat: "once", start: "2026-11-05" }))).toBe("Comes off once, on 05-11-2026.");
  });

  it("knows when an expense is over", () => {
    expect(hasEnded(expense(), "2030-01-01")).toBe(false);
    expect(hasEnded(expense({ end: "2027-01-31" }), "2027-02-01")).toBe(true);
    expect(hasEnded(expense({ repeat: "once", start: "2026-11-05" }), "2026-11-05")).toBe(false);
    expect(hasEnded(expense({ repeat: "once", start: "2026-11-05" }), "2026-11-06")).toBe(true);
  });
});

describe("parseShareExpense", () => {
  const form = (over: Record<string, string> = {}) => ({
    name: "  Shop   rent ",
    amount_ashi: "1,500",
    amount_dad: "₹1500.50",
    repeat: "monthly",
    start: "2026-11-01",
    end: "",
    ...over,
  });

  it("reads a monthly expense, with no end date", () => {
    expect(parseShareExpense(form(), P)).toEqual({
      value: { name: "Shop rent", amounts: { ashi: 1500, dad: 1500.5 }, repeat: "monthly", start: "2026-11-01", end: null },
    });
  });

  it("treats an empty amount as nothing taken from that partner", () => {
    expect(parseShareExpense(form({ amount_dad: "" }), P).value?.amounts).toEqual({ ashi: 1500 });
  });

  it("drops the end date of a one-time expense", () => {
    expect(parseShareExpense(form({ repeat: "once", end: "2027-01-31" }), P).value?.end).toBeNull();
  });

  it("rejects what cannot be right", () => {
    expect(parseShareExpense(form({ name: " " }), P).error).toBe("Write what the expense is for");
    expect(parseShareExpense(form({ amount_ashi: "", amount_dad: "0" }), P).error).toBe("Enter an amount for Ashi or Dad");
    expect(parseShareExpense(form({ amount_ashi: "-5" }), P).error).toBe("The amount for Ashi cannot be less than 0");
    expect(parseShareExpense(form({ amount_dad: "abc" }), P).error).toBe("Enter the amount for Dad");
    expect(parseShareExpense(form({ amount_ashi: "1.005" }), P).error).toBe("The amount for Ashi can have at most 2 decimals");
    expect(parseShareExpense(form({ start: "2026-02-30" }), P).error).toBe("Enter a valid start date");
    expect(parseShareExpense(form({ end: "2026-10-31" }), P).error).toBe("The end date must be on or after the start date");
    expect(parseShareExpense(form({ repeat: "weekly" }), P).error).toBe("Choose how often it comes off");
  });
});

describe("readShareExpenses", () => {
  it("keeps good entries, newest start first, and skips broken ones", () => {
    const saved = [expense({ id: "old", start: "2026-01-01" }), { id: "bad", name: "x" }, expense({ id: "new", start: "2026-11-01" })];
    expect(readShareExpenses(saved).map((e) => e.id)).toEqual(["new", "old"]);
    expect(readShareExpenses(null)).toEqual([]);
    expect(readShareExpenses({})).toEqual([]);
  });

  it("reads expenses saved before partners could be set", () => {
    const old = { id: "x", name: "Rent", ashi: 1500, dad: 0, repeat: "monthly", start: "2026-01-01", end: null };
    expect(readShareExpenses([old])[0].amounts).toEqual({ ashi: 1500 });
  });
});

describe("partners", () => {
  const row = (name: string, pct: string, id = "") => ({ id, name, pct });
  let n = 0;
  const newId = () => `p-${++n}`;

  it("keeps ids, gives new partners an id, and needs 100% in all", () => {
    const r = parsePartners([row("Ashi", "50", "ashi"), row(" Murugan  K ", "50")], newId);
    expect(r.value).toEqual([
      { id: "ashi", name: "Ashi", pct: 50 },
      { id: "p-1", name: "Murugan K", pct: 50 },
    ]);
  });

  it("rejects what cannot be right", () => {
    expect(parsePartners([row("A", "60"), row("B", "30")], newId).error).toBe("The % must add up to 100. Now they add up to 90.");
    expect(parsePartners([row("A", "50"), row("a", "50")], newId).error).toBe("a is written twice.");
    expect(parsePartners([row("A", "0"), row("B", "100")], newId).error).toBe("Enter A's % (more than 0).");
    expect(parsePartners([row("", "100")], newId).error).toBe("Write a name for every partner.");
    expect(parsePartners([row("", "")], newId).error).toBe("Add at least one partner.");
  });

  it("falls back when nothing good is saved", () => {
    expect(readPartners(null)).toEqual(DEFAULT_PARTNERS);
    expect(readPartners([{ id: "dad", name: "Dad", pct: 60 }])).toEqual(DEFAULT_PARTNERS);
    expect(readPartners([{ id: "dad", name: "Dad", pct: 100 }])).toEqual([{ id: "dad", name: "Dad", pct: 100 }]);
  });
});
