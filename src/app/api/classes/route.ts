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

// GET: Fetch classes and sections for the active academic session
export async function GET() {
  await connection();

  try {
    const authorization = await getAcademicManager();
    if (authorization.response) return authorization.response;
    const { supabase } = authorization;

    // Get active academic session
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
        {
          error:
            "No active academic session found or you do not have permission to view it.",
        },
        { status: 409 }
      );
    }

    // Fetch only classes belonging to the active session
    const { data: classes, error: classesError } = await supabase
      .from("classes")
      .select(
        "id, academic_session_id, class_name, class_order, created_at"
      )
      .eq("academic_session_id", activeSession.id)
      .order("class_order", { ascending: true });

    if (classesError) {
      console.error("Classes fetch error:", classesError);

      return NextResponse.json(
        { error: "Unable to load classes." },
        { status: 500 }
      );
    }

    const classIds = (classes || []).map((classItem) => classItem.id);

    let sections: {
      id: string;
      class_id: string;
      section_name: string;
      capacity: number | null;
      created_at: string | null;
    }[] = [];

    // Fetch sections only when classes exist
    if (classIds.length > 0) {
      const { data: sectionData, error: sectionsError } = await supabase
        .from("sections")
        .select("id, class_id, section_name, capacity, created_at")
        .in("class_id", classIds)
        .order("section_name", { ascending: true });

      if (sectionsError) {
        console.error("Sections fetch error:", sectionsError);

        return NextResponse.json(
          { error: "Unable to load sections." },
          { status: 500 }
        );
      }

      sections = sectionData || [];
    }

    const formattedClasses = (classes || []).map((classItem) => {
      const classSections = sections.filter(
        (section) => section.class_id === classItem.id
      );

      return {
        ...classItem,
        sections: classSections,
        total_sections: classSections.length,
        total_capacity: classSections.reduce(
          (total, section) => total + (section.capacity || 0),
          0
        ),
      };
    });

    return NextResponse.json(
      {
        success: true,
        academic_session: activeSession,
        total_classes: formattedClasses.length,
        total_sections: sections.length,
        classes: formattedClasses,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Classes API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// POST: Create a class in the active academic session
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
        { error: "Invalid class data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    if (
      typeof body.class_name !== "string" ||
      !body.class_name.trim()
    ) {
      return NextResponse.json(
        { error: "Class name is required." },
        { status: 400 }
      );
    }

    const className = body.class_name.trim();

    if (className.length > 100) {
      return NextResponse.json(
        { error: "Class name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    if (
      typeof body.class_order !== "number" ||
      !Number.isInteger(body.class_order) ||
      body.class_order < 1 ||
      body.class_order > 1000
    ) {
      return NextResponse.json(
        { error: "Class order must be a positive whole number." },
        { status: 400 }
      );
    }

    // Find the active academic session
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

    const { data: newClass, error: insertError } = await supabase
      .from("classes")
      .insert({
        academic_session_id: activeSession.id,
        class_name: className,
        class_order: body.class_order,
      })
      .select(
        "id, academic_session_id, class_name, class_order, created_at"
      )
      .single();

    if (insertError) {
      console.error("Class registration error:", insertError);

      if (insertError.code === "23505") {
        return NextResponse.json(
          {
            error:
              "This class name or class order already exists in the active academic session.",
          },
          { status: 409 }
        );
      }

      if (insertError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to create classes." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to register class." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Class registered successfully.",
        class: newClass,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Class registration API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// PATCH: Update a class only within the active academic session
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
        { error: "Invalid class data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    if (!isValidUUID(body.id)) {
      return NextResponse.json(
        { error: "A valid class ID is required." },
        { status: 400 }
      );
    }

    if (
      typeof body.class_name !== "string" ||
      !body.class_name.trim()
    ) {
      return NextResponse.json(
        { error: "Class name is required." },
        { status: 400 }
      );
    }

    const className = body.class_name.trim();

    if (className.length > 100) {
      return NextResponse.json(
        { error: "Class name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    if (
      typeof body.class_order !== "number" ||
      !Number.isInteger(body.class_order) ||
      body.class_order < 1 ||
      body.class_order > 1000
    ) {
      return NextResponse.json(
        { error: "Class order must be a positive whole number." },
        { status: 400 }
      );
    }

    // Find the active academic session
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

    const { data: updatedClass, error: updateError } = await supabase
      .from("classes")
      .update({
        class_name: className,
        class_order: body.class_order,
      })
      .eq("id", body.id)
      .eq("academic_session_id", activeSession.id)
      .select(
        "id, academic_session_id, class_name, class_order, created_at"
      )
      .maybeSingle();

    if (updateError) {
      console.error("Class update error:", updateError);

      if (updateError.code === "23505") {
        return NextResponse.json(
          {
            error:
              "This class name or class order is already assigned to another class in this session.",
          },
          { status: 409 }
        );
      }

      if (updateError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to update classes." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to update class." },
        { status: 500 }
      );
    }

    if (!updatedClass) {
      return NextResponse.json(
        {
          error:
            "Class not found in the active session or you do not have permission to update it.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Class updated successfully.",
        class: updatedClass,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Class update API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}