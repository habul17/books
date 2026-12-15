"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { vendors } from "@/db/schema";
import { isScanMimeType, isVoiceMimeType, SCAN_MAX_BYTES, type ScanMimeType } from "@/lib/bills/scan";
import { parseBillInput } from "@/lib/bills/validation";
import { parseProduct } from "@/lib/catalogue/product-validation";
import { parseVendor } from "@/lib/vendors/validation";
import { isOwner, requireUser } from "@/server/auth";
import { claimScan, scanIdOf } from "@/server/document-writes";
import { applyBillCopy, compareBillCopy, type CopyComparison } from "@/server/bill-copy";
import { BillScanError, scanBill, type BillScanResult } from "@/server/bill-scan";
import { scanUpload, type ScanAnswer } from "@/server/bill-scan/upload";
import { BillInputError, cancelBill, createBill, updateBill, deleteBill } from "@/server/bill-writes";
import { billPriceHistory, type BillPriceHistoryRow, lastBillPrices, pickBillItems, PRICE_CHECK_MAX } from "@/server/bills";
import { createProduct, ProductInputError } from "@/server/product-writes";
import { pickVendorById, pickVendors, type PickedVendor } from "@/server/vendors";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

const idSchema = z.number().int().positive();

function failure(action: string, err: unknown): ActionState {
  if (err instanceof BillInputError) return { error: err.message };
  console.error(`[bills] ${action} failed:`, err instanceof Error ? err.message : err);
  return { error: "Could not save. Please try again." };
}

/** Records a bill (id null) or updates one, then opens it. */
export async function saveBill(id: number | null, input: unknown): Promise<ActionState> {
  const user = await requireUser();
  if (id != null && !idSchema.safeParse(id).success) return { error: "Bill not found." };
  const parsed = parseBillInput(input);
  if (parsed.error !== undefined) return { error: parsed.error };

  let savedId: number;
  try {
    if (id == null) savedId = await createBill(parsed.value, user.id);
    else {
      await updateBill(id, parsed.value, user.id);
      savedId = id;
    }
  } catch (err) {
    return failure("save", err);
  }
  // A scanned paper used to fill the form is attached to what was saved.
  await claimScan(scanIdOf(input), { billId: savedId }, user);
  revalidatePath("/", "layout");
  redirect(`/bills/${savedId}`);
}

export async function cancelBillAction(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can cancel. Please ask the owner." };
  if (!idSchema.safeParse(id).success) return { error: "Bill not found." };
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Please give a reason for cancelling." };
  if (reason.length > 500) return { error: "Reason can be at most 500 characters." };
  try {
    await cancelBill(id, reason, user.id);
  } catch (err) {
    return failure("cancel", err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Reads an uploaded photo or PDF of a vendor's bill and returns a draft to review.
 * Nothing is saved, and the file is not kept.
 */
export async function scanBillAction(formData: FormData): Promise<ScanAnswer<BillScanResult>> {
  const user = await requireUser();
  return scanUpload(formData, "bill", (file) => scanBill(file), { user, folder: "bills", title: "Bill scan" });
}

// Adding what a scanned bill names but the app does not know yet, without leaving the bill.

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Adds the supplier printed on a scanned bill as a vendor (or finds them if already saved). */
export async function addScannedVendor(
  input: unknown,
): Promise<{ vendor: PickedVendor; error?: never } | { error: string; vendor?: never }> {
  await requireUser();
  const raw = (typeof input === "object" && input) || {};
  // Same as the vendor form with only the name and GSTIN typed in; a valid GSTIN fills in the state.
  const empty = Object.fromEntries(
    ["contactPerson", "mobile", "email", "address", "city", "stateCode", "pincode", "openingBalance", "paymentTermsDays", "notes"].map(
      (k) => [k, ""],
    ),
  );
  const parsed = parseVendor({
    ...empty,
    name: str((raw as { name?: unknown }).name),
    gstin: str((raw as { gstin?: unknown }).gstin),
    active: "on",
  });
  if (!parsed.value) return { error: parsed.error };
  try {
    const db = await getDb();
    const sameName = sql`lower(${vendors.name}) = lower(${parsed.value.name})`;
    const [existing] = await db
      .select({ id: vendors.id, active: vendors.active })
      .from(vendors)
      .where(parsed.value.gstin ? eq(vendors.gstin, parsed.value.gstin) : sameName)
      .limit(1);
    if (existing && !existing.active) return { error: "This vendor is switched off. Turn them on in Vendors first." };
    const id = existing?.id ?? (await db.insert(vendors).values(parsed.value).returning({ id: vendors.id }))[0].id;
    const vendor = await pickVendorById(id);
    if (!vendor) return { error: "Could not add the vendor. Please try again." };
    return { vendor };
  } catch (err) {
    console.error("[bills] add scanned vendor failed:", err instanceof Error ? err.message : err);
    return { error: "Could not add the vendor. Please try again." };
  }
}

/** Adds a part read from a scanned bill to the parts list, so the bill row can use it. */
export async function addScannedPart(input: unknown): Promise<
  | { item: { id: number; partNo: string; description: string; unit: string; gstRate: number }; error?: never }
  | { error: string; item?: never }
> {
  await requireUser();
  const raw = ((typeof input === "object" && input) || {}) as Record<string, unknown>;
  const gstRate = typeof raw.gstRate === "number" ? String(raw.gstRate) : "";
  const parsed = parseProduct({
    partNo: str(raw.partNo),
    description: str(raw.description),
    hsn: str(raw.hsn),
    unit: str(raw.unit),
    gstRate,
    active: "on",
  });
  if (!parsed.value) return { error: parsed.error };
  try {
    const id = await createProduct(parsed.value);
    const { partNo, description, unit } = parsed.value;
    return { item: { id, partNo, description, unit, gstRate: Number(gstRate) } };
  } catch (err) {
    if (err instanceof ProductInputError) return { error: err.message };
    console.error("[bills] add scanned part failed:", err instanceof Error ? err.message : err);
    return { error: "Could not add the part. Please try again." };
  }
}

// Lookups for the bill editor. They only read data.

export async function findVendors(query: unknown) {
  return pickVendors(typeof query === "string" ? query : "");
}

export async function findBillItems(query: unknown) {
  return pickBillItems(typeof query === "string" ? query : "");
}

/** Deletes it for good, then goes back to the list. Owner only. */
export async function deleteBillAction(id: number): Promise<ActionState & { href?: string }> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return { error: "Not found." };
  if (!isOwner(user)) return { error: "Only the owner can delete. Please ask the owner." };
  try {
    await deleteBill(id);
  } catch (err) {
    return failure("delete", err);
  }
  revalidatePath("/", "layout");
  return { href: "/bills" };
}

const priceCheckSchema = z.object({
  productIds: z.array(idSchema).max(PRICE_CHECK_MAX),
  exceptBillId: idSchema.nullable(),
});

/** Each part's rate on the last saved bill, to show what changed on this one. */
export async function lastBillPricesAction(productIds: number[], exceptBillId: number | null) {
  const parsed = priceCheckSchema.safeParse({ productIds, exceptBillId });
  if (!parsed.success) return {};
  try {
    return await lastBillPrices(parsed.data.productIds, parsed.data.exceptBillId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("[bills] price check failed:", err instanceof Error ? err.message : err);
    return {};
  }
}

const priceHistorySchema = z.object({ productId: idSchema, exceptBillId: idSchema.nullable() });

/** Every earlier bill a part was bought on. Owner only (purchase prices); null for staff. */
export async function billPriceHistoryAction(
  productId: number,
  exceptBillId: number | null,
): Promise<BillPriceHistoryRow[] | null> {
  try {
    if (!isOwner(await requireUser())) return null;
    const parsed = priceHistorySchema.safeParse({ productId, exceptBillId });
    if (!parsed.success) return [];
    return await billPriceHistory(parsed.data.productId, parsed.data.exceptBillId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("[bills] price history failed:", err instanceof Error ? err.message : err);
    return [];
  }
}

// Updating a saved bill from the vendor's new copy.

/** Photos (the pages of one bill) or one PDF that can be read together in one request. */
const COPY_MAX_FILES = 4;

/**
 * Owner only. Reads the vendor's new copy of a saved bill (up to 4 photos, or a PDF) and
 * returns how it differs from the bill. Nothing is saved, and the files are not kept.
 */
export async function readBillCopyAction(
  billId: number,
  formData: FormData,
): Promise<{ comparison: CopyComparison; error?: never } | { error: string; comparison?: never }> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can update a saved bill. Please ask the owner." };
  if (!idSchema.safeParse(billId).success) return { error: "Bill not found." };
  const picked = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!picked.length) return { error: "Choose the photos or the PDF of the new bill." };
  if (picked.length > COPY_MAX_FILES) return { error: `Choose at most ${COPY_MAX_FILES} photos of one bill.` };
  if (picked.some((f) => !isScanMimeType(f.type) || isVoiceMimeType(f.type))) {
    return { error: "Use photos (JPG or PNG) or a PDF of the bill." };
  }
  if (picked.reduce((s, f) => s + f.size, 0) > SCAN_MAX_BYTES) {
    return { error: "These files are too big together. Use smaller photos, or fewer pages at a time." };
  }
  try {
    const files = await Promise.all(
      picked.map(async (f) => ({ data: Buffer.from(await f.arrayBuffer()).toString("base64"), mimeType: f.type as ScanMimeType })),
    );
    return { comparison: await compareBillCopy(billId, files) };
  } catch (err) {
    if (err instanceof BillScanError || err instanceof BillInputError) return { error: err.message };
    console.error("[bills] reading the new copy failed:", err instanceof Error ? err.message : err);
    return { error: "Could not read the new copy. Please try again." };
  }
}

const acceptedSchema = z
  .array(
    z.object({
      productId: z.number().int().positive(),
      newQty: z.number().min(0).max(1_000_000),
      newRate: z.number().min(0).max(1_000_000_000).nullable(),
      gstRate: z.number().min(0).max(100),
    }),
  )
  .min(1, "Choose at least one change to make.")
  .max(300);

/** Owner only. Makes the chosen changes from the new copy, all together or not at all. */
export async function applyBillCopyAction(billId: number, accepted: unknown): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can update a saved bill. Please ask the owner." };
  if (!idSchema.safeParse(billId).success) return { error: "Bill not found." };
  const parsed = acceptedSchema.safeParse(accepted);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the changes." };
  try {
    await applyBillCopy(billId, parsed.data, user.id);
  } catch (err) {
    return failure("update from copy", err);
  }
  revalidatePath("/", "layout");
  redirect(`/bills/${billId}?updated=copy`);
}
