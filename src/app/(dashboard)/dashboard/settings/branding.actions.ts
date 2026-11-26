"use server";

import { revalidatePath } from "next/cache";

import { permissionError, requireOrgContext } from "@/lib/auth";
import { assertFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import {
  brandingLogoObjectPath,
  deleteObject,
  uploadObject,
} from "@/lib/storage";
import {
  MAX_LOGO_BYTES,
  brandingSchema,
  sniffLogoType,
} from "@/lib/validations/branding";

/**
 * Org branding: text fields, and the logo.
 *
 * Every action re-checks role (ADMIN) and plan (Pipeline+) here, at the point
 * of mutation — the settings card hiding its controls is a courtesy only.
 */

export type BrandingActionResult = { ok: true } | { ok: false; error: string };

async function guard(): Promise<
  { ok: true; orgId: string } | { ok: false; error: string }
> {
  const context = await requireOrgContext();

  const denied = await permissionError(context, PERMISSIONS.BRANDING_MANAGE);
  if (denied) return denied;

  try {
    await assertFeature(context.orgId, FEATURES.BRANDED_PROFILES);
  } catch {
    return {
      ok: false,
      error: "Branding requires the Pipeline plan or above.",
    };
  }

  return { ok: true, orgId: context.orgId };
}

export async function updateBrandingAction(
  input: unknown,
): Promise<BrandingActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;

  const parsed = brandingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid branding.",
    };
  }

  try {
    await prisma.organization.update({
      where: { id: allowed.orgId },
      data: {
        brandDisplayName: parsed.data.displayName,
        brandColor: parsed.data.color,
        brandFooterText: parsed.data.footerText,
      },
    });
  } catch (cause) {
    console.error("[updateBrandingAction] failed", cause);
    return { ok: false, error: "Could not save branding." };
  }

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

/** Expects a `logo` file field. PNG or JPEG, at most 1 MB. */
export async function uploadBrandLogoAction(
  formData: FormData,
): Promise<BrandingActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  const { orgId } = allowed;

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose an image to upload." };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { ok: false, error: "The logo must be 1 MB or smaller." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffLogoType(bytes);
  if (!type) {
    return { ok: false, error: "The logo must be a PNG or JPEG image." };
  }

  try {
    const previous = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { brandLogoKey: true },
    });

    const stored = await uploadObject(
      brandingLogoObjectPath(orgId, type.extension),
      bytes,
      type.contentType,
    );

    await prisma.organization.update({
      where: { id: orgId },
      data: { brandLogoKey: stored.key },
    });

    // Only once the row points at the new file. The prefix check is belt and
    // braces: the key came from this org's own row.
    if (
      previous?.brandLogoKey &&
      previous.brandLogoKey !== stored.key &&
      previous.brandLogoKey.includes(`/${orgId}/_branding/`)
    ) {
      await deleteObject(previous.brandLogoKey);
    }
  } catch (cause) {
    console.error("[uploadBrandLogoAction] failed", cause);
    return { ok: false, error: "Could not upload the logo." };
  }

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

export async function removeBrandLogoAction(): Promise<BrandingActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  const { orgId } = allowed;

  try {
    const previous = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { brandLogoKey: true },
    });
    if (!previous?.brandLogoKey) return { ok: true };

    await prisma.organization.update({
      where: { id: orgId },
      data: { brandLogoKey: null },
    });

    if (previous.brandLogoKey.includes(`/${orgId}/_branding/`)) {
      await deleteObject(previous.brandLogoKey);
    }
  } catch (cause) {
    console.error("[removeBrandLogoAction] failed", cause);
    return { ok: false, error: "Could not remove the logo." };
  }

  revalidatePath("/dashboard/settings");
  return { ok: true };
}
