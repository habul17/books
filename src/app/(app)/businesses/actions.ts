"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { BUSINESS_VIEW_COOKIE } from "@/lib/business-cookie";
import { BUSINESS_COOKIE, requireUser } from "@/server/auth";
import { BusinessInputError, createBusiness } from "@/server/businesses";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

/** Opens another business. Only one the person has access to; the cookie is checked again on every request. */
export async function switchBusiness(formData: FormData) {
  const me = await requireUser();
  const id = Number(formData.get("business"));
  if (!me.businesses.some((b) => b.id === id)) return;
  const store = await cookies();
  const options = { secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;
  store.set(BUSINESS_COOKIE, String(id), { ...options, httpOnly: true });
  // Lets other open tabs notice the switch and reload.
  store.set(BUSINESS_VIEW_COOKIE, String(id), { ...options, httpOnly: false });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function addBusiness(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireUser();
  if (!me.isAdmin) return { error: "Only the owner can add a business." };
  try {
    await createBusiness({ name: formData.get("name"), gstMode: formData.get("gstMode"), kind: formData.get("kind") }, me.id);
  } catch (err) {
    if (err instanceof BusinessInputError) return { error: err.message };
    console.error("[businesses] create failed:", err instanceof Error ? err.message : "unknown error");
    return { error: "Could not create the business. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/businesses");
}
