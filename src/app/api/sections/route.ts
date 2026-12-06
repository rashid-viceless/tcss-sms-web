import { NextResponse, connection } from "next/server";
import { getAcademicManager } from "@/lib/academic-workspace-server";

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isValidUUID(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

// GET: Fetch sections belonging to the active academic session
export async function GET() {
  await connection();

  try {
    const authorization = await getAcademicManager();
    if (authorization.response) return authorization.response;
    const { supabase } = authorization;

    // Find active academic session
    const { data: activeSession, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .eq("is_active", true)
      .maybeSingle();

    if (sessionError) {
      console.error("Active academic session fetch error:", sessionError);

      return NextResponse.json(
        { error: "Unable to load the active academic session." },
        { status: 500 }
      );
    }

    if (!activeSession) {
      return NextResponse.json(
        { error: "No active academic session found." },
        { status: 409 }
      );
    }

    // Fetch sections through classes belonging to the active session
    const { data: sections, error } = await supabase
      .from("sections")
      .select(`
        id,
        class_id,
        section_name,
        capacity,
        created_at,
        classes!inner (
          id,
          class_name,
          class_order,
          academic_session_id
        )
      `)
      .eq("classes.academic_session_id", activeSession.id)
      .order("section_name", { ascending: true });

    if (error) {
      console.error("Sections fetch error:", error);

      return NextResponse.json(
        { error: "Unable to load sections." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        academic_session: activeSession,
        total_sections: sections?.length || 0,
        sections: sections || [],
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Sections API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// POST: Create a section only in the active academic session
export async function POST(request: Request) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const authorization = await getAcademicManager(request);
    if (authorization.response) return authorization.response;
    const { supabase } = authorization;

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      );
    }

    let parsedBody: unknown;

    try {
      parsedBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    if (
      typeof parsedBody !== "object" ||
      parsedBody === null ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        { error: "Invalid section data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    if (!isValidUUID(body.class_id)) {
      return NextResponse.json(
        { error: "Please select a valid class." },
        { status: 400 }
      );
    }

    if (
      typeof body.section_name !== "string" ||
      !body.section_name.trim()
    ) {
      return NextResponse.json(
        { error: "Section name is required." },
        { status: 400 }
      );
    }

    const sectionName = body.section_name.trim();

    if (sectionName.length > 50) {
      return NextResponse.json(
        { error: "Section name cannot exceed 50 characters." },
        { status: 400 }
      );
    }

    const capacity = body.capacity === undefined ? 40 : body.capacity;

    if (
      typeof capacity !== "number" ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 500
    ) {
      return NextResponse.json(
        { error: "Capacity must be a whole number between 1 and 500." },
        { status: 400 }
      );
    }

    // Find active academic session
    const { data: activeSession, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .maybeSingle();

    if (sessionError) {
      console.error("Active session lookup error:", sessionError);

      return NextResponse.json(
        { error: "Unable to identify the active academic session." },
        { status: 500 }
      );
    }

    if (!activeSession) {
      return NextResponse.json(
        { error: "No active academic session is available." },
        { status: 409 }
      );
    }

    // Verify that the selected class belongs to the active session
    const { data: classRecord, error: classError } = await supabase
      .from("classes")
      .select("id, academic_session_id")
      .eq("id", body.class_id)
      .eq("academic_session_id", activeSession.id)
      .maybeSingle();

    if (classError) {
      console.error("Class verification error:", classError);

      return NextResponse.json(
        { error: "Unable to verify selected class." },
        { status: 500 }
      );
    }

    if (!classRecord) {
      return NextResponse.json(
        {
          error:
            "Selected class does not exist in the active academic session.",
        },
        { status: 404 }
      );
    }

    const { data: newSection, error: insertError } = await supabase
      .from("sections")
      .insert({
        class_id: body.class_id,
        section_name: sectionName,
        capacity,
      })
      .select(`
        id,
        class_id,
        section_name,
        capacity,
        created_at
      `)
      .single();

    if (insertError) {
      console.error("Section registration error:", insertError);

      if (insertError.code === "23505") {
        return NextResponse.json(
          {
            error:
              "This section name already exists in the selected class.",
          },
          { status: 409 }
        );
      }

      if (insertError.code === "23514") {
        return NextResponse.json(
          { error: "The selected capacity is not allowed." },
          { status: 400 }
        );
      }

      if (insertError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to create sections." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to register section." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Section registered successfully.",
        section: newSection,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Section registration API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// PATCH: Update a section only within the active academic session
export async function PATCH(request: Request) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const authorization = await getAcademicManager(request);
    if (authorization.response) return authorization.response;
    const { supabase } = authorization;

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      );
    }

    let parsedBody: unknown;

    try {
      parsedBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    if (
      typeof parsedBody !== "object" ||
      parsedBody === null ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        { error: "Invalid section data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    // Validate section ID
    if (!isValidUUID(body.id)) {
      return NextResponse.json(
        { error: "A valid section ID is required." },
        { status: 400 }
      );
    }

    // Validate class ID
    if (!isValidUUID(body.class_id)) {
      return NextResponse.json(
        { error: "Please select a valid class." },
        { status: 400 }
      );
    }

    // Validate section name
    if (
      typeof body.section_name !== "string" ||
      !body.section_name.trim()
    ) {
      return NextResponse.json(
        { error: "Section name is required." },
        { status: 400 }
      );
    }

    const sectionName = body.section_name.trim();

    if (sectionName.length > 50) {
      return NextResponse.json(
        { error: "Section name cannot exceed 50 characters." },
        { status: 400 }
      );
    }

    // Validate capacity
    if (
      typeof body.capacity !== "number" ||
      !Number.isInteger(body.capacity) ||
      body.capacity < 1 ||
      body.capacity > 500
    ) {
      return NextResponse.json(
        { error: "Capacity must be a whole number between 1 and 500." },
        { status: 400 }
      );
    }

    // Find active academic session
    const { data: activeSession, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .maybeSingle();

    if (sessionError) {
      console.error("Active session lookup error:", sessionError);

      return NextResponse.json(
        { error: "Unable to identify the active academic session." },
        { status: 500 }
      );
    }

    if (!activeSession) {
      return NextResponse.json(
        { error: "No active academic session is available." },
        { status: 409 }
      );
    }

    // Verify selected class belongs to the active session
    const { data: classRecord, error: classError } = await supabase
      .from("classes")
      .select("id")
      .eq("id", body.class_id)
      .eq("academic_session_id", activeSession.id)
      .maybeSingle();

    if (classError) {
      console.error("Class verification error:", classError);

      return NextResponse.json(
        { error: "Unable to verify selected class." },
        { status: 500 }
      );
    }

    if (!classRecord) {
      return NextResponse.json(
        {
          error:
            "Selected class does not exist in the active academic session.",
        },
        { status: 404 }
      );
    }

    // Verify existing section also belongs to the active session
    const { data: existingSection, error: existingSectionError } =
      await supabase
        .from("sections")
        .select(`
          id,
          classes!inner (
            academic_session_id
          )
        `)
        .eq("id", body.id)
        .eq("classes.academic_session_id", activeSession.id)
        .maybeSingle();

    if (existingSectionError) {
      console.error(
        "Existing section verification error:",
        existingSectionError
      );

      return NextResponse.json(
        { error: "Unable to verify the existing section." },
        { status: 500 }
      );
    }

    if (!existingSection) {
      return NextResponse.json(
        {
          error:
            "Section not found in the active academic session or you do not have permission to edit it.",
        },
        { status: 404 }
      );
    }

    // Update section
    const { data: updatedSection, error: updateError } = await supabase
      .from("sections")
      .update({
        class_id: body.class_id,
        section_name: sectionName,
        capacity: body.capacity,
      })
      .eq("id", body.id)
      .select(`
        id,
        class_id,
        section_name,
        capacity,
        created_at
      `)
      .maybeSingle();

    if (updateError) {
      console.error("Section update error:", updateError);

      if (updateError.code === "23505") {
        return NextResponse.json(
          {
            error:
              "This section name already exists in the selected class.",
          },
          { status: 409 }
        );
      }

      if (updateError.code === "23514") {
        return NextResponse.json(
          { error: "The selected capacity is not allowed." },
          { status: 400 }
        );
      }

      if (updateError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to update sections." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to update section." },
        { status: 500 }
      );
    }

    if (!updatedSection) {
      return NextResponse.json(
        {
          error:
            "Section not found or you do not have permission to update it.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Section updated successfully.",
        section: updatedSection,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Section update API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}