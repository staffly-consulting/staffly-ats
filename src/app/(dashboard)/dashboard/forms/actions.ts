"use server";

import { revalidatePath } from "next/cache";

import { permissionError, requireOrgContext } from "@/lib/auth";
import { assertFeature } from "@/lib/entitlements";
import { PERMISSIONS } from "@/lib/permissions";
import { FEATURES } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import { formTemplateSchema } from "@/lib/validations/application-form";

/**
 * Form template CRUD. Same gate as editing a job post (Admin, Recruiter) plus
 * the Pipeline plan, re-checked in every action.
 */

export type TemplateActionResult =
  | { ok: true; id?: string }
  | { ok: false; error: string };

async function guard(): Promise<
  { ok: true; orgId: string } | { ok: false; error: string }
> {
  const context = await requireOrgContext();
  const denied = await permissionError(context, PERMISSIONS.JOB_POST_WRITE);
  if (denied) return denied;
  try {
    await assertFeature(context.orgId, FEATURES.APPLY_LINKS);
  } catch {
    return { ok: false, error: "Application forms require the Pipeline plan or above." };
  }
  return { ok: true, orgId: context.orgId };
}

function done(id?: string): TemplateActionResult {
  revalidatePath("/dashboard/forms");
  return { ok: true, id };
}

export async function saveFormTemplateAction(
  id: string | null,
  input: unknown,
): Promise<TemplateActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  const { orgId } = allowed;

  const parsed = formTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid template." };
  }
  const data = { name: parsed.data.name, fields: parsed.data.form };

  try {
    if (id === null) {
      // The first template an org makes becomes its default: there is no
      // reason to make someone tick a box to use the only option.
      const count = await prisma.formTemplate.count({ where: { orgId } });
      const created = await prisma.formTemplate.create({
        data: { ...data, orgId, isDefault: count === 0 },
        select: { id: true },
      });
      return done(created.id);
    }

    const result = await prisma.formTemplate.updateMany({
      where: { id, orgId },
      data,
    });
    if (result.count === 0) return { ok: false, error: "Template not found." };
    return done(id);
  } catch (cause) {
    console.error("[saveFormTemplateAction] failed", cause);
    return { ok: false, error: "Could not save the template." };
  }
}

export async function deleteFormTemplateAction(
  id: string,
): Promise<TemplateActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;

  try {
    // Jobs hold their own copy of the fields, so deleting a template never
    // changes a live form.
    const result = await prisma.formTemplate.deleteMany({
      where: { id, orgId: allowed.orgId },
    });
    if (result.count === 0) return { ok: false, error: "Template not found." };
    return done();
  } catch (cause) {
    console.error("[deleteFormTemplateAction] failed", cause);
    return { ok: false, error: "Could not delete the template." };
  }
}

export async function setDefaultFormTemplateAction(
  id: string,
): Promise<TemplateActionResult> {
  const allowed = await guard();
  if (!allowed.ok) return allowed;
  const { orgId } = allowed;

  try {
    const exists = await prisma.formTemplate.findFirst({
      where: { id, orgId },
      select: { id: true },
    });
    if (!exists) return { ok: false, error: "Template not found." };

    // One transaction, so there is never a moment with two defaults or none.
    await prisma.$transaction([
      prisma.formTemplate.updateMany({ where: { orgId }, data: { isDefault: false } }),
      prisma.formTemplate.updateMany({ where: { id, orgId }, data: { isDefault: true } }),
    ]);
    return done(id);
  } catch (cause) {
    console.error("[setDefaultFormTemplateAction] failed", cause);
    return { ok: false, error: "Could not change the default template." };
  }
}
