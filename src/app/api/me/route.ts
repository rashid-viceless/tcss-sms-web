
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  await connection();

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      console.error("Authentication error:", authError);

      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const {
      data: profile,
      error: profileError,
    } = await supabase
      .from("user_profiles")
      .select("id, full_name, email, profile_photo_url, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Profile database request failed:", {
        message: profileError.message,
        code: profileError.code,
        details: profileError.details,
        hint: profileError.hint,
      });

      return NextResponse.json(
        {
          error: "Unable to retrieve user profile.",
          details: profileError.message,
          code: profileError.code || "DATABASE_REQUEST_FAILED",
        },
        { status: 503 }
      );
    }

    if (!profile) {
      console.error("User profile record not found:", user.id);

      return NextResponse.json(
        {
          error: "User profile record does not exist.",
          code: "PROFILE_NOT_FOUND",
        },
        { status: 404 }
      );
    }

    if (!profile.is_active) {
      return NextResponse.json(
        { error: "Your account is inactive." },
        { status: 403 }
      );
    }

    const {
      data: assignments,
      error: assignmentError,
    } = await supabase
      .from("user_roles")
      .select("role_id, roles(role_code, role_name)")
      .eq("user_id", user.id);

    if (assignmentError) {
      console.error("Role assignment error:", assignmentError);

      return NextResponse.json(
        {
          error: "Unable to load role assignment.",
          details: assignmentError.message,
          code: assignmentError.code,
        },
        { status: 500 }
      );
    }

    if (!assignments || assignments.length !== 1) {
      return NextResponse.json(
        { error: "Missing or multiple roles assigned." },
        { status: 403 }
      );
    }

    const roleData = assignments[0].roles;
    const role = Array.isArray(roleData)
      ? roleData[0]
      : roleData;

    if (!role || !role.role_code) {
      return NextResponse.json(
        { error: "Assigned role details not found." },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: profile.id,
          full_name: profile.full_name,
          email: profile.email,
          profile_photo_url: profile.profile_photo_url,
          role_code: role.role_code,
          role_name: role.role_name,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("API /api/me error:", error);

    return NextResponse.json(
      {
        error: "Unable to verify your account due to a server error.",
      },
      { status: 500 }
    );
  }
}
