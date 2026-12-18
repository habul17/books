import { describe, expect, it } from "vitest";

import { billOwed } from "./owed";

describe("billOwed", () => {
  it("is the bill total less the vendor's discount, to the paisa", () => {
    expect(billOwed({ grandTotal: 10_250, discount: 500 })).toBe(9_750);
    expect(billOwed({ grandTotal: 1492.66, discount: 0.33 })).toBe(1492.33);
    expect(billOwed({ grandTotal: 820, discount: 0 })).toBe(820);
  });
});
