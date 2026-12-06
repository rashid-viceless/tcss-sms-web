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

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string") return false;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

async function parseRequestBody(request: Request) {
  const contentType = request.headers.get("content-type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      error: "Content-Type must be application/json.",
      status: 415,
      body: null,
    };
  }

  let parsedBody: unknown;

  try {
    parsedBody = await request.json();
  } catch {
    return {
      error: "Invalid JSON request body.",
      status: 400,
      body: null,
    };
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return {
      error: "Invalid academic session data.",
      status: 400,
      body: null,
    };
  }

  return {
    error: null,
    status: 200,
    body: parsedBody as Record<string, unknown>,
  };
}

// GET: Fetch all academic sessions
export async function GET() {
  await connection();

  try {
    const authorization = await getAcademicManager();
    if (authorization.response) return authorization.response;
    const { supabase } = authorization;

    const { data: sessions, error } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false });

    if (error) {
      console.error("Academic sessions fetch error:", error);

      return NextResponse.json(
        { error: "Unable to load academic sessions." },
        { status: 500 }
      );
    }

    const sessionList = sessions || [];

    const activeSession =
      sessionList.find((session) => session.is_active === true) || null;

    return NextResponse.json(
      {
        success: true,
        active_session: activeSession,
        total_sessions: sessionList.length,
        sessions: sessionList,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Academic sessions API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// POST: Create a new academic session
// Automatic Copy is enabled by default.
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

    const parsed = await parseRequestBody(request);

    if (parsed.error || !parsed.body) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status }
      );
    }

    const body = parsed.body;

    if (
      typeof body.session_name !== "string" ||
      !body.session_name.trim()
    ) {
      return NextResponse.json(
        { error: "Academic session name is required." },
        { status: 400 }
      );
    }

    const sessionName = body.session_name.trim();

    if (sessionName.length > 50) {
      return NextResponse.json(
        { error: "Session name cannot exceed 50 characters." },
        { status: 400 }
      );
    }

    if (!isValidDate(body.start_date)) {
      return NextResponse.json(
        { error: "A valid session start date is required." },
        { status: 400 }
      );
    }

    if (!isValidDate(body.end_date)) {
      return NextResponse.json(
        { error: "A valid session end date is required." },
        { status: 400 }
      );
    }

    if (body.start_date > body.end_date) {
      return NextResponse.json(
        { error: "End date cannot be earlier than start date." },
        { status: 400 }
      );
    }

    const autoCopy = body.auto_copy === undefined
      ? true
      : body.auto_copy;

    if (typeof autoCopy !== "boolean") {
      return NextResponse.json(
        { error: "Automatic Copy must be true or false." },
        { status: 400 }
      );
    }

    let sourceSessionId: string | null = null;

    if (body.source_session_id !== undefined &&
        body.source_session_id !== null) {
      if (!isValidUUID(body.source_session_id)) {
        return NextResponse.json(
          { error: "Invalid source academic session ID." },
          { status: 400 }
        );
      }

      sourceSessionId = body.source_session_id;
    }

    // Automatic Copy: create session and copy academic configuration
    if (autoCopy) {
      const { data, error } = await supabase.rpc(
        "create_academic_session_with_copy",
        {
          p_session_name: sessionName,
          p_start_date: body.start_date,
          p_end_date: body.end_date,
          p_source_session_id: sourceSessionId,
        }
      );

      if (error) {
        console.error("Academic session automatic copy error:", error);

        if (error.code === "42501") {
          return NextResponse.json(
            { error: "You do not have permission to create academic sessions or copy academic data." },
            { status: 403 }
          );
        }

        if (error.code === "23505") {
          return NextResponse.json(
            { error: "An academic session with this name or configuration already exists." },
            { status: 409 }
          );
        }

        if (error.code === "P0001" || error.code === "22023") {
          return NextResponse.json(
            { error: error.message },
            { status: 400 }
          );
        }

        return NextResponse.json(
          { error: "Unable to create and copy the academic session." },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: "Academic session created and configuration copied successfully.",
          session: data,
        },
        { status: 201 }
      );
    }

    // Create a session without copying
    const { data: newSession, error: insertError } = await supabase
      .from("academic_sessions")
      .insert({
        session_name: sessionName,
        start_date: body.start_date,
        end_date: body.end_date,
        is_active: false,
      })
      .select("id, session_name, start_date, end_date, is_active")
      .single();

    if (insertError) {
      console.error("Academic session creation error:", insertError);

      if (insertError.code === "23505") {
        return NextResponse.json(
          { error: "An academic session with this configuration already exists." },
          { status: 409 }
        );
      }

      if (insertError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to create academic sessions." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to create academic session." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Academic session created successfully.",
        session: newSession,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Academic session creation API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// PATCH: Edit an academic session or activate a session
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

    const parsed = await parseRequestBody(request);

    if (parsed.error || !parsed.body) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status }
      );
    }

    const body = parsed.body;

    if (!isValidUUID(body.id)) {
      return NextResponse.json(
        { error: "A valid academic session ID is required." },
        { status: 400 }
      );
    }

    // Verify that the requested session exists
    const { data: existingSession, error: fetchError } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .eq("id", body.id)
      .maybeSingle();

    if (fetchError) {
      console.error("Academic session lookup error:", fetchError);

      return NextResponse.json(
        { error: "Unable to verify academic session." },
        { status: 500 }
      );
    }

    if (!existingSession) {
      return NextResponse.json(
        { error: "Academic session not found." },
        { status: 404 }
      );
    }

    // Activate session using atomic database function
    if (body.is_active === true) {
      const hasOtherUpdates =
        body.session_name !== undefined ||
        body.start_date !== undefined ||
        body.end_date !== undefined;

      if (hasOtherUpdates) {
        return NextResponse.json(
          {
            error: "Please save session details separately before activating the session.",
          },
          { status: 400 }
        );
      }

      const { data, error } = await supabase.rpc(
        "set_active_academic_session",
        {
          p_session_id: body.id,
        }
      );

      if (error) {
        console.error("Academic session activation error:", error);

        if (error.code === "42501") {
          return NextResponse.json(
            { error: "You do not have permission to activate academic sessions." },
            { status: 403 }
          );
        }

        return NextResponse.json(
          { error: "Unable to activate academic session." },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: "Academic session activated successfully.",
          session: data,
        },
        { status: 200 }
      );
    }

    // Do not allow deactivating the only active session
    if (body.is_active === false && existingSession.is_active) {
      return NextResponse.json(
        {
          error: "Please activate another academic session before deactivating this one.",
        },
        { status: 409 }
      );
    }

    const updates: {
      session_name?: string;
      start_date?: string;
      end_date?: string;
    } = {};

    if (body.session_name !== undefined) {
      if (
        typeof body.session_name !== "string" ||
        !body.session_name.trim()
      ) {
        return NextResponse.json(
          { error: "Academic session name is required." },
          { status: 400 }
        );
      }

      const sessionName = body.session_name.trim();

      if (sessionName.length > 50) {
        return NextResponse.json(
          { error: "Session name cannot exceed 50 characters." },
          { status: 400 }
        );
      }

      updates.session_name = sessionName;
    }

    if (body.start_date !== undefined) {
      if (!isValidDate(body.start_date)) {
        return NextResponse.json(
          { error: "A valid session start date is required." },
          { status: 400 }
        );
      }

      updates.start_date = body.start_date;
    }

    if (body.end_date !== undefined) {
      if (!isValidDate(body.end_date)) {
        return NextResponse.json(
          { error: "A valid session end date is required." },
          { status: 400 }
        );
      }

      updates.end_date = body.end_date;
    }

    if (Object.keys(updates).length === 0 && body.is_active === undefined) {
      return NextResponse.json(
        { error: "No valid session updates were provided." },
        { status: 400 }
      );
    }

    const finalStartDate =
      updates.start_date || existingSession.start_date;

    const finalEndDate =
      updates.end_date || existingSession.end_date;

    if (finalStartDate > finalEndDate) {
      return NextResponse.json(
        { error: "End date cannot be earlier than start date." },
        { status: 400 }
      );
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        {
          success: true,
          message: "Academic session is already inactive.",
          session: existingSession,
        },
        { status: 200 }
      );
    }

    const { data: updatedSession, error: updateError } = await supabase
      .from("academic_sessions")
      .update(updates)
      .eq("id", body.id)
      .select("id, session_name, start_date, end_date, is_active")
      .maybeSingle();

    if (updateError) {
      console.error("Academic session update error:", updateError);

      if (updateError.code === "23505") {
        return NextResponse.json(
          { error: "An academic session with this configuration already exists." },
          { status: 409 }
        );
      }

      if (updateError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to update academic sessions." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to update academic session." },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: "Academic session not found or you do not have permission to update it." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Academic session updated successfully.",
        session: updatedSession,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Academic session update API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

// DELETE: Delete only completely unused inactive sessions
export async function DELETE(request: Request) {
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

    const parsed = await parseRequestBody(request);

    if (parsed.error || !parsed.body) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status }
      );
    }

    const body = parsed.body;

    if (!isValidUUID(body.id)) {
      return NextResponse.json(
        { error: "A valid academic session ID is required." },
        { status: 400 }
      );
    }

    const { data: session, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id, session_name, is_active")
      .eq("id", body.id)
      .maybeSingle();

    if (sessionError) {
      console.error("Session deletion lookup error:", sessionError);

      return NextResponse.json(
        { error: "Unable to verify academic session." },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { error: "Academic session not found." },
        { status: 404 }
      );
    }

    if (session.is_active) {
      return NextResponse.json(
        { error: "The active academic session cannot be deleted. Activate another session first." },
        { status: 409 }
      );
    }

    // Check every table that references academic_sessions.
    // A session with any linked record must never be deleted.
    const [
      admissionApplications,
      attendanceSessions,
      classSubjects,
      classTimetable,
      classes,
      examinations,
      feeInvoices,
      feeStructures,
      studentEnrollments,
      teacherAllocations,
    ] = await Promise.all([
      supabase.from("admission_applications")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("attendance_sessions")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("class_subjects")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("class_timetable")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("classes")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("examinations")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("fee_invoices")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("fee_structures")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("student_enrollments")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),

      supabase.from("teacher_subject_allocations")
        .select("id", { count: "exact", head: true })
        .eq("academic_session_id", body.id),
    ]);

    const checks = [
      admissionApplications,
      attendanceSessions,
      classSubjects,
      classTimetable,
      classes,
      examinations,
      feeInvoices,
      feeStructures,
      studentEnrollments,
      teacherAllocations,
    ];

    const failedCheck = checks.find((result) => result.error);

    if (failedCheck) {
      console.error("Academic session dependency check error:", failedCheck.error);

      return NextResponse.json(
        {
          error: "Unable to safely verify all academic records. Session deletion has been blocked.",
        },
        { status: 500 }
      );
    }

    const linkedRecords = {
      admission_applications: admissionApplications.count || 0,
      attendance_sessions: attendanceSessions.count || 0,
      class_subjects: classSubjects.count || 0,
      class_timetable: classTimetable.count || 0,
      classes: classes.count || 0,
      examinations: examinations.count || 0,
      fee_invoices: feeInvoices.count || 0,
      fee_structures: feeStructures.count || 0,
      student_enrollments: studentEnrollments.count || 0,
      teacher_subject_allocations: teacherAllocations.count || 0,
    };

    const hasLinkedRecords = Object.values(linkedRecords).some(
      (count) => count > 0
    );

    if (hasLinkedRecords) {
      return NextResponse.json(
        {
          error: "This academic session contains linked academic records and cannot be deleted.",
          linked_records: linkedRecords,
        },
        { status: 409 }
      );
    }

    const { data: deletedSession, error: deleteError } = await supabase
      .from("academic_sessions")
      .delete()
      .eq("id", body.id)
      .eq("is_active", false)
      .select("id, session_name")
      .maybeSingle();

    if (deleteError) {
      console.error("Academic session deletion error:", deleteError);

      if (deleteError.code === "23503") {
        return NextResponse.json(
          { error: "This session is referenced by other records and cannot be deleted." },
          { status: 409 }
        );
      }

      if (deleteError.code === "42501") {
        return NextResponse.json(
          { error: "You do not have permission to delete academic sessions." },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Unable to delete academic session." },
        { status: 500 }
      );
    }

    if (!deletedSession) {
      return NextResponse.json(
        { error: "Session was not deleted. It may have become active or you may not have permission." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Unused academic session deleted successfully.",
        session: deletedSession,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Academic session deletion API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}