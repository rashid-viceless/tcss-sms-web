
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

function permissionResponse(
  body: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export async function GET() {
  await connection();

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return permissionResponse(
        { success: false, allowed: false, error: "Unauthorized" },
        401
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("id, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile || !profile.is_active) {
      return permissionResponse(
        { success: false, allowed: false, error: "Active profile required" },
        403
      );
    }

    const { data: roles, error: rolesError } = await supabase
      .from("user_roles")
      .select("role_id")
      .eq("user_id", user.id);

    if (rolesError) {
      return permissionResponse(
        { success: false, allowed: false, error: "Role verification failed" },
        500
      );
    }

    if (!roles || roles.length !== 1) {
      return permissionResponse(
        { success: false, allowed: false, error: "Exactly one role is required" },
        403
      );
    }

    const { data: allowed, error: permissionError } =
      await supabase.rpc("has_notification_sender_permission", {
        p_permission: "send",
      });

    if (permissionError) {
      console.error("Notification sender permission error:", permissionError);

      return permissionResponse(
        { success: false, allowed: false, error: "Permission verification failed" },
        500
      );
    }

    return permissionResponse(
      {
        success: true,
        allowed: allowed === true,
      },
      200
    );
  } catch (error) {
    console.error("Notification sender authorization error:", error);

    return permissionResponse(
      { success: false, allowed: false, error: "Internal server error" },
      500
    );
  }
}
