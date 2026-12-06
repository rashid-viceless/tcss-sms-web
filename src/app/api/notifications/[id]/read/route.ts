
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  _request: Request,
  context: RouteContext
) {
  await connection();

  try {
    const supabase = await createClient();

    // 1. Authenticate user.
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return failure("Unauthorized. Please log in.", 401);
    }

    // 2. Verify active profile.
    const { data: profile, error: profileError } =
      await supabase
        .from("user_profiles")
        .select("is_active")
        .eq("id", user.id)
        .maybeSingle();

    if (profileError) {
      console.error("Mark-read profile error:", profileError);
      return failure("Unable to verify user profile.", 500);
    }

    if (!profile || profile.is_active !== true) {
      return failure("An active user profile is required.", 403);
    }

    // 3. Require exactly one assigned role.
    const { data: assignments, error: assignmentError } =
      await supabase
        .from("user_roles")
        .select("role_id")
        .eq("user_id", user.id);

    if (assignmentError) {
      console.error("Mark-read role error:", assignmentError);
      return failure("Unable to verify role assignment.", 500);
    }

    if (!assignments || assignments.length !== 1) {
      return failure(
        "Missing or multiple roles assigned.",
        403
      );
    }

    // 4. Validate notification ID.
    const { id } = await context.params;

    if (!UUID_PATTERN.test(id)) {
      return failure("Invalid notification ID.", 400);
    }

    // 5. Mark as read using the approved database RPC.
    // No direct UPDATE or Admin Client is used.
    const { data, error } = await supabase.rpc(
      "mark_notification_read",
      {
        p_notification_id: id,
      }
    );

    if (error) {
      console.error("Mark notification read RPC error:", error);

      if (error.code === "42501") {
        return failure(
          "You are not allowed to access this notification.",
          403
        );
      }

      if (
        ["42883", "PGRST202"].includes(error.code || "")
      ) {
        return failure(
          "Mark-read database function is unavailable.",
          503
        );
      }

      return failure(
        "Unable to mark notification as read.",
        500
      );
    }

    if (data !== true) {
      return failure(
        "Notification not found or unavailable.",
        404
      );
    }

    // 6. Return success only after the RPC succeeds.
    return NextResponse.json(
      {
        success: true,
        message: "Notification marked as read.",
        result: data,
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    console.error(
      "POST /api/notifications/[id]/read error:",
      error
    );

    return failure(
      "Internal server error while marking notification as read.",
      500
    );
  }
}
