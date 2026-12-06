
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";


const MAX_FILE_SIZE = 2 * 1024 * 1024;

const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type AllowedMimeType = keyof typeof ALLOWED_TYPES;

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function verifyImageSignature(
  bytes: Uint8Array,
  mimeType: AllowedMimeType
): boolean {
  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
    );
  }

  return false;
}

// ============================================
// POST: Upload student photo
// Requires active authenticated user and
// students.create OR students.edit permission.
// ============================================

export async function POST(request: Request) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    // Verify active user profile
    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("id, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Student photo profile error:", profileError);

      return NextResponse.json(
        { error: "Unable to verify your account." },
        { status: 500 }
      );
    }

    if (!profile || profile.is_active !== true) {
      return NextResponse.json(
        { error: "Your account is inactive or unauthorized." },
        { status: 403 }
      );
    }

    // Check existing permission system
    const { data: canCreate, error: createPermissionError } =
      await supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "create",
      });

    if (createPermissionError) {
      console.error(
        "Student photo create permission error:",
        createPermissionError
      );

      return NextResponse.json(
        { error: "Unable to verify student permissions." },
        { status: 500 }
      );
    }

    const { data: canEdit, error: editPermissionError } =
      await supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "edit",
      });

    if (editPermissionError) {
      console.error(
        "Student photo edit permission error:",
        editPermissionError
      );

      return NextResponse.json(
        { error: "Unable to verify student permissions." },
        { status: 500 }
      );
    }

    if (canCreate !== true && canEdit !== true) {
      return NextResponse.json(
        {
          error:
            "You do not have permission to upload student photos.",
        },
        { status: 403 }
      );
    }

    // Read multipart form data
    let formData: FormData;

    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid photo upload request." },
        { status: 400 }
      );
    }

    const photo = formData.get("photo");

    if (!(photo instanceof File)) {
      return NextResponse.json(
        { error: "Please select a student photo." },
        { status: 400 }
      );
    }

    if (photo.size === 0) {
      return NextResponse.json(
        { error: "The selected photo is empty." },
        { status: 400 }
      );
    }

    if (photo.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Student photo cannot exceed 2 MB." },
        { status: 400 }
      );
    }

    if (
      !Object.prototype.hasOwnProperty.call(
        ALLOWED_TYPES,
        photo.type
      )
    ) {
      return NextResponse.json(
        { error: "Only JPG, PNG and WEBP photos are allowed." },
        { status: 400 }
      );
    }

    const mimeType = photo.type as AllowedMimeType;
    const extension = ALLOWED_TYPES[mimeType];

    const fileBytes = new Uint8Array(await photo.arrayBuffer());

    if (!verifyImageSignature(fileBytes, mimeType)) {
      return NextResponse.json(
        { error: "The uploaded file is not a valid image." },
        { status: 400 }
      );
    }

    // Unique storage path
    const filePath = `students/${randomUUID()}.${extension}`;

    // Admin client is used ONLY for Storage upload
    const admin = createAdminClient();

    const { error: uploadError } = await admin.storage
      .from("student-photos")
      .upload(filePath, fileBytes, {
        contentType: mimeType,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Student photo storage error:", uploadError);

      return NextResponse.json(
        { error: "Unable to upload student photo." },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = admin.storage
      .from("student-photos")
      .getPublicUrl(filePath);

    return NextResponse.json(
      {
        success: true,
        message: "Student photo uploaded successfully.",
        photo_url: publicUrlData.publicUrl,
        file_path: filePath,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Student photo upload error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
