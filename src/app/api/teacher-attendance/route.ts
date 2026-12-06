import { NextResponse } from "next/server";
import {
  failureResponse,
  getActiveTeacherRoster,
  getTeacherAttendanceActor,
  isAllowedTeacherAttendanceOrigin,
  isValidTeacherAttendanceDate,
  isUuid,
  TEACHER_ATTENDANCE_STATUSES,
} from "@/lib/teacher-attendance-server";

export async function GET(request: Request) {
  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  if (!actor.canManage) {
    return failureResponse("Teacher attendance manager permission required.", 403);
  }

  const attendanceDate = new URL(request.url).searchParams.get("date");
  if (!isValidTeacherAttendanceDate(attendanceDate)) {
    return failureResponse("Select a valid attendance date.", 400);
  }

  const { roster, error: rosterError } = await getActiveTeacherRoster(actor);
  if (rosterError) return rosterError;

  const { data: attendanceSession, error: sessionError } = await actor.supabase
    .from("teacher_attendance_sessions")
    .select("id, attendance_date, marking_method, marked_by, created_at")
    .eq("attendance_date", attendanceDate)
    .maybeSingle();

  if (sessionError) {
    console.error("Teacher attendance session lookup error:", sessionError);
    return failureResponse("Unable to load saved attendance.", 500);
  }

  const { data: records, error: recordsError } = attendanceSession
    ? await actor.supabase
        .from("teacher_attendance_records")
        .select(
          "id, attendance_session_id, staff_id, attendance_status, remarks, created_at, updated_at"
        )
        .eq("attendance_session_id", attendanceSession.id)
    : { data: [], error: null };

  if (recordsError) {
    console.error("Teacher attendance records lookup error:", recordsError);
    return failureResponse("Unable to load saved Teacher attendance.", 500);
  }

  return NextResponse.json({
    attendance_date: attendanceDate,
    roster,
    attendance_session: attendanceSession,
    records: records || [],
  });
}

export async function POST(request: Request) {
  if (!isAllowedTeacherAttendanceOrigin(request)) {
    return failureResponse("Forbidden request origin.", 403);
  }

  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  if (!actor.canManage) {
    return failureResponse("Only Super Admins and Principals may mark or correct attendance.", 403);
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return failureResponse("Content-Type must be application/json.", 415);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return failureResponse("Invalid JSON request body.", 400);
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return failureResponse("Invalid Teacher attendance data.", 400);
  }

  const body = payload as Record<string, unknown>;
  if (!isValidTeacherAttendanceDate(body.attendance_date)) {
    return failureResponse("Select a valid attendance date.", 400);
  }

  if (
    !Array.isArray(body.records) ||
    body.records.length === 0 ||
    body.records.length > 1000
  ) {
    return failureResponse("Submit between 1 and 1000 attendance records.", 400);
  }

  const uniqueStaffIds = new Set<string>();
  const records: {
    staff_id: string;
    attendance_status: string;
    remarks: string | null;
  }[] = [];

  for (const rawRecord of body.records) {
    if (
      typeof rawRecord !== "object" ||
      rawRecord === null ||
      Array.isArray(rawRecord)
    ) {
      return failureResponse("One or more attendance records are invalid.", 400);
    }

    const record = rawRecord as Record<string, unknown>;
    if (
      !isUuid(record.staff_id) ||
      typeof record.attendance_status !== "string" ||
      !TEACHER_ATTENDANCE_STATUSES.includes(
        record.attendance_status as (typeof TEACHER_ATTENDANCE_STATUSES)[number]
      ) ||
      (record.remarks !== null && typeof record.remarks !== "string")
    ) {
      return failureResponse("One or more attendance records contain invalid values.", 400);
    }

    if (uniqueStaffIds.has(record.staff_id)) {
      return failureResponse("A Teacher appears more than once in this submission.", 400);
    }

    const remarks =
      typeof record.remarks === "string" ? record.remarks.trim() : null;
    if (remarks && remarks.length > 1000) {
      return failureResponse("Remarks cannot exceed 1000 characters.", 400);
    }

    uniqueStaffIds.add(record.staff_id);
    records.push({
      staff_id: record.staff_id,
      attendance_status: record.attendance_status,
      remarks: remarks || null,
    });
  }

  const { data: sessionId, error: saveError } = await actor.supabase.rpc(
    "save_teacher_attendance",
    {
      p_attendance_date: body.attendance_date,
      p_records: records,
    }
  );

  if (saveError || !sessionId) {
    console.error("Teacher attendance save RPC error:", saveError);
    const status = saveError?.code === "42501" ? 403 : 400;
    return NextResponse.json(
      { error: "Teacher attendance could not be saved atomically." },
      { status }
    );
  }

  return NextResponse.json({
    success: true,
    attendance_session_id: sessionId,
    saved_count: records.length,
  });
}
