// A tea business calls its customers "shops"; every other business says "customers".

export type BusinessKind = "parts" | "tea";

export interface CustomerWords {
  /** "Customers" or "Shops": menu and page titles. */
  plural: string;
  /** "Customer" or "Shop": labels such as "Shop name". */
  one: string;
  /** Lower case, for use inside sentences. */
  lower: string;
}

export function customerWords(kind: BusinessKind): CustomerWords {
  return kind === "tea"
    ? { plural: "Shops", one: "Shop", lower: "shop" }
    : { plural: "Customers", one: "Customer", lower: "customer" };
}
