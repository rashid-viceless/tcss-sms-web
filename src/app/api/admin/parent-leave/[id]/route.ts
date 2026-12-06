
import "server-only";

import { NextRequest, NextResponse } from "next/server";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";
import { createAdminClient } from "@/lib/supabase/admin";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders }
  );
}

async function authorizeSuperAdmin() {
  const authorization = await resolveAuthorizationActor();

  if (!authorization.actor) {
    return {
      actor: null,
      response: authorization.response,
    };
  }

  const roleResponse = requireAnyRole(authorization.actor, ["SUPER_ADMIN"]);

  if (roleResponse) {
    return {
      actor: null,
      response: roleResponse,
    };
  }

  return {
    actor: authorization.actor,
    response: null,
  };
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const authorization = await authorizeSuperAdmin();

    if (!authorization.actor) {
      return authorization.response;
    }

    const { id } = await context.params;

    if (!uuidPattern.test(id)) {
      return failure("Invalid Parent Leave application ID.", 400);
    }

    const admin = createAdminClient();

    const { data: application, error } = await admin
      .from("parent_leave_requests")
      .select(
        "id, parent_id, submitted_by, leave_type, start_date, end_date, reason, attachment_path, leave_status, admin_remarks, reviewed_by, reviewed_at, created_at, updated_at"
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("Parent Leave detail error:", error);
      return failure("Unable to load this application.", 500);
    }

    if (!application) {
      return failure("Parent Leave application not found.", 404);
    }

    const [parentResult, profileResult, linksResult] = await Promise.all([
      admin
        .from("parents")
        .select(
          "id, user_id, father_name, mother_name, primary_phone, secondary_phone, email, address, occupation"
        )
        .eq("id", application.parent_id)
        .maybeSingle(),

      admin
        .from("user_profiles")
        .select("id, full_name, email, phone, profile_photo_url")
        .eq("id", application.submitted_by)
        .maybeSingle(),

      admin
        .from("parent_leave_request_students")
        .select("student_id")
        .eq("leave_request_id", id),
    ]);

    if (parentResult.error || profileResult.error || linksResult.error) {
      console.error(
        "Parent Leave detail relations error:",
        parentResult.error || profileResult.error || linksResult.error
      );
      return failure("Unable to load application details.", 500);
    }

    const studentIds = (linksResult.data || []).map((item) => item.student_id);

    const studentsResult = studentIds.length
      ? await admin
          .from("students")
          .select("id, admission_number, first_name, last_name, family_id")
          .in("id", studentIds)
      : { data: [], error: null };

    if (studentsResult.error) {
      console.error("Parent Leave students error:", studentsResult.error);
      return failure("Unable to load linked student details.", 500);
    }

    let attachmentUrl: string | null = null;

    if (application.attachment_path) {
      const { data, error: attachmentError } = await admin.storage
        .from("parent-leave-files")
        .createSignedUrl(application.attachment_path, 10 * 60);

      if (attachmentError) {
        console.error("Parent Leave attachment error:", attachmentError);
      } else {
        attachmentUrl = data.signedUrl;
      }
    }

    return NextResponse.json(
      {
        application: {
          ...application,
          attachment_url: attachmentUrl,
          parent: parentResult.data,
          profile: profileResult.data,
          children: studentsResult.data || [],
        },
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Parent Leave detail GET error:", error);
    return failure("An unexpected error occurred.", 500);
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const authorization = await authorizeSuperAdmin();

    if (!authorization.actor) {
      return authorization.response;
    }

    const { id } = await context.params;

    if (!uuidPattern.test(id)) {
      return failure("Invalid Parent Leave application ID.", 400);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return failure("Invalid request body.", 400);
    }

    const decision = body.decision;
    const remarks =
      typeof body.admin_remarks === "string"
        ? body.admin_remarks.trim()
        : "";

    if (!["approved", "rejected"].includes(decision)) {
      return failure("Decision must be approved or rejected.", 400);
    }

    if (remarks.length > 5000) {
      return failure("Admin Remarks cannot exceed 5000 characters.", 400);
    }

    const admin = createAdminClient();

    const { data: updated, error } = await admin
      .from("parent_leave_requests")
      .update({
        leave_status: decision,
        admin_remarks: remarks || null,
        reviewed_by: authorization.actor.userId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("leave_status", "pending")
      .select(
        "id, leave_status, admin_remarks, reviewed_by, reviewed_at, updated_at"
      )
      .maybeSingle();

    if (error) {
      console.error("Parent Leave review update error:", error);
      return failure("Unable to update the application decision.", 500);
    }

    if (!updated) {
      return failure(
        "This application was not found or has already been reviewed.",
        409
      );
    }

    return NextResponse.json(
      {
        message:
          decision === "approved"
            ? "Parent Leave application approved successfully."
            : "Parent Leave application rejected successfully.",
        application: updated,
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Parent Leave review PATCH error:", error);
    return failure("An unexpected error occurred while reviewing the application.", 500);
  }
}
