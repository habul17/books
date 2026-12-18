/** What is owed to the vendor for one bill: its total less the vendor's discount. */
export const billOwed = (b: { grandTotal: number; discount: number }) => Math.round((b.grandTotal - b.discount) * 100) / 100;
