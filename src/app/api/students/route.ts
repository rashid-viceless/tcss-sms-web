
import { NextResponse, connection } from "next/server";
import {
  requirePermission,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";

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

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function isOptionalDate(value: unknown): value is string | null {
  return value === null || value === "" || isValidDate(value);
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  return trimmed || null;
}

// ============================================
// GET: Registration form data
// Active session, classes, sections and families
// ============================================

export async function GET() {
  await connection();
  try {
    const authorization = await resolveAuthorizationActor();
    if (authorization.response) return authorization.response;
    const { actor } = authorization;
    const supabase = actor.supabase;

    const permissionResponse = await requirePermission(actor, "students", "view");
    if (permissionResponse) return permissionResponse;

    // Active academic session
    const { data: activeSession, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .eq("is_active", true)
      .maybeSingle();

    if (sessionError) {
      console.error("Student active session error:", sessionError);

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

    const { data: nextRollNumber, error: rollNumberError } =
      await supabase.rpc("preview_next_student_enrollment_roll_number", {
        p_academic_session_id: activeSession.id,
      });

    if (rollNumberError) {
      console.error("Student roll number preview error:", rollNumberError);

      return NextResponse.json(
        { error: "Unable to load the next student roll number." },
        { status: 500 }
      );
    }

    if (
      typeof nextRollNumber !== "string" ||
      !/^R-[0-9]+$/.test(nextRollNumber)
    ) {
      console.error(
        "Student roll number preview returned an invalid value:",
        nextRollNumber
      );

      return NextResponse.json(
        { error: "Unable to load the next student roll number." },
        { status: 500 }
      );
    }

    // Classes belonging to active session
    const { data: classes, error: classesError } = await supabase
      .from("classes")
      .select("id, class_name, class_order, academic_session_id")
      .eq("academic_session_id", activeSession.id)
      .order("class_order", { ascending: true });

    if (classesError) {
      console.error("Student classes fetch error:", classesError);

      return NextResponse.json(
        { error: "Unable to load classes." },
        { status: 500 }
      );
    }

    const classIds = (classes || []).map((item) => item.id);

    // Sections belonging to active session classes
    let sections: {
      id: string;
      class_id: string;
      section_name: string;
      capacity: number | null;
    }[] = [];

    if (classIds.length > 0) {
      const { data: sectionData, error: sectionsError } = await supabase
        .from("sections")
        .select("id, class_id, section_name, capacity")
        .in("class_id", classIds)
        .order("section_name", { ascending: true });

      if (sectionsError) {
        console.error("Student sections fetch error:", sectionsError);

        return NextResponse.json(
          { error: "Unable to load sections." },
          { status: 500 }
        );
      }

      sections = sectionData || [];
    }

    const formattedClasses = (classes || []).map((classItem) => ({
      ...classItem,
      sections: sections.filter(
        (section) => section.class_id === classItem.id
      ),
    }));

    // Families available to the authenticated user under RLS
    const { data: families, error: familiesError } = await supabase
      .from("families")
      .select(
        `
          id,
          family_id,
          photo_url,
          admission_date,
          father_name,
          father_cnic,
          father_mobile,
          father_whatsapp,
          father_address,
          father_occupation,
          father_email,
          mother_name,
          mother_cnic,
          mother_mobile,
          mother_whatsapp,
          mother_address,
          mother_occupation,
          is_active
        `
      )
      .eq("is_active", true)
      .order("family_id", { ascending: true });

    if (familiesError) {
      console.error("Student families fetch error:", familiesError);

      if (familiesError.code === "42501") {
        return NextResponse.json(
          {
            error:
              "You do not have permission to view family records for student registration.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to load family records." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        academic_session: activeSession,
        next_roll_number: nextRollNumber,
        classes: formattedClasses,
        total_classes: formattedClasses.length,
        total_sections: sections.length,
        families: families || [],
        total_families: (families || []).length,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Student registration GET error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// ============================================
// POST: Register student and session enrollment
// Uses atomic database RPC and existing RLS
// ============================================

export async function POST(request: Request) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const authorization = await resolveAuthorizationActor();
    if (authorization.response) return authorization.response;
    const { actor } = authorization;
    const supabase = actor.supabase;

    const permissionResponse = await requirePermission(
      actor,
      "students",
      "create"
    );
    if (permissionResponse) return permissionResponse;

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
        { error: "Invalid student data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    // Required student information
    if (
      typeof body.first_name !== "string" ||
      !body.first_name.trim()
    ) {
      return NextResponse.json(
        { error: "Student first name is required." },
        { status: 400 }
      );
    }

    const firstName = body.first_name.trim();

    if (firstName.length > 100) {
      return NextResponse.json(
        { error: "First name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    const lastName = optionalText(body.last_name);

    if (lastName && lastName.length > 100) {
      return NextResponse.json(
        { error: "Last name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    if (
      typeof body.gender !== "string" ||
      !["male", "female", "other"].includes(body.gender)
    ) {
      return NextResponse.json(
        { error: "Select a valid student gender." },
        { status: 400 }
      );
    }

    if (!isOptionalDate(body.date_of_birth)) {
      return NextResponse.json(
        { error: "Date of birth must be a valid date." },
        { status: 400 }
      );
    }

    if (!isValidDate(body.admission_date)) {
      return NextResponse.json(
        { error: "A valid admission date is required." },
        { status: 400 }
      );
    }

    const studentStatus = body.student_status ?? "active";

    if (
      typeof studentStatus !== "string" ||
      !["active", "inactive", "graduated", "withdrawn"].includes(
        studentStatus
      )
    ) {
      return NextResponse.json(
        { error: "Select a valid student status." },
        { status: 400 }
      );
    }

    const enrollmentStatus = body.enrollment_status ?? "enrolled";

    if (
      typeof enrollmentStatus !== "string" ||
      !["enrolled", "promoted", "completed", "withdrawn"].includes(
        enrollmentStatus
      )
    ) {
      return NextResponse.json(
        { error: "Select a valid enrollment status." },
        { status: 400 }
      );
    }

    // Required family and academic assignment
    if (!isValidUUID(body.family_id)) {
      return NextResponse.json(
        { error: "Select a valid family." },
        { status: 400 }
      );
    }

    if (!isValidUUID(body.class_id)) {
      return NextResponse.json(
        { error: "Select a valid class." },
        { status: 400 }
      );
    }

    if (!isValidUUID(body.academic_session_id)) {
      return NextResponse.json(
        { error: "A valid academic session is required." },
        { status: 400 }
      );
    }

    if (body.section_id !== null && !isValidUUID(body.section_id)) {
      return NextResponse.json(
        { error: "Select a valid section." },
        { status: 400 }
      );
    }

    const familyId = body.family_id;
    const classId = body.class_id;
    const sessionId = body.academic_session_id;
    const sectionId = body.section_id as string | null;

    const religion = optionalText(body.religion);
    const address = optionalText(body.address);
    const photoUrl = optionalText(body.photo_url);

    if (religion && religion.length > 100) {
      return NextResponse.json(
        { error: "Religion cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    if (address && address.length > 1000) {
      return NextResponse.json(
        { error: "Address cannot exceed 1000 characters." },
        { status: 400 }
      );
    }

    if (photoUrl && photoUrl.length > 2000) {
      return NextResponse.json(
        { error: "Photo URL is too long." },
        { status: 400 }
      );
    }

    // Verify active academic session
    const { data: activeSession, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .maybeSingle();

    if (sessionError) {
      console.error("Student session validation error:", sessionError);

      return NextResponse.json(
        { error: "Unable to verify the active academic session." },
        { status: 500 }
      );
    }

    if (!activeSession || activeSession.id !== sessionId) {
      return NextResponse.json(
        {
          error:
            "The selected academic session is not the currently active session. Please refresh the form.",
        },
        { status: 409 }
      );
    }

    // Verify class belongs to active session
    const { data: selectedClass, error: classError } = await supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .eq("academic_session_id", sessionId)
      .maybeSingle();

    if (classError) {
      console.error("Student class validation error:", classError);

      return NextResponse.json(
        { error: "Unable to verify the selected class." },
        { status: 500 }
      );
    }

    if (!selectedClass) {
      return NextResponse.json(
        { error: "Selected class does not belong to the active session." },
        { status: 400 }
      );
    }

    // Verify section belongs to selected class
    if (sectionId) {
      const { data: selectedSection, error: sectionError } = await supabase
        .from("sections")
        .select("id")
        .eq("id", sectionId)
        .eq("class_id", classId)
        .maybeSingle();

      if (sectionError) {
        console.error("Student section validation error:", sectionError);

        return NextResponse.json(
          { error: "Unable to verify the selected section." },
          { status: 500 }
        );
      }

      if (!selectedSection) {
        return NextResponse.json(
          { error: "Selected section does not belong to the selected class." },
          { status: 400 }
        );
      }
    }

    // Verify selected family is visible and active under RLS
    const { data: selectedFamily, error: familyError } = await supabase
      .from("families")
      .select("id")
      .eq("id", familyId)
      .eq("is_active", true)
      .maybeSingle();

    if (familyError) {
      console.error("Student family validation error:", familyError);

      return NextResponse.json(
        { error: "Unable to verify the selected family." },
        { status: 500 }
      );
    }

    if (!selectedFamily) {
      return NextResponse.json(
        {
          error:
            "Selected family was not found, is inactive, or you do not have permission to access it.",
        },
        { status: 404 }
      );
    }

    // Atomic student + enrollment registration
    const { data: registration, error: registrationError } =
      await supabase.rpc("register_student_with_enrollment", {
        p_first_name: firstName,
        p_last_name: lastName,
        p_gender: body.gender,
        p_date_of_birth: body.date_of_birth || null,
        p_religion: religion,
        p_admission_date: body.admission_date,
        p_student_status: studentStatus,
        p_photo_url: photoUrl,
        p_address: address,
        p_family_id: familyId,
        p_academic_session_id: sessionId,
        p_class_id: classId,
        p_section_id: sectionId,
        p_enrollment_status: enrollmentStatus,
      });

    if (registrationError) {
      console.error("Student registration RPC error:", registrationError);

      if (registrationError.code === "42501") {
        return NextResponse.json(
          {
            error:
              "You do not have permission to register students or enroll them in this class.",
          },
          { status: 403 }
        );
      }

      if (registrationError.code === "23503") {
        return NextResponse.json(
          {
            error:
              "One of the selected family, session, class, or section records is no longer valid.",
          },
          { status: 400 }
        );
      }

      if (registrationError.code === "23514") {
        return NextResponse.json(
          { error: "One or more student details are invalid." },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { error: "Unable to register the student." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Student registered successfully.",
        registration,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Student registration POST error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
