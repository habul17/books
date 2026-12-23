import { describe, expect, it } from "vitest";

import { collectionDay, weeklyCollection } from "./collection";
import type { OpenInvoice, OwingCustomer } from "./late-payments";

const customer = (id: number, balance = 100): OwingCustomer => ({ id, name: `Shop ${id}`, mobile: null, city: null, since: "2026-01-01", balance });
const bill = (customerId: number, date: string, dueDate: string | null = null): OpenInvoice => ({
  id: customerId,
  number: `INV/${customerId}`,
  customerId,
  date,
  dueDate,
  grandTotal: 100,
  newer: 0,
});

describe("collectionDay", () => {
  it("is the day itself on a Saturday, else the Saturday before", () => {
    expect(collectionDay("2026-12-19")).toBe("2026-12-19");
    expect(collectionDay("2026-12-20")).toBe("2026-12-19");
    expect(collectionDay("2026-12-25")).toBe("2026-12-19");
    expect(collectionDay("2026-12-26")).toBe("2026-12-26");
    expect(collectionDay("2027-01-01")).toBe("2026-12-26");
  });
});

describe("weeklyCollection", () => {
  it("lists the 5 who did not pay out of 20", () => {
    const all = Array.from({ length: 20 }, (_, i) => i + 1);
    // 1 to 10 paid in full and owe nothing; 11 to 15 paid a part and still owe.
    const owing = all.slice(10).map((id) => customer(id));
    const open = owing.map((c) => bill(c.id, "2026-12-10"));
    const r = weeklyCollection(owing, open, all.slice(0, 15), "2026-12-23");
    expect(r.day).toBe("2026-12-19");
    expect(r.total).toBe(20);
    expect(r.unpaid.map((p) => p.id).sort((a, b) => a - b)).toEqual([16, 17, 18, 19, 20]);
  });

  it("leaves out bills made on or after the Saturday, but not older ones with a later due date", () => {
    const owing = [customer(1), customer(2), customer(3), customer(4)];
    const open = [bill(1, "2026-12-18"), bill(2, "2026-12-19"), bill(3, "2026-12-21"), bill(4, "2026-12-10", "2026-12-30")];
    expect(weeklyCollection(owing, open, [], "2026-12-23").unpaid.map((p) => p.id)).toEqual([4, 1]);
  });

  it("starts again on the next Saturday", () => {
    const r = weeklyCollection([customer(1)], [bill(1, "2026-12-10")], [], "2026-12-26");
    expect(r).toMatchObject({ day: "2026-12-26", total: 1 });
    expect(r.unpaid).toHaveLength(1);
  });
});
