import { NextResponse } from "next/server";
import {
  failureResponse,
  getActiveTeacherRoster,
  getOwnTeacherStaffId,
  getTeacherAttendanceActor,
  isValidTeacherAttendanceDate,
  isUuid,
} from "@/lib/teacher-attendance-server";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

function relatedRow<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] || null : value || null;
}

export async function GET(request: Request) {
  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  const params = new URL(request.url).searchParams;
  const dateFrom = params.get("date_from");
  const dateTo = params.get("date_to");
  const rawPage = Number.parseInt(params.get("page") || "1", 10);
  const rawPageSize = Number.parseInt(
    params.get("page_size") || String(DEFAULT_PAGE_SIZE),
    10
  );
  const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(MAX_PAGE_SIZE, Math.max(1, rawPageSize))
    : DEFAULT_PAGE_SIZE;

  if (dateFrom && !isValidTeacherAttendanceDate(dateFrom)) {
    return failureResponse("Select a valid start date.", 400);
  }
  if (dateTo && !isValidTeacherAttendanceDate(dateTo)) {
    return failureResponse("Select a valid end date.", 400);
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    return failureResponse("Start date must not follow end date.", 400);
  }

  let staffFilter = params.get("staff_id");
  let teacherOptions:
    | Awaited<ReturnType<typeof getActiveTeacherRoster>>["roster"]
    | undefined;

  if (actor.canManage) {
    if (staffFilter && !isUuid(staffFilter)) {
      return failureResponse("Select a valid Teacher.", 400);
    }

    const rosterResult = await getActiveTeacherRoster(actor);
    if (rosterResult.error) return rosterResult.error;
    teacherOptions = rosterResult.roster;
  } else {
    const ownStaff = await getOwnTeacherStaffId(actor);
    if (ownStaff.error) return ownStaff.error;
    staffFilter = ownStaff.staffId;
  }

  let query = actor.supabase
    .from("teacher_attendance_records")
    .select(
      "id, attendance_session_id, staff_id, employee_number_snapshot, teacher_name_snapshot, attendance_status, remarks, created_at, updated_at, teacher_attendance_sessions!inner(attendance_date)",
      { count: "exact" }
    );

  if (staffFilter) query = query.eq("staff_id", staffFilter);
  if (dateFrom) {
    query = query.gte(
      "teacher_attendance_sessions.attendance_date",
      dateFrom
    );
  }
  if (dateTo) {
    query = query.lte(
      "teacher_attendance_sessions.attendance_date",
      dateTo
    );
  }

  const {
    data: records,
    error: historyError,
    count,
  } = await query
    .order("attendance_date", {
      referencedTable: "teacher_attendance_sessions",
      ascending: false,
    })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (historyError) {
    console.error("Teacher attendance history lookup error:", historyError);
    return failureResponse(
      "Unable to load attendance history under your access policies.",
      403
    );
  }

  return NextResponse.json({
    history: (records || []).map((record) => ({
      ...record,
      session: relatedRow(record.teacher_attendance_sessions),
    })),
    teacher_options: teacherOptions || [],
    page,
    page_size: pageSize,
    total: count || 0,
    total_pages: Math.ceil((count || 0) / pageSize),
    scope: actor.canManage ? "school" : "self",
  });
}
