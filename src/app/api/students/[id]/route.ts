import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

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

  return value.trim() || null;
}

// ============================================
// PATCH: Update student profile and enrollment
// ============================================

export async function PATCH(
  request: Request,
  { params }: RouteContext
) {
  await connection();

  try {
    // Verify request origin
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { error: "Invalid student ID." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Verify authenticated user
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

    // Verify edit permission
    const { data: canEdit, error: permissionError } =
      await supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "edit",
      });

    if (permissionError) {
      console.error("Student edit permission error:", permissionError);

      return NextResponse.json(
        { error: "Unable to verify student edit permission." },
        { status: 500 }
      );
    }

    if (canEdit !== true) {
      return NextResponse.json(
        { error: "You do not have permission to edit students." },
        { status: 403 }
      );
    }

    // Verify JSON content type
    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      );
    }

    // Parse request body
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

    // Validate student name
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

    // Validate gender
    if (
      typeof body.gender !== "string" ||
      !["male", "female", "other"].includes(body.gender)
    ) {
      return NextResponse.json(
        { error: "Select a valid student gender." },
        { status: 400 }
      );
    }

    // Validate dates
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

    // Validate student status
    const studentStatus = body.student_status;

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

    // Validate enrollment status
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

    // Validate family and academic assignment
    if (!isValidUUID(body.family_id)) {
      return NextResponse.json(
        { error: "Select a valid family." },
        { status: 400 }
      );
    }

    if (!isValidUUID(body.academic_session_id)) {
      return NextResponse.json(
        { error: "Select a valid academic session." },
        { status: 400 }
      );
    }

    if (!isValidUUID(body.class_id)) {
      return NextResponse.json(
        { error: "Select a valid class." },
        { status: 400 }
      );
    }

    if (
      body.section_id !== null &&
      !isValidUUID(body.section_id)
    ) {
      return NextResponse.json(
        { error: "Select a valid section." },
        { status: 400 }
      );
    }

    const familyId = body.family_id;
    const sessionId = body.academic_session_id;
    const classId = body.class_id;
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

    // Verify academic session exists
    const { data: selectedSession, error: sessionError } =
      await supabase
        .from("academic_sessions")
        .select("id")
        .eq("id", sessionId)
        .maybeSingle();

    if (sessionError) {
      console.error("Student edit session error:", sessionError);

      return NextResponse.json(
        { error: "Unable to verify the selected academic session." },
        { status: 500 }
      );
    }

    if (!selectedSession) {
      return NextResponse.json(
        { error: "Selected academic session was not found." },
        { status: 404 }
      );
    }

    // Verify class belongs to selected session
    const { data: selectedClass, error: classError } =
      await supabase
        .from("classes")
        .select("id")
        .eq("id", classId)
        .eq("academic_session_id", sessionId)
        .maybeSingle();

    if (classError) {
      console.error("Student edit class error:", classError);

      return NextResponse.json(
        { error: "Unable to verify the selected class." },
        { status: 500 }
      );
    }

    if (!selectedClass) {
      return NextResponse.json(
        { error: "Selected class does not belong to this session." },
        { status: 400 }
      );
    }

    // Verify section belongs to selected class
    if (sectionId) {
      const { data: selectedSection, error: sectionError } =
        await supabase
          .from("sections")
          .select("id")
          .eq("id", sectionId)
          .eq("class_id", classId)
          .maybeSingle();

      if (sectionError) {
        console.error("Student edit section error:", sectionError);

        return NextResponse.json(
          { error: "Unable to verify the selected section." },
          { status: 500 }
        );
      }

      if (!selectedSection) {
        return NextResponse.json(
          {
            error:
              "Selected section does not belong to the selected class.",
          },
          { status: 400 }
        );
      }
    }

    // Verify family is active and visible under RLS
    const { data: selectedFamily, error: familyError } =
      await supabase
        .from("families")
        .select("id")
        .eq("id", familyId)
        .eq("is_active", true)
        .maybeSingle();

    if (familyError) {
      console.error("Student edit family error:", familyError);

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

    // Update student and enrollment atomically
    const { data: updatedRecord, error: updateError } =
      await supabase.rpc("update_student_with_enrollment", {
        p_student_id: id,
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

    if (updateError) {
      console.error("Student update RPC error:", updateError);

      if (updateError.code === "42501") {
        return NextResponse.json(
          {
            error:
              "You do not have permission to update this student or enrollment.",
          },
          { status: 403 }
        );
      }

      if (updateError.code === "23503") {
        return NextResponse.json(
          {
            error:
              "One of the selected family, session, class, or section records is invalid.",
          },
          { status: 400 }
        );
      }

      if (updateError.code === "23514") {
        return NextResponse.json(
          { error: "One or more student details are invalid." },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { error: "Unable to update student information." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Student information updated successfully.",
        data: updatedRecord,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Student update API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
// ============================================
// GET: Load student details for editing
// ============================================

export async function GET(
  request: Request,
  { params }: RouteContext
) {
  await connection();

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { error: "Invalid student ID." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Verify authenticated user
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

    // Verify student edit permission
    const { data: canEdit, error: permissionError } =
      await supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "edit",
      });

    if (permissionError) {
      console.error("Student edit permission error:", permissionError);

      return NextResponse.json(
        { error: "Unable to verify student edit permission." },
        { status: 500 }
      );
    }

    if (canEdit !== true) {
      return NextResponse.json(
        { error: "You do not have permission to edit students." },
        { status: 403 }
      );
    }

    // Get requested academic session
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("academic_session_id");

    if (!isValidUUID(sessionId)) {
      return NextResponse.json(
        { error: "A valid academic session ID is required." },
        { status: 400 }
      );
    }

    // Load student
    const { data: student, error: studentError } =
      await supabase
        .from("students")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (studentError) {
      console.error("Student edit GET error:", studentError);

      return NextResponse.json(
        { error: "Unable to load student information." },
        { status: 500 }
      );
    }

    if (!student) {
      return NextResponse.json(
        { error: "Student record was not found." },
        { status: 404 }
      );
    }

    // Load student's enrollment for the selected session
    const { data: enrollment, error: enrollmentError } =
      await supabase
        .from("student_enrollments")
        .select("*")
        .eq("student_id", id)
        .eq("academic_session_id", sessionId)
        .maybeSingle();

    if (enrollmentError) {
      console.error("Student enrollment GET error:", enrollmentError);

      return NextResponse.json(
        { error: "Unable to load student enrollment." },
        { status: 500 }
      );
    }

    if (!enrollment) {
      return NextResponse.json(
        {
          error:
            "No enrollment exists for this student in the selected academic session.",
        },
        { status: 404 }
      );
    }

    // Load academic session
    const { data: academicSession, error: sessionError } =
      await supabase
        .from("academic_sessions")
        .select("id, session_name, start_date, end_date, is_active")
        .eq("id", sessionId)
        .maybeSingle();

    if (sessionError) {
      console.error("Student edit session GET error:", sessionError);

      return NextResponse.json(
        { error: "Unable to load academic session." },
        { status: 500 }
      );
    }

    if (!academicSession) {
      return NextResponse.json(
        { error: "Academic session was not found." },
        { status: 404 }
      );
    }

    // Load classes for selected session
    const { data: classes, error: classesError } =
      await supabase
        .from("classes")
        .select("id, class_name, class_order, academic_session_id")
        .eq("academic_session_id", sessionId)
        .order("class_order", { ascending: true });

    if (classesError) {
      console.error("Student edit classes GET error:", classesError);

      return NextResponse.json(
        { error: "Unable to load academic classes." },
        { status: 500 }
      );
    }

    // Load sections for selected session's classes
    const classIds = (classes || []).map((item) => item.id);

    let sections: {
      id: string;
      class_id: string;
      section_name: string;
      capacity: number | null;
    }[] = [];

    if (classIds.length > 0) {
      const { data: sectionData, error: sectionsError } =
        await supabase
          .from("sections")
          .select("id, class_id, section_name, capacity")
          .in("class_id", classIds)
          .order("section_name", { ascending: true });

      if (sectionsError) {
        console.error(
          "Student edit sections GET error:",
          sectionsError
        );

        return NextResponse.json(
          { error: "Unable to load academic sections." },
          { status: 500 }
        );
      }

      sections = sectionData || [];
    }

    // Attach sections to their respective classes
    const classesWithSections = (classes || []).map((item) => ({
      ...item,
      sections: sections.filter(
        (section) => section.class_id === item.id
      ),
    }));

    // Load active families
    const familyFields =
      "id, family_id, photo_url, admission_date, father_name, father_cnic, father_mobile, father_whatsapp, father_address, father_occupation, father_email, mother_name, mother_cnic, mother_mobile, mother_whatsapp, mother_address, mother_occupation, is_active";

    const { data: activeFamilies, error: familiesError } =
      await supabase
        .from("families")
        .select(familyFields)
        .eq("is_active", true)
        .order("family_id", { ascending: true });

    if (familiesError) {
      console.error("Student edit families GET error:", familiesError);

      return NextResponse.json(
        { error: "Unable to load family records." },
        { status: 500 }
      );
    }

    let families = activeFamilies || [];

    // Ensure the currently linked family remains available
    // even if its status is inactive.
    if (
      student.family_id &&
      !families.some((family) => family.id === student.family_id)
    ) {
      const { data: currentFamily, error: currentFamilyError } =
        await supabase
          .from("families")
          .select(familyFields)
          .eq("id", student.family_id)
          .maybeSingle();

      if (currentFamilyError) {
        console.error(
          "Current student family GET error:",
          currentFamilyError
        );

        return NextResponse.json(
          { error: "Unable to load the linked family record." },
          { status: 500 }
        );
      }

      if (currentFamily) {
        families = [...families, currentFamily];
      }
    }

    return NextResponse.json(
      {
        success: true,
        student,
        enrollment,
        academic_session: academicSession,
        classes: classesWithSections,
        total_classes: classesWithSections.length,
        total_sections: sections.length,
        families,
        total_families: families.length,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Student edit GET API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}