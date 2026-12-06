import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FILE_SIZE = 2 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

function validUUID(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function isAllowedOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function authorizeRequest(request: Request) {
  if (!isAllowedOrigin(request)) {
    return {
      admin: null,
      response: NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      ),
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      admin: null,
      response: NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.is_active) {
    return {
      admin: null,
      response: NextResponse.json(
        { error: "Active user profile required." },
        { status: 403 }
      ),
    };
  }

  const { data: isSuperAdmin, error: roleError } =
    await supabase.rpc("is_super_admin");

  if (roleError || isSuperAdmin !== true) {
    return {
      admin: null,
      response: NextResponse.json(
        { error: "Super Admin permission required." },
        { status: 403 }
      ),
    };
  }

  return {
    admin: createAdminClient(),
    response: null,
  };
}

async function verifyTeacher(admin: ReturnType<typeof createAdminClient>, teacherUserId: string) {
  const { data: staff, error: staffError } = await admin
    .from("staff")
    .select("id, user_id")
    .eq("user_id", teacherUserId)
    .maybeSingle();

  if (staffError || !staff) {
    console.error("Teacher photo staff lookup failed:", staffError);

    return {
      staff: null,
      response: NextResponse.json(
        { error: "Teacher record not found." },
        { status: 404 }
      ),
    };
  }

  const { data: assignments, error: assignmentError } = await admin
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", teacherUserId);

  if (assignmentError) {
    console.error("Teacher photo role verification failed:", assignmentError);

    return {
      staff: null,
      response: NextResponse.json(
        { error: "Unable to verify teacher account." },
        { status: 500 }
      ),
    };
  }

  const isTeacher = (assignments || []).some((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code === "TEACHER";
  });

  if (!isTeacher) {
    return {
      staff: null,
      response: NextResponse.json(
        { error: "The selected account is not a Teacher." },
        { status: 403 }
      ),
    };
  }

  return { staff, response: null };
}

// Upload or replace teacher photo
export async function POST(request: Request) {
  try {
    const auth = await authorizeRequest(request);

    if (auth.response || !auth.admin) return auth.response;

    const admin = auth.admin;
    const formData = await request.formData();

    const teacherUserId = formData.get("user_id");
    const file = formData.get("photo");

    if (!validUUID(teacherUserId)) {
      return NextResponse.json(
        { error: "Invalid teacher user ID." },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a teacher photo." },
        { status: 400 }
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG and WEBP images are allowed." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Photo must be smaller than 2 MB." },
        { status: 400 }
      );
    }

    const verification = await verifyTeacher(admin, teacherUserId);

    if (verification.response) return verification.response;

    const extension =
      file.type === "image/jpeg"
        ? "jpg"
        : file.type === "image/png"
          ? "png"
          : "webp";

    const filePath = `${teacherUserId}/profile-${Date.now()}.${extension}`;

    const { error: uploadError } = await admin.storage
      .from("teacher-photos")
      .upload(filePath, file, {
        contentType: file.type,
        upsert: false,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("Teacher photo upload failed:", uploadError);

      return NextResponse.json(
        { error: "Unable to upload teacher photo." },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = admin.storage
      .from("teacher-photos")
      .getPublicUrl(filePath);

    const photoUrl = publicUrlData.publicUrl;

    // Save the same URL in both tables because the list/profile APIs
    // can read the photo from either source.
    const { error: profileUpdateError } = await admin
      .from("user_profiles")
      .update({ profile_photo_url: photoUrl })
      .eq("id", teacherUserId);

    if (profileUpdateError) {
      console.error("Teacher profile photo update failed:", profileUpdateError);

      await admin.storage.from("teacher-photos").remove([filePath]);

      return NextResponse.json(
        { error: "Photo uploaded but profile could not be updated." },
        { status: 500 }
      );
    }

    const { error: staffUpdateError } = await admin
      .from("staff")
      .update({ photo_url: photoUrl })
      .eq("user_id", teacherUserId);

    if (staffUpdateError) {
      console.error("Teacher staff photo update failed:", staffUpdateError);

      await admin
        .from("user_profiles")
        .update({ profile_photo_url: null })
        .eq("id", teacherUserId);

      await admin.storage.from("teacher-photos").remove([filePath]);

      return NextResponse.json(
        {
          error: "Photo uploaded but teacher record could not be updated.",
          details: staffUpdateError.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: "Teacher photo uploaded successfully.",
      photo_url: photoUrl,
    });
  } catch (error) {
    console.error("Teacher photo upload API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// Remove teacher photo
export async function DELETE(request: Request) {
  try {
    const auth = await authorizeRequest(request);

    if (auth.response || !auth.admin) return auth.response;

    const admin = auth.admin;

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 }
      );
    }

    const teacherUserId =
      typeof body === "object" && body !== null
        ? (body as Record<string, unknown>).user_id
        : null;

    if (!validUUID(teacherUserId)) {
      return NextResponse.json(
        { error: "Invalid teacher user ID." },
        { status: 400 }
      );
    }

    const verification = await verifyTeacher(admin, teacherUserId);

    if (verification.response) return verification.response;

    // Clear both database references first.
    const { error: profileError } = await admin
      .from("user_profiles")
      .update({ profile_photo_url: null })
      .eq("id", teacherUserId);

    if (profileError) {
      console.error("Teacher photo removal profile update failed:", profileError);

      return NextResponse.json(
        { error: "Unable to remove teacher photo from profile." },
        { status: 500 }
      );
    }

    const { error: staffError } = await admin
      .from("staff")
      .update({ photo_url: null })
      .eq("user_id", teacherUserId);

    if (staffError) {
      console.error("Teacher photo removal staff update failed:", staffError);

      return NextResponse.json(
        { error: "Profile photo was cleared, but teacher record could not be updated." },
        { status: 500 }
      );
    }

    // Remove only profile photo objects belonging to this teacher.
    const { data: files, error: listError } = await admin.storage
      .from("teacher-photos")
      .list(teacherUserId);

    if (listError) {
      console.error("Teacher photo storage listing failed:", listError);

      return NextResponse.json(
        { error: "Photo reference was removed, but storage cleanup failed." },
        { status: 500 }
      );
    }

    const photoPaths = (files || [])
      .filter((file) => file.name.startsWith("profile"))
      .map((file) => `${teacherUserId}/${file.name}`);

    if (photoPaths.length > 0) {
      const { error: removeError } = await admin.storage
        .from("teacher-photos")
        .remove(photoPaths);

      if (removeError) {
        console.error("Teacher photo storage removal failed:", removeError);

        return NextResponse.json(
          { error: "Photo reference was removed, but storage cleanup failed." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      message: "Teacher photo removed successfully.",
      photo_url: null,
    });
  } catch (error) {
    console.error("Teacher photo removal API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}