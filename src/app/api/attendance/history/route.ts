import { NextResponse } from "next/server";
import {
  authorizeAttendanceReadScope,
  getAttendanceAuthorization,
  getAttendanceReadRole,
  isUuid,
  isValidDate,
} from "@/lib/attendance-server";

const PAGE_SIZE = 50;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: Request) {
  const authorization = await getAttendanceAuthorization();

  if ("error" in authorization) return authorization.error;

  const { supabase, user, roles } = authorization;
  if (!getAttendanceReadRole(roles)) {
    return failure("Attendance access is not available for this account.", 403);
  }
  const params = new URL(request.url).searchParams;
  const selectedAttendanceSessionId = params.get("attendance_session_id");

  if (selectedAttendanceSessionId) {
    if (!isUuid(selectedAttendanceSessionId)) {
      return failure("Select a valid attendance record.", 400);
    }

    const requestedSessionId = params.get("academic_session_id");
    const requestedClassId = params.get("class_id");
    const requestedSectionId = params.get("section_id");
    if (
      (requestedSessionId && !isUuid(requestedSessionId)) ||
      (requestedClassId && !isUuid(requestedClassId)) ||
      (requestedSectionId && !isUuid(requestedSectionId))
    ) {
      return failure("Select valid attendance scope filters.", 400);
    }

    const { data: attendanceSession, error: sessionError } = await supabase
      .from("attendance_sessions")
      .select("id, academic_session_id, class_id, section_id, attendance_date, marking_method")
      .eq("id", selectedAttendanceSessionId)
      .maybeSingle();

    if (sessionError) {
      console.error("Attendance history detail session error:", sessionError);
      return failure("Unable to load attendance history under your access policies.", 403);
    }

    if (!attendanceSession) return failure("Attendance record not found.", 404);

    const scope = await authorizeAttendanceReadScope(
      supabase,
      user.id,
      roles,
      attendanceSession.academic_session_id,
      attendanceSession.class_id,
      attendanceSession.section_id
    );
    if (!scope.allowed) {
      return failure(scope.reason || "Attendance is outside your assigned scope.", scope.status);
    }
    if (
      !scope.isManager &&
      ((requestedSessionId && requestedSessionId !== attendanceSession.academic_session_id) ||
        (requestedClassId && requestedClassId !== attendanceSession.class_id) ||
        (requestedSectionId && requestedSectionId !== attendanceSession.section_id))
    ) {
      return failure("Attendance is outside your assigned scope.", 403);
    }

    const { data: records, error: recordsError } = await supabase
      .from("attendance_records")
      .select("id, student_id, attendance_status, check_in_time, remarks, updated_at")
      .eq("attendance_session_id", attendanceSession.id)
      .order("created_at", { ascending: true });

    if (recordsError) {
      console.error("Attendance history detail records error:", recordsError);
      return failure("Unable to load saved student attendance under your access policies.", 403);
    }

    const studentIds = [...new Set((records || []).map((record) => record.student_id))];
    const { data: students, error: studentsError } = studentIds.length
      ? await supabase
          .from("students")
          .select("id, admission_number, first_name, last_name, photo_url")
          .in("id", studentIds)
      : { data: [], error: null };

    if (studentsError) {
      console.error("Attendance history detail student error:", studentsError);
      return failure("Unable to load student details under your access policies.", 403);
    }

    const [{ data: schoolClass, error: classError }, { data: section, error: sectionError }] =
      await Promise.all([
        supabase
          .from("classes")
          .select("id, class_name")
          .eq("id", attendanceSession.class_id)
          .maybeSingle(),
        supabase
          .from("sections")
          .select("id, section_name")
          .eq("id", attendanceSession.section_id)
          .maybeSingle(),
      ]);

    if (classError || sectionError) {
      console.error("Attendance history detail class or section lookup error:", {
        classError,
        sectionError,
      });
      return failure("Unable to load attendance class details under your access policies.", 403);
    }

    const studentMap = new Map((students || []).map((student) => [student.id, student]));

    return NextResponse.json({
      attendance_session: attendanceSession,
      class_name: schoolClass?.class_name || "Unavailable class",
      section_name: section?.section_name || "Unavailable section",
      records: (records || []).map((record) => ({
        ...record,
        student: studentMap.get(record.student_id) || null,
      })),
    });
  }

  const sessionId = params.get("academic_session_id");
  const classId = params.get("class_id");
  const sectionId = params.get("section_id");
  const dateFrom = params.get("date_from");
  const dateTo = params.get("date_to");
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);

  if (!isUuid(sessionId)) return failure("Select a valid academic session to view history.", 400);
  if (classId && !isUuid(classId)) return failure("Select a valid class.", 400);
  if (sectionId && !isUuid(sectionId)) return failure("Select a valid section.", 400);
  if (sectionId && !classId) return failure("Select a class before filtering by section.", 400);
  if (dateFrom && !isValidDate(dateFrom)) return failure("Select a valid start date.", 400);
  if (dateTo && !isValidDate(dateTo)) return failure("Select a valid end date.", 400);
  if (dateFrom && dateTo && dateFrom > dateTo) return failure("Start date must not follow end date.", 400);

  const scope = await authorizeAttendanceReadScope(
    supabase,
    user.id,
    roles,
    sessionId,
    classId,
    sectionId
  );
  if (!scope.allowed) {
    return failure(scope.reason || "Attendance is outside your assigned scope.", scope.status);
  }

  let query = supabase
    .from("attendance_sessions")
    .select("id, academic_session_id, class_id, section_id, attendance_date", { count: "exact" })
    .eq("academic_session_id", sessionId);

  if (classId) query = query.eq("class_id", classId);
  if (sectionId) query = query.eq("section_id", sectionId);
  if (dateFrom) query = query.gte("attendance_date", dateFrom);
  if (dateTo) query = query.lte("attendance_date", dateTo);

  const { data: attendanceSessions, error: historyError, count } = await query
    .order("attendance_date", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (historyError) {
    console.error("Attendance history list error:", historyError);
    return failure("Unable to load attendance history under your access policies.", 403);
  }

  const sessions = attendanceSessions || [];
  const sessionIds = sessions.map((item) => item.id);
  const classIds = [...new Set(sessions.map((item) => item.class_id))];
  const sectionIds = [...new Set(sessions.map((item) => item.section_id))];

  const [classesResult, sectionsResult, recordsResult] = await Promise.all([
    classIds.length
      ? supabase.from("classes").select("id, class_name").in("id", classIds)
      : Promise.resolve({ data: [], error: null }),
    sectionIds.length
      ? supabase.from("sections").select("id, section_name").in("id", sectionIds)
      : Promise.resolve({ data: [], error: null }),
    sessionIds.length
      ? supabase
          .from("attendance_records")
          .select("attendance_session_id, attendance_status")
          .in("attendance_session_id", sessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const failedLookup = classesResult.error || sectionsResult.error || recordsResult.error;

  if (failedLookup) {
    console.error("Attendance history summary lookup error:", failedLookup);
    return failure("Unable to load attendance summaries under your access policies.", 403);
  }

  const classMap = new Map((classesResult.data || []).map((item) => [item.id, item.class_name]));
  const sectionMap = new Map((sectionsResult.data || []).map((item) => [item.id, item.section_name]));
  const summaryMap = new Map<string, { total: number; present: number; absent: number; late: number; leave: number }>();

  for (const record of recordsResult.data || []) {
    const summary = summaryMap.get(record.attendance_session_id) || {
      total: 0,
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
    };

    summary.total += 1;
    if (record.attendance_status in summary && record.attendance_status !== "total") {
      summary[record.attendance_status as "present" | "absent" | "late" | "leave"] += 1;
    }
    summaryMap.set(record.attendance_session_id, summary);
  }

  return NextResponse.json({
    history: sessions.map((item) => ({
      ...item,
      class_name: classMap.get(item.class_id) || "Unavailable class",
      section_name: sectionMap.get(item.section_id) || "Unavailable section",
      summary: summaryMap.get(item.id) || {
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
      },
    })),
    page,
    page_size: PAGE_SIZE,
    total: count || 0,
    total_pages: Math.ceil((count || 0) / PAGE_SIZE),
  });
}
