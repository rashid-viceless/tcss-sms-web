import "server-only";

import { NextResponse } from "next/server";
import {
  databaseFailure,
  failure,
  getAcademicManager,
  isSameOrigin,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";
import {
  isResultCardOrientation,
  validateResultCardLayout,
} from "@/lib/result-card-templates";

const templateFields =
  "id, template_name, orientation, layout, is_default, created_at, updated_at";

function validName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 100
  );
}

export async function listResultCardTemplates() {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;
  const { data, error } = await actor.supabase
    .from("result_card_templates")
    .select(templateFields)
    .order("updated_at", { ascending: false });
  if (error) return databaseFailure(error, "load result card templates");
  if (
    (data || []).some(
      (item) =>
        !isResultCardOrientation(item.orientation) ||
        !validateResultCardLayout(item.layout)
    )
  ) {
    console.error("Saved result card template data failed validation.");
    return failure("A saved result card template has invalid layout data.", 500);
  }
  return NextResponse.json(
    { templates: data || [], can_manage: true },
    { headers: noStoreHeaders() }
  );
}

export async function createResultCardTemplate(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body;
  if (
    !body ||
    !validName(body.template_name) ||
    !isResultCardOrientation(body.orientation) ||
    !validateResultCardLayout(body.layout)
  ) {
    return failure("Provide a valid template name, page orientation, and layout.", 400);
  }
  if (JSON.stringify(body.layout).length > 250_000) {
    return failure("The result card layout is too large.", 413);
  }

  const { data, error } = await actor.supabase
    .from("result_card_templates")
    .insert({
      template_name: body.template_name.trim(),
      orientation: body.orientation,
      layout: body.layout,
      created_by: actor.userId,
    })
    .select(templateFields)
    .single();
  if (error) return databaseFailure(error, "create result card template");
  return NextResponse.json(
    { template: data },
    { status: 201, headers: noStoreHeaders() }
  );
}

export async function updateResultCardTemplate(
  request: Request,
  templateId: string
) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  if (!isUuid(templateId)) return failure("Select a valid result card template.", 400);
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body;
  if (!body) return failure("Provide valid template changes.", 400);

  if (Object.hasOwn(body, "is_default")) {
    if (body.is_default !== true || Object.keys(body).length !== 1) {
      return failure("Set the default template as a separate action.", 400);
    }
    const { error } = await actor.supabase.rpc(
      "set_default_result_card_template",
      { p_template_id: templateId }
    );
    if (error) return databaseFailure(error, "set default result card template");
  } else {
    const updates: {
      template_name?: string;
      orientation?: "portrait" | "landscape";
      layout?: Record<string, unknown>;
    } = {};
    if (Object.hasOwn(body, "template_name")) {
      if (!validName(body.template_name)) {
        return failure("Template name must be between 1 and 100 characters.", 400);
      }
      updates.template_name = body.template_name.trim();
    }
    if (Object.hasOwn(body, "orientation")) {
      if (!isResultCardOrientation(body.orientation)) {
        return failure("Choose portrait or landscape orientation.", 400);
      }
      updates.orientation = body.orientation;
    }
    if (Object.hasOwn(body, "layout")) {
      if (
        !validateResultCardLayout(body.layout) ||
        JSON.stringify(body.layout).length > 250_000
      ) {
        return failure("The result card layout is invalid or too large.", 400);
      }
      updates.layout = body.layout;
    }
    if (Object.keys(updates).length === 0) {
      return failure("No template changes were supplied.", 400);
    }
    const { data: updated, error } = await actor.supabase
      .from("result_card_templates")
      .update(updates)
      .eq("id", templateId)
      .select("id")
      .maybeSingle();
    if (error) return databaseFailure(error, "update result card template");
    if (!updated) return failure("Result card template was not found.", 404);
  }

  const { data, error } = await actor.supabase
    .from("result_card_templates")
    .select(templateFields)
    .eq("id", templateId)
    .maybeSingle();
  if (error) return databaseFailure(error, "load updated result card template");
  if (!data) return failure("Result card template was not found.", 404);
  if (
    !isResultCardOrientation(data.orientation) ||
    !validateResultCardLayout(data.layout)
  ) {
    console.error("Updated result card template failed validation.");
    return failure("The saved result card template has invalid layout data.", 500);
  }
  return NextResponse.json({ template: data }, { headers: noStoreHeaders() });
}

export async function deleteResultCardTemplate(
  request: Request,
  templateId: string
) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  if (!isUuid(templateId)) return failure("Select a valid result card template.", 400);
  const { data, error } = await actor.supabase
    .from("result_card_templates")
    .delete()
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error) return databaseFailure(error, "delete result card template");
  if (!data) return failure("Result card template was not found.", 404);
  return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
}
