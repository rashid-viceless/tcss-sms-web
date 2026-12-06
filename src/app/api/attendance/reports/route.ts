import { NextResponse } from "next/server";
import {
  authorizeAttendanceReadScope,
  getAttendanceAuthorization,
  isUuid,
  isValidDate,
} from "@/lib/attendance-server";

const PAGE_SIZE = 500;
const ELIGIBLE_ENROLLMENT_STATUSES = ["enrolled", "promoted"];
const ATTENDANCE_STATUSES = ["present", "absent", "late", "leave"] as const;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function reportDateRange(
  year: number,
  month: number,
  sessionStart: string,
  sessionEnd: string
) {
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  return {
    start: monthStart < sessionStart ? sessionStart : monthStart,
    end: monthEnd > sessionEnd ? sessionEnd : monthEnd,
    monthEnd,
  };
}

export async function GET(request: Request) {
  const authorization = await getAttendanceAuthorization();

  if ("error" in authorization) return authorization.error;

  const { supabase, user, roles } = authorization;
  const params = new URL(request.url).searchParams;
  const reportType = params.get("type");
  const sessionId = params.get("academic_session_id");
  const classId = params.get("class_id");
  const sectionId = params.get("section_id");

  if (reportType !== "daily" && reportType !== "monthly") {
    return failure("Choose a daily or monthly attendance report.", 400);
  }
  if (!isUuid(sessionId)) return failure("Select a valid academic session.", 400);
  if (!isUuid(classId)) return failure("Select a valid class.", 400);
  if (!isUuid(sectionId)) return failure("Select a valid section.", 400);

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

  const [
    { data: academicSession, error: sessionError },
    { data: schoolClass, error: classError },
  ] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date")
      .eq("id", sessionId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, academic_session_id, class_name")
      .eq("id", classId)
      .eq("academic_session_id", sessionId)
      .maybeSingle(),
  ]);

  if (sessionError || classError) {
    console.error("Attendance report session or class validation error:", {
      sessionError,
      classError,
    });
    return failure("Unable to validate report filters under your access policies.", 403);
  }

  if (!academicSession) return failure("Academic session not found.", 404);
  if (!schoolClass) return failure("Class is not available in this academic session.", 404);

  const { data: section, error: sectionError } = await supabase
    .from("sections")
    .select("id, class_id, section_name")
    .eq("id", sectionId)
    .eq("class_id", classId)
    .maybeSingle();

  if (sectionError) {
    console.error("Attendance report section validation error:", sectionError);
    return failure("Unable to validate the selected section.", 403);
  }

  if (!section) return failure("Section is not available in the selected class.", 404);

  if (reportType === "daily") {
    const reportDate = params.get("attendance_date");

    if (!isValidDate(reportDate)) return failure("Select a valid attendance date.", 400);
    if (reportDate < academicSession.start_date || reportDate > academicSession.end_date) {
      return failure("Report date must fall within the selected academic session.", 400);
    }

    const [
      { data: enrollments, error: enrollmentError },
      { data: attendanceSession, error: attendanceSessionError },
    ] = await Promise.all([
      supabase
        .from("student_enrollments")
        .select("id, student_id, roll_number, enrollment_date")
        .eq("academic_session_id", sessionId)
        .eq("class_id", classId)
        .eq("section_id", sectionId)
        .lte("enrollment_date", reportDate)
        .in("enrollment_status", ELIGIBLE_ENROLLMENT_STATUSES),
      supabase
        .from("attendance_sessions")
        .select("id, class_id, section_id, attendance_date")
        .eq("academic_session_id", sessionId)
        .eq("class_id", classId)
        .eq("section_id", sectionId)
        .eq("attendance_date", reportDate)
        .maybeSingle(),
    ]);

    if (enrollmentError || attendanceSessionError) {
      console.error("Daily attendance report data lookup error:", {
        enrollmentError,
        attendanceSessionError,
      });
      return failure("Unable to load daily report data under your access policies.", 403);
    }

    const enrollmentByStudent = new Map(
      (enrollments || []).map((enrollment) => [
        enrollment.student_id,
        enrollment,
      ])
    );
    const enrollmentRows = [...enrollmentByStudent.values()];
    const studentIds = [...new Set(enrollmentRows.map((row) => row.student_id))];
    const { data: students, error: studentError } = studentIds.length
      ? await supabase
          .from("students")
          .select("id, admission_number, first_name, last_name, student_status")
          .in("id", studentIds)
      : { data: [], error: null };

    if (studentError) {
      console.error("Daily attendance report student lookup error:", studentError);
      return failure("Unable to load student details under your access policies.", 403);
    }

    const studentMap = new Map((students || []).map((student) => [student.id, student]));
    const enrolledStudents = enrollmentRows
      .filter((enrollment) => studentMap.get(enrollment.student_id)?.student_status === "active")
      .map((enrollment) => ({
        student_id: enrollment.student_id,
        roll_number: enrollment.roll_number,
        admission_number: studentMap.get(enrollment.student_id)!.admission_number,
        first_name: studentMap.get(enrollment.student_id)!.first_name,
        last_name: studentMap.get(enrollment.student_id)!.last_name,
        enrollment_date: enrollment.enrollment_date,
      }))
      .sort((first, second) => {
        if (!first.roll_number) {
          return second.roll_number
            ? 1
            : first.admission_number.localeCompare(second.admission_number);
        }
        if (!second.roll_number) return -1;
        return first.roll_number.localeCompare(second.roll_number, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      });

    let records: {
      id: string;
      student_id: string;
      attendance_status: string;
      remarks: string | null;
    }[] = [];

    if (attendanceSession) {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("id, student_id, attendance_status, remarks")
        .eq("attendance_session_id", attendanceSession.id);

      if (error) {
        console.error("Daily attendance report records lookup error:", error);
        return failure("Unable to load saved attendance under your access policies.", 403);
      }

      records = data || [];
    }

    const rosterIds = new Set(enrolledStudents.map((student) => student.student_id));
    const recordMap = new Map(
      records
        .filter((record) => rosterIds.has(record.student_id))
        .map((record) => [record.student_id, record])
    );
    const counts = { present: 0, absent: 0, late: 0, leave: 0 };

    for (const record of recordMap.values()) {
      if (ATTENDANCE_STATUSES.includes(record.attendance_status as (typeof ATTENDANCE_STATUSES)[number])) {
        counts[record.attendance_status as (typeof ATTENDANCE_STATUSES)[number]] += 1;
      }
    }

    const markedCount = Object.values(counts).reduce((total, value) => total + value, 0);
    const attendanceDenominator = markedCount;

    return NextResponse.json({
      report_type: "daily",
      academic_session: academicSession,
      school_class: schoolClass,
      section,
      attendance_date: reportDate,
      attendance_session_exists: Boolean(attendanceSession),
      total_enrolled_students: enrolledStudents.length,
      counts: {
        ...counts,
        marked: markedCount,
        not_marked: attendanceSession
          ? Math.max(0, enrolledStudents.length - markedCount)
          : 0,
        attendance_percentage: attendanceDenominator
          ? ((counts.present + counts.late) / attendanceDenominator) * 100
          : 0,
      },
      students: enrolledStudents.map((student) => {
        const record = recordMap.get(student.student_id);
        return {
          ...student,
          attendance_status: record?.attendance_status || null,
          remarks: record?.remarks || null,
        };
      }),
    });
  }

  const monthValue = params.get("month");
  const yearValue = params.get("year");
  const month = Number(monthValue);
  const year = Number(yearValue);

  if (!/^(0?[1-9]|1[0-2])$/.test(monthValue || "")) {
    return failure("Select a valid report month.", 400);
  }
  if (!/^\d{4}$/.test(yearValue || "") || !Number.isInteger(year) || year < 1900 || year > 9998) {
    return failure("Select a valid report year.", 400);
  }

  const range = reportDateRange(
    year,
    month,
    academicSession.start_date,
    academicSession.end_date
  );

  if (range.start > range.end) {
    return NextResponse.json({
      report_type: "monthly",
      academic_session: academicSession,
      school_class: schoolClass,
      section,
      month,
      year,
      date_from: null,
      date_to: null,
      total_enrolled_students: 0,
      total_attendance_sessions: 0,
      totals: {
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
        marked_entries: 0,
        attendance_percentage: 0,
      },
      students: [],
    });
  }

  const monthlySessionQuery = supabase
    .from("attendance_sessions")
    .select("id, attendance_date")
    .eq("academic_session_id", sessionId)
    .eq("class_id", classId)
    .eq("section_id", sectionId)
    .gte("attendance_date", range.start)
    .lte("attendance_date", range.end)
    .order("attendance_date", { ascending: true });

  const { data: attendanceSessions, error: sessionsError } = await monthlySessionQuery;

  if (sessionsError) {
    console.error("Monthly attendance report sessions lookup error:", sessionsError);
    return failure("Unable to load monthly attendance sessions under your access policies.", 403);
  }

  const reportSessions = attendanceSessions || [];
  const sessionIds = reportSessions.map((item) => item.id);
  const sessionDates = new Map(reportSessions.map((item) => [item.id, item.attendance_date]));
  const sessionMonthEnd = range.monthEnd < academicSession.end_date
    ? range.monthEnd
    : academicSession.end_date;

  const { data: enrollments, error: enrollmentError } = await supabase
    .from("student_enrollments")
    .select("student_id, roll_number, enrollment_date")
    .eq("academic_session_id", sessionId)
    .eq("class_id", classId)
    .eq("section_id", sectionId)
    .lte("enrollment_date", sessionMonthEnd)
    .in("enrollment_status", ELIGIBLE_ENROLLMENT_STATUSES);

  if (enrollmentError) {
    console.error("Monthly attendance report enrollment lookup error:", enrollmentError);
    return failure("Unable to load enrolled students under your access policies.", 403);
  }

  const enrollmentByStudent = new Map(
    (enrollments || []).map((enrollment) => [
      enrollment.student_id,
      enrollment,
    ])
  );
  const enrollmentRows = [...enrollmentByStudent.values()];
  const studentIds = [...new Set(enrollmentRows.map((row) => row.student_id))];
  const { data: students, error: studentError } = studentIds.length
    ? await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, student_status")
        .in("id", studentIds)
    : { data: [], error: null };

  if (studentError) {
    console.error("Monthly attendance report student lookup error:", studentError);
    return failure("Unable to load student details under your access policies.", 403);
  }

  const studentMap = new Map((students || []).map((student) => [student.id, student]));
  const enrolledStudents = enrollmentRows
    .filter((enrollment) => studentMap.get(enrollment.student_id)?.student_status === "active")
    .map((enrollment) => ({
      student_id: enrollment.student_id,
      roll_number: enrollment.roll_number,
      admission_number: studentMap.get(enrollment.student_id)!.admission_number,
      first_name: studentMap.get(enrollment.student_id)!.first_name,
      last_name: studentMap.get(enrollment.student_id)!.last_name,
      enrollment_date: enrollment.enrollment_date,
    }));

  const rosterMap = new Map(
    enrolledStudents.map((student) => [student.student_id, student])
  );
  const sessionSummaries = new Map(
    reportSessions.map((session) => [
      session.id,
      { present: 0, absent: 0, late: 0, leave: 0 },
    ])
  );
  const studentSummaries = new Map(
    enrolledStudents.map((student) => [
      student.student_id,
      { present: 0, absent: 0, late: 0, leave: 0, marked_days: 0 },
    ])
  );
  for (let offset = 0; sessionIds.length; offset += PAGE_SIZE) {
    const { data: recordPage, error: recordsError } = await supabase
      .from("attendance_records")
      .select("attendance_session_id, student_id, attendance_status")
      .in("attendance_session_id", sessionIds)
      .order("attendance_session_id", { ascending: true })
      .order("student_id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (recordsError) {
      console.error("Monthly attendance report records lookup error:", recordsError);
      return failure("Unable to load monthly attendance records under your access policies.", 403);
    }

    const pageRows = recordPage || [];
    for (const record of pageRows) {
      const student = rosterMap.get(record.student_id);
      const sessionSummary = sessionSummaries.get(record.attendance_session_id);
      const studentSummary = studentSummaries.get(record.student_id);
      const recordDate = sessionDates.get(record.attendance_session_id);

      if (
        !student ||
        !sessionSummary ||
        !studentSummary ||
        !recordDate ||
        recordDate < student.enrollment_date ||
        !ATTENDANCE_STATUSES.includes(record.attendance_status as (typeof ATTENDANCE_STATUSES)[number])
      ) {
        continue;
      }

      const status = record.attendance_status as (typeof ATTENDANCE_STATUSES)[number];
      sessionSummary[status] += 1;
      studentSummary[status] += 1;
      studentSummary.marked_days += 1;
    }

    if (pageRows.length < PAGE_SIZE) break;
  }

  const totals = { present: 0, absent: 0, late: 0, leave: 0 };
  for (const summary of sessionSummaries.values()) {
    totals.present += summary.present;
    totals.absent += summary.absent;
    totals.late += summary.late;
    totals.leave += summary.leave;
  }

  const markedEntries = totals.present + totals.absent + totals.late + totals.leave;
  const roster = enrolledStudents
    .map((student) => ({
      ...student,
      ...studentSummaries.get(student.student_id)!,
      attendance_percentage: studentSummaries.get(student.student_id)!.marked_days
        ? ((studentSummaries.get(student.student_id)!.present +
            studentSummaries.get(student.student_id)!.late) /
            studentSummaries.get(student.student_id)!.marked_days) *
          100
        : 0,
    }))
    .sort((first, second) => {
      if (!first.roll_number) {
        return second.roll_number
          ? 1
          : first.admission_number.localeCompare(second.admission_number);
      }
      if (!second.roll_number) return -1;
      return first.roll_number.localeCompare(second.roll_number, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

  return NextResponse.json({
    report_type: "monthly",
    academic_session: academicSession,
    school_class: schoolClass,
    section,
    month,
    year,
    date_from: range.start,
    date_to: range.end,
    total_enrolled_students: roster.length,
    total_attendance_sessions: reportSessions.length,
    totals: {
      ...totals,
      marked_entries: markedEntries,
      attendance_percentage: markedEntries
        ? ((totals.present + totals.late) / markedEntries) * 100
        : 0,
    },
    students: roster,
  });
}
