import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FILE_SIZE = 2 * 1024 * 1024;

const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

function extractStoragePath(publicUrl: string | null): string | null {
  if (!publicUrl) return null;

  try {
    const url = new URL(publicUrl);
    const marker = "/object/public/parent-photos/";
    const path = decodeURIComponent(url.pathname);
    const index = path.indexOf(marker);

    if (index === -1) return null;

    return path.slice(index + marker.length);
  } catch {
    return null;
  }
}

async function authorizeRequest() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Unauthorized access.",
      status: 401,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || !profile.is_active) {
    return {
      error: "Your account is inactive or access is denied.",
      status: 403,
    };
  }

  const { data: isSuperAdmin, error: adminError } =
    await supabase.rpc("is_super_admin");

  if (adminError || isSuperAdmin !== true) {
    return {
      error: "Only Super Admin can upload family photos.",
      status: 403,
    };
  }

  return { user };
}

export async function POST(request: NextRequest) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const authorization = await authorizeRequest();

    if ("error" in authorization) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    const formData = await request.formData();
    const file = formData.get("photo");
    const kindValue = formData.get("kind") ?? formData.get("type");
    const kind =
      typeof kindValue === "string" && ["family", "father"].includes(kindValue)
        ? kindValue
        : "family";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: `Please select a ${kind === "father" ? "father" : "family"} photo.` },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Photo must be smaller than or equal to 2 MB." },
        { status: 400 }
      );
    }

    if (!Object.prototype.hasOwnProperty.call(ALLOWED_TYPES, file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG and WEBP photos are allowed." },
        { status: 400 }
      );
    }

    const extension = ALLOWED_TYPES[file.type as keyof typeof ALLOWED_TYPES];
    const folder = kind === "father" ? "families/father-photos" : "families/family-photos";
    const filePath = `${folder}/${randomUUID()}.${extension}`;

    const admin = createAdminClient();

    const { error: uploadError } = await admin.storage
      .from("parent-photos")
      .upload(filePath, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error(`${kind === "father" ? "Father" : "Family"} photo upload failed:`, uploadError);

      return NextResponse.json(
        { error: "Photo upload failed. Please try again." },
        { status: 500 }
      );
    }

    const { data } = admin.storage.from("parent-photos").getPublicUrl(filePath);

    return NextResponse.json(
      {
        message: `${kind === "father" ? "Father" : "Family"} photo uploaded successfully.`,
        photo_url: data.publicUrl,
        photo_path: filePath,
        kind,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Family photo API error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred during photo upload." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const authorization = await authorizeRequest();

    if ("error" in authorization) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    const photoUrl =
      request.nextUrl.searchParams.get("photo_url") ||
      request.headers.get("x-photo-url");

    const storagePath = extractStoragePath(photoUrl);

    if (!storagePath) {
      return NextResponse.json(
        { error: "Select a valid family photo to remove." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { error } = await admin.storage.from("parent-photos").remove([storagePath]);

    if (error) {
      console.error("Remove family photo failed:", error);
      return NextResponse.json(
        { error: "Could not remove the photo from storage." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: "Family photo removed successfully.",
      removed: true,
    });
  } catch (error) {
    console.error("Remove family photo API error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred while removing the photo." },
      { status: 500 }
    );
  }
}