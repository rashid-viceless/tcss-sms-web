import "server-only";

import { createClient } from "@/lib/supabase/server";

type IdDocumentPermission = "view" | "manage" | "design_read";

async function authorizeIdDocumentPermission(permission: IdDocumentPermission) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      user: null,
      error: "Unauthorized. Please log in.",
      status: 401,
    } as const;
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("ID document profile verification error:", profileError);
  }

  if (profileError || !profile?.is_active) {
    return {
      supabase: null,
      user: null,
      error: "An active user profile is required.",
      status: 403,
    } as const;
  }

  const permissions =
    permission === "design_read" ? ["view", "manage"] : [permission];
  let hasPermission = false;
  for (const permissionName of permissions) {
    const { data, error: permissionError } = await supabase.rpc(
      "has_permission",
      {
        p_module_name: "settings",
        p_permission_name: permissionName,
      }
    );

    if (permissionError) {
      console.error("ID document permission verification error:", permissionError);
      return {
        supabase: null,
        user: null,
        error: "Unable to verify ID Document permissions.",
        status: 500,
      } as const;
    }

    if (data === true) {
      hasPermission = true;
      break;
    }
  }

  if (!hasPermission) {
    return {
      supabase: null,
      user: null,
      error:
        permission === "manage"
          ? "Settings management permission required."
          : permission === "design_read"
            ? "Settings view or management permission required."
            : "Settings view permission required.",
      status: 403,
    } as const;
  }

  return {
    supabase,
    user,
    error: null,
    status: 200,
  } as const;
}

export async function authorizeIdDocumentViewer() {
  return authorizeIdDocumentPermission("view");
}

export async function authorizeIdDocumentDesignReader() {
  return authorizeIdDocumentPermission("design_read");
}

export async function authorizeIdDocumentManager() {
  return authorizeIdDocumentPermission("manage");
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}
