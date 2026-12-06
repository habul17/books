import { describe, expect, it } from "vitest";

import { parseWithdrawal, readWithdrawals, withdrawnIn, type Withdrawal } from "./withdrawals";

const w = (over: Partial<Withdrawal> = {}): Withdrawal => ({
  id: "w1",
  partner: "dad",
  date: "2026-11-10",
  amount: 5000,
  paidBy: "cash",
  note: "",
  createdAt: "2026-11-10T10:00:00.000Z",
  ...over,
});

describe("parseWithdrawal", () => {
  it("reads a filled form", () => {
    expect(parseWithdrawal({ partner: "ashi", date: "2026-11-05", amount: "₹12,500.50", paidBy: "upi", note: "  rent  " })).toEqual({
      value: { partner: "ashi", date: "2026-11-05", amount: 12500.5, paidBy: "upi", note: "rent" },
    });
  });

  it("rejects a missing partner, a bad date and an empty or zero amount", () => {
    expect(parseWithdrawal({ partner: "", date: "2026-11-05", amount: "1", paidBy: "cash" }).error).toBeTruthy();
    expect(parseWithdrawal({ partner: "dad", date: "05-11-2026", amount: "1", paidBy: "cash" }).error).toMatch(/date/);
    expect(parseWithdrawal({ partner: "dad", date: "2026-11-05", amount: "", paidBy: "cash" }).error).toMatch(/amount/);
    expect(parseWithdrawal({ partner: "dad", date: "2026-11-05", amount: "0", paidBy: "cash" }).error).toMatch(/more than 0/);
    expect(parseWithdrawal({ partner: "dad", date: "2026-11-05", amount: "1.234", paidBy: "cash" }).error).toMatch(/decimals/);
  });
});

describe("readWithdrawals", () => {
  it("keeps good entries, newest first, and skips broken ones", () => {
    const list = readWithdrawals([w({ id: "a", date: "2026-10-01" }), { id: "bad" }, w({ id: "b", date: "2026-11-01" })]);
    expect(list.map((x) => x.id)).toEqual(["b", "a"]);
    expect(readWithdrawals(null)).toEqual([]);
  });
});

describe("withdrawnIn", () => {
  it("adds up each partner's withdrawals inside the dates only", () => {
    const all = [
      w({ id: "a", partner: "dad", amount: 5000, date: "2026-11-01" }),
      w({ id: "b", partner: "dad", amount: 2500.25, date: "2026-11-30" }),
      w({ id: "c", partner: "ashi", amount: 1000, date: "2026-11-15" }),
      w({ id: "d", partner: "ashi", amount: 9999, date: "2026-12-01" }),
    ];
    const r = withdrawnIn(all, "2026-11-01", "2026-11-30");
    expect(r.taken).toEqual({ ashi: 1000, dad: 7500.25 });
    expect(r.list.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps money taken for an expense out of the profit taken, per expense", () => {
    const all = [
      w({ id: "a", partner: "ashi", amount: 1000 }),
      w({ id: "b", partner: "ashi", amount: 2500, expenseId: "rent" }),
      w({ id: "c", partner: "dad", amount: 2500, expenseId: "rent" }),
    ];
    const r = withdrawnIn(all, "2026-11-01", "2026-11-30");
    expect(r.taken).toEqual({ ashi: 1000, dad: 0 });
    expect(r.forExpense).toEqual({ rent: { ashi: 2500, dad: 2500 } });
  });

  it("reads the expense a withdrawal was for", () => {
    expect(parseWithdrawal({ partner: "dad", date: "2026-11-05", amount: "2500", paidBy: "cash", expenseId: "rent" }).value?.expenseId).toBe("rent");
    expect(parseWithdrawal({ partner: "dad", date: "2026-11-05", amount: "2500", paidBy: "cash", expenseId: "" }).value?.expenseId).toBeUndefined();
  });
});
