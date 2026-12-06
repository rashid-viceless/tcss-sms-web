import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isNotificationCategory,
  isNotificationChannel,
  validateNotificationTemplateContent,
} from "@/lib/notification-templates";

const templateFields =
  "id, template_name, channel, category, title, body, is_default, created_at, updated_at";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSize = 200;
type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type Permission = "view" | "manage";

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function permissionFailure(error: { code?: string }) {
  if (error.code === "PGRST202" || error.code === "42883") {
    return failure(
      "Notification template permissions are not installed. Review and apply the notification template migration first.",
      503
    );
  }
  return failure("Unable to verify notification template permissions.", 500);
}

function noStoreHeaders() {
  return { "Cache-Control": "private, no-store", Vary: "Cookie" };
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function authorize(
  supabase: SupabaseClient,
  permission: Permission
): Promise<{
  error: NextResponse | null;
  userId: string | null;
  canManage: boolean;
}> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return {
      error: failure("Unauthorized. Please log in.", 401),
      userId: null,
      canManage: false,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Notification template profile lookup error:", profileError);
    return {
      error: failure("Unable to verify the active user profile.", 500),
      userId: null,
      canManage: false,
    };
  }
  if (!profile?.is_active) {
    return {
      error: failure("An active user profile is required.", 403),
      userId: null,
      canManage: false,
    };
  }

  const { data: allowed, error: permissionError } = await supabase.rpc(
    "has_notification_template_permission",
    { p_permission: permission }
  );
  if (permissionError) {
    console.error("Notification template permission lookup error:", permissionError);
    return {
      error: permissionFailure(permissionError),
      userId: null,
      canManage: false,
    };
  }
  if (allowed !== true) {
    return {
      error: failure(
        permission === "manage"
          ? "Notification template management is not available."
          : "Notification template access is not available.",
        403
      ),
      userId: null,
      canManage: false,
    };
  }
  let canManage = permission === "manage";
  if (permission === "view") {
    const { data: canManageResult, error: managePermissionError } =
      await supabase.rpc("has_notification_template_permission", {
        p_permission: "manage",
      });
    if (managePermissionError) {
      console.error(
        "Notification template management permission lookup error:",
        managePermissionError
      );
      return {
        error: permissionFailure(managePermissionError),
        userId: null,
        canManage: false,
      };
    }
    canManage = canManageResult === true;
  }
  return { error: null, userId: user.id, canManage };
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Notification template ${operation} error:`, error);
  if (error.code === "42501") {
    return failure("The database denied this notification template operation.", 403);
  }
  if (error.code === "23505") {
    return failure(
      "A template with this name already exists in the selected channel and category.",
      409
    );
  }
  if (error.code === "23503") {
    return failure("The selected notification template is unavailable.", 404);
  }
  if (
    ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(
      error.code || ""
    )
  ) {
    return failure(
      "Notification template storage is not installed. Review and apply the notification template migration first.",
      503
    );
  }
  return failure(`Unable to ${operation}.`, 500);
}

async function readJsonObject(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > 50_000) {
    return { body: null, response: failure("Template request is too large.", 413) };
  }
  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return {
      body: null,
      response: failure("Content-Type must be application/json.", 415),
    };
  }
  try {
    const value: unknown = await request.json();
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return {
        body: null,
        response: failure("Request body must be a JSON object.", 400),
      };
    }
    return { body: value as Record<string, unknown>, response: null };
  } catch {
    return { body: null, response: failure("Invalid JSON request body.", 400) };
  }
}

function validName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 100 &&
    !/[<>]/.test(value)
  );
}

function validTemplateBody(body: Record<string, unknown>) {
  if (
    !validName(body.template_name) ||
    !isNotificationChannel(body.channel) ||
    !isNotificationCategory(body.category)
  ) {
    return null;
  }
  const content = validateNotificationTemplateContent({
    channel: body.channel,
    category: body.category,
    title: body.title,
    body: body.body,
  });
  return content ? { name: body.template_name.trim(), ...content } : null;
}

export async function listNotificationTemplates(request: Request) {
  const supabase = await createClient();
  const access = await authorize(supabase, "view");
  if (access.error) return access.error;
  const params = new URL(request.url).searchParams;
  const channel = params.get("channel");
  const category = params.get("category");
  const query = (params.get("q") || "").trim();
  if (channel && !isNotificationChannel(channel)) {
    return failure("Choose a valid notification channel.", 400);
  }
  if (category && !isNotificationCategory(category)) {
    return failure("Choose a valid notification category.", 400);
  }
  if (query.length > 100 || /[\u0000-\u001f\u007f]/.test(query)) {
    return failure("Template search must be 100 printable characters or fewer.", 400);
  }
  let builder = supabase
    .from("notification_templates")
    .select(templateFields, { count: "exact" })
    .order("channel", { ascending: true })
    .order("category", { ascending: true })
    .order("template_name", { ascending: true })
    .range(0, pageSize - 1);
  if (channel) builder = builder.eq("channel", channel);
  if (category) builder = builder.eq("category", category);
  if (query) {
    const escaped = query.replace(/[^a-z0-9\s-]/gi, "");
    if (!escaped.trim()) {
      return NextResponse.json(
        { templates: [], total: 0, has_more: false, can_manage: access.canManage },
        { headers: noStoreHeaders() }
      );
    }
    builder = builder.or(
      `template_name.ilike.%${escaped}%,body.ilike.%${escaped}%`
    );
  }
  const { data, error, count } = await builder;
  if (error) return databaseFailure(error, "load templates");
  return NextResponse.json(
    {
      templates: data || [],
      total: count || 0,
      has_more: (count || 0) > pageSize,
      can_manage: access.canManage,
    },
    { headers: noStoreHeaders() }
  );
}

export async function createNotificationTemplate(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const supabase = await createClient();
  const access = await authorize(supabase, "manage");
  if (access.error) return access.error;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Provide a notification template.", 400);
  const validated = validTemplateBody(parsed.body);
  if (!validated) {
    return failure(
      "Template content is invalid for this channel/category. Check the title, length, and allowed placeholders.",
      400
    );
  }
  const { data, error } = await supabase
    .from("notification_templates")
    .insert({
      template_name: validated.name,
      channel: parsed.body.channel,
      category: parsed.body.category,
      title: validated.title,
      body: validated.body,
      created_by: access.userId,
    })
    .select(templateFields)
    .single();
  if (error) return databaseFailure(error, "create template");
  return NextResponse.json(
    { template: data },
    { status: 201, headers: noStoreHeaders() }
  );
}

export async function updateNotificationTemplate(
  request: Request,
  id: string
) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const supabase = await createClient();
  const access = await authorize(supabase, "manage");
  if (access.error) return access.error;
  if (!uuidPattern.test(id)) return failure("Select a valid template.", 400);
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const body = parsed.body;
  if (!body) return failure("Provide valid template changes.", 400);

  if (Object.prototype.hasOwnProperty.call(body, "is_default")) {
    if (body.is_default !== true || Object.keys(body).length !== 1) {
      return failure("Set the default template as a separate action.", 400);
    }
    const { error } = await supabase.rpc(
      "set_default_notification_template",
      { p_template_id: id }
    );
    if (error) return databaseFailure(error, "set default template");
  } else {
    const { data: existing, error: existingError } = await supabase
      .from("notification_templates")
      .select("channel, category, template_name, title, body")
      .eq("id", id)
      .maybeSingle();
    if (existingError) return databaseFailure(existingError, "load template");
    if (!existing) return failure("Notification template was not found.", 404);

    const candidate = {
      template_name: body.template_name ?? existing.template_name,
      channel: existing.channel,
      category: existing.category,
      title: body.title ?? existing.title,
      body: body.body ?? existing.body,
    };
    const validated = validTemplateBody(candidate);
    if (!validated) {
      return failure(
        "Template changes are invalid for this channel/category. Check the title, length, and allowed placeholders.",
        400
      );
    }
    const { data, error } = await supabase
      .from("notification_templates")
      .update({
        template_name: validated.name,
        title: validated.title,
        body: validated.body,
      })
      .eq("id", id)
      .select(templateFields)
      .maybeSingle();
    if (error) return databaseFailure(error, "update template");
    if (!data) return failure("Notification template was not found.", 404);
    return NextResponse.json({ template: data }, { headers: noStoreHeaders() });
  }

  const { data, error } = await supabase
    .from("notification_templates")
    .select(templateFields)
    .eq("id", id)
    .maybeSingle();
  if (error) return databaseFailure(error, "load updated template");
  if (!data) return failure("Notification template was not found.", 404);
  return NextResponse.json({ template: data }, { headers: noStoreHeaders() });
}

export async function deleteNotificationTemplate(request: Request, id: string) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const supabase = await createClient();
  const access = await authorize(supabase, "manage");
  if (access.error) return access.error;
  if (!uuidPattern.test(id)) return failure("Select a valid template.", 400);
  const { data, error } = await supabase
    .from("notification_templates")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return databaseFailure(error, "delete template");
  if (!data) return failure("Notification template was not found.", 404);
  return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
}
