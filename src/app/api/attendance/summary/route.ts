import { NextResponse } from "next/server";
import {
  authorizeAttendanceReadScope,
  getAttendanceAuthorization,
  isUuid,
  isValidDate,
} from "@/lib/attendance-server";

const PAGE_SIZE = 500;
const LOOKUP_BATCH_SIZE = 100;
const ELIGIBLE_ENROLLMENT_STATUSES = ["enrolled", "promoted"];
const ATTENDANCE_STATUSES = ["present", "absent", "late", "leave"] as const;
type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
type StatusCounts = Record<AttendanceStatus, number>;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function emptyCounts(): StatusCounts {
  return { present: 0, absent: 0, late: 0, leave: 0 };
}

function attendancePercentage(counts: StatusCounts) {
  const marked = counts.present + counts.absent + counts.late + counts.leave;
  return marked ? ((counts.present + counts.late) / marked) * 100 : 0;
}

function groupKey(classId: string, sectionId: string) {
  return `${classId}:${sectionId}`;
}

function countStatus(counts: StatusCounts, status: string) {
  if (ATTENDANCE_STATUSES.includes(status as AttendanceStatus)) {
    counts[status as AttendanceStatus] += 1;
    return true;
  }
  return false;
}

function dateRangeOverlaps(
  first: string,
  last: string,
  rangeStart: string,
  rangeEnd: string
) {
  return first <= rangeEnd && last >= rangeStart;
}

export async function GET(request: Request) {
  const authorization = await getAttendanceAuthorization();

  if ("error" in authorization) return authorization.error;

  const { supabase, user, roles } = authorization;
  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id");
  const classId = params.get("class_id");
  const sectionId = params.get("section_id");
  const dateFrom = params.get("date_from");
  const dateTo = params.get("date_to");
  const today = params.get("today");

  if (!isUuid(sessionId)) return failure("Select a valid academic session.", 400);
  if (classId && !isUuid(classId)) return failure("Select a valid class.", 400);
  if (sectionId && !isUuid(sectionId)) return failure("Select a valid section.", 400);
  if (sectionId && !classId) return failure("Select a class before filtering by section.", 400);
  if (!isValidDate(dateFrom) || !isValidDate(dateTo)) {
    return failure("Select a valid date range.", 400);
  }
  if (dateFrom > dateTo) return failure("Start date must not follow end date.", 400);
  if (!isValidDate(today)) return failure("Unable to determine today's date.", 400);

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

  const { data: academicSession, error: sessionError } = await supabase
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date, is_active")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError) {
    console.error("Attendance summary session lookup error:", sessionError);
    return failure("Unable to load the academic session under your access policies.", 403);
  }
  if (!academicSession) return failure("Academic session not found.", 404);
  if (dateFrom < academicSession.start_date || dateTo > academicSession.end_date) {
    return failure("Date range must fall within the selected academic session.", 400);
  }

  const { data: allClasses, error: classesError } = await supabase
    .from("classes")
    .select("id, class_name, class_order")
    .eq("academic_session_id", sessionId)
    .order("class_order", { ascending: true });

  if (classesError) {
    console.error("Attendance summary class lookup error:", classesError);
    return failure("Unable to load classes under your access policies.", 403);
  }

  const selectedClasses = (allClasses || []).filter(
    (schoolClass) => !classId || schoolClass.id === classId
  );
  if (classId && selectedClasses.length === 0) {
    return failure("Class is not available in this academic session.", 404);
  }

  const classIds = selectedClasses.map((schoolClass) => schoolClass.id);
  const { data: allSections, error: sectionsError } = classIds.length
    ? await supabase
        .from("sections")
        .select("id, class_id, section_name")
        .in("class_id", classIds)
        .order("section_name", { ascending: true })
    : { data: [], error: null };

  if (sectionsError) {
    console.error("Attendance summary section lookup error:", sectionsError);
    return failure("Unable to load sections under your access policies.", 403);
  }

  const selectedSections = (allSections || []).filter(
    (section) => !sectionId || section.id === sectionId
  );
  if (sectionId && selectedSections.length === 0) {
    return failure("Section is not available in the selected class.", 404);
  }

  const classNameById = new Map(
    selectedClasses.map((schoolClass) => [schoolClass.id, schoolClass.class_name])
  );
  const sectionIds = selectedSections.map((section) => section.id);
  const enrollmentRows: {
    student_id: string;
    class_id: string;
    section_id: string;
    enrollment_date: string;
  }[] = [];

  for (let offset = 0; classIds.length && sectionIds.length; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("student_enrollments")
      .select("id, student_id, class_id, section_id, enrollment_date")
      .eq("academic_session_id", sessionId)
      .in("class_id", classIds)
      .in("section_id", sectionIds)
      .in("enrollment_status", ELIGIBLE_ENROLLMENT_STATUSES)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      console.error("Attendance summary enrollment lookup error:", error);
      return failure("Unable to load enrolled students under your access policies.", 403);
    }

    enrollmentRows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const studentIds = [...new Set(enrollmentRows.map((enrollment) => enrollment.student_id))];
  const activeStudentIds = new Set<string>();
  const visibleStudentIds = new Set<string>();

  for (let offset = 0; offset < studentIds.length; offset += LOOKUP_BATCH_SIZE) {
    const ids = studentIds.slice(offset, offset + LOOKUP_BATCH_SIZE);
    const { data, error } = await supabase
      .from("students")
      .select("id, student_status")
      .in("id", ids);

    if (error) {
      console.error("Attendance summary student lookup error:", error);
      return failure("Unable to verify enrolled student status under your access policies.", 403);
    }

    for (const student of data || []) {
      visibleStudentIds.add(student.id);
      if (student.student_status === "active") activeStudentIds.add(student.id);
    }
  }

  if (visibleStudentIds.size !== studentIds.length) {
    return failure(
      "Some enrolled students are not visible under your current access policies.",
      403
    );
  }

  const rosterByGroup = new Map<string, Map<string, string>>();
  for (const enrollment of enrollmentRows) {
    if (!activeStudentIds.has(enrollment.student_id)) continue;
    const key = groupKey(enrollment.class_id, enrollment.section_id);
    const students = rosterByGroup.get(key) || new Map<string, string>();
    const previousEnrollmentDate = students.get(enrollment.student_id);
    if (!previousEnrollmentDate || enrollment.enrollment_date < previousEnrollmentDate) {
      students.set(enrollment.student_id, enrollment.enrollment_date);
    }
    rosterByGroup.set(key, students);
  }

  const reportSessions: {
    id: string;
    class_id: string;
    section_id: string;
    attendance_date: string;
  }[] = [];

  for (let offset = 0; classIds.length && sectionIds.length; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("id, class_id, section_id, attendance_date")
      .eq("academic_session_id", sessionId)
      .in("class_id", classIds)
      .in("section_id", sectionIds)
      .gte("attendance_date", dateFrom)
      .lte("attendance_date", dateTo)
      .order("attendance_date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      console.error("Attendance summary sessions lookup error:", error);
      return failure("Unable to load attendance sessions under your access policies.", 403);
    }

    reportSessions.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const sessionById = new Map(reportSessions.map((item) => [item.id, item]));
  const sessionExpected = new Map<string, number>();
  const classStats = new Map<
    string,
    {
      students: Set<string>;
      expectedEntries: number;
      markedEntries: number;
      attendance_sessions: number;
      counts: StatusCounts;
    }
  >();

  for (const schoolClass of selectedClasses) {
    classStats.set(schoolClass.id, {
      students: new Set<string>(),
      expectedEntries: 0,
      markedEntries: 0,
      attendance_sessions: 0,
      counts: emptyCounts(),
    });
  }

  for (const section of selectedSections) {
    const roster = rosterByGroup.get(groupKey(section.class_id, section.id));
    if (!roster) continue;
    const classSummary = classStats.get(section.class_id);
    if (!classSummary) continue;

    for (const [studentId, enrollmentDate] of roster) {
      if (enrollmentDate <= dateTo) classSummary.students.add(studentId);
    }
  }

  for (const attendanceSession of reportSessions) {
    const key = groupKey(attendanceSession.class_id, attendanceSession.section_id);
    const roster = rosterByGroup.get(key);
    let expected = 0;
    for (const enrollmentDate of roster?.values() || []) {
      if (enrollmentDate <= attendanceSession.attendance_date) expected += 1;
    }
    sessionExpected.set(attendanceSession.id, expected);

    const classSummary = classStats.get(attendanceSession.class_id);
    if (classSummary) {
      classSummary.expectedEntries += expected;
      classSummary.attendance_sessions += 1;
    }
  }

  const overallCounts = emptyCounts();
  const monthlyCounts = emptyCounts();
  const todayCounts = emptyCounts();
  const monthlyAnchor =
    today >= dateFrom && today <= dateTo ? today : dateTo;
  const monthlyDateStart = `${monthlyAnchor.slice(0, 7)}-01`;
  const monthlyDateEnd = new Date(
    Date.UTC(Number(monthlyAnchor.slice(0, 4)), Number(monthlyAnchor.slice(5, 7)), 0)
  ).toISOString().slice(0, 10);
  const monthlyStart = monthlyDateStart < dateFrom ? dateFrom : monthlyDateStart;
  const monthlyEnd = monthlyDateEnd > dateTo ? dateTo : monthlyDateEnd;
  const monthlySessionIds = new Set(
    reportSessions
      .filter((item) => item.attendance_date >= monthlyStart && item.attendance_date <= monthlyEnd)
      .map((item) => item.id)
  );
  const todayInRange =
    today >= academicSession.start_date &&
    today <= academicSession.end_date &&
    today >= dateFrom &&
    today <= dateTo;
  const todaySessionIds = new Set(
    todayInRange
      ? reportSessions.filter((item) => item.attendance_date === today).map((item) => item.id)
      : []
  );
  const trendByDate = new Map<
    string,
    { attendance_sessions: number; counts: StatusCounts }
  >();

  for (const attendanceSession of reportSessions) {
    const summary = trendByDate.get(attendanceSession.attendance_date) || {
      attendance_sessions: 0,
      counts: emptyCounts(),
    };
    summary.attendance_sessions += 1;
    trendByDate.set(attendanceSession.attendance_date, summary);
  }

  let markedEntries = 0;
  let monthlyMarkedEntries = 0;
  let todayMarkedEntries = 0;
  const seenRecords = new Set<string>();

  for (
    let sessionOffset = 0;
    sessionOffset < reportSessions.length;
    sessionOffset += LOOKUP_BATCH_SIZE
  ) {
    const sessionIds = reportSessions
      .slice(sessionOffset, sessionOffset + LOOKUP_BATCH_SIZE)
      .map((item) => item.id);

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("attendance_session_id, student_id, attendance_status")
        .in("attendance_session_id", sessionIds)
        .order("attendance_session_id", { ascending: true })
        .order("student_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        console.error("Attendance summary records lookup error:", error);
        return failure("Unable to load attendance records under your access policies.", 403);
      }

      const rows = data || [];
      for (const record of rows) {
        const attendanceSession = sessionById.get(record.attendance_session_id);
        if (!attendanceSession) continue;
        const recordKey = `${record.attendance_session_id}:${record.student_id}`;
        if (seenRecords.has(recordKey)) continue;
        seenRecords.add(recordKey);

        const roster = rosterByGroup.get(
          groupKey(attendanceSession.class_id, attendanceSession.section_id)
        );
        const enrollmentDate = roster?.get(record.student_id);
        if (!enrollmentDate || enrollmentDate > attendanceSession.attendance_date) continue;

        const classSummary = classStats.get(attendanceSession.class_id);
        const trend = trendByDate.get(attendanceSession.attendance_date);
        const counted = countStatus(overallCounts, record.attendance_status);
        if (!counted) continue;

        markedEntries += 1;
        if (classSummary) {
          countStatus(classSummary.counts, record.attendance_status);
          classSummary.markedEntries += 1;
        }
        if (trend) countStatus(trend.counts, record.attendance_status);

        if (monthlySessionIds.has(record.attendance_session_id)) {
          countStatus(monthlyCounts, record.attendance_status);
          monthlyMarkedEntries += 1;
        }
        if (todaySessionIds.has(record.attendance_session_id)) {
          countStatus(todayCounts, record.attendance_status);
          todayMarkedEntries += 1;
        }
      }

      if (rows.length < PAGE_SIZE) break;
    }
  }

  const enrolledStudentIds = new Set<string>();
  for (const summary of classStats.values()) {
    for (const studentId of summary.students) enrolledStudentIds.add(studentId);
  }
  const totalEnrolledStudents = enrolledStudentIds.size;

  let todayEnrolledStudents = 0;
  if (todayInRange) {
    const seenTodayStudents = new Set<string>();
    for (const section of selectedSections) {
      const roster = rosterByGroup.get(groupKey(section.class_id, section.id));
      for (const [studentId, enrollmentDate] of roster || []) {
        if (enrollmentDate <= today) seenTodayStudents.add(studentId);
      }
    }
    todayEnrolledStudents = seenTodayStudents.size;
  }

  const monthlySessions = reportSessions.filter((item) =>
    monthlySessionIds.has(item.id)
  );
  const todayExpectedEntries = [...todaySessionIds].reduce(
    (total, id) => total + (sessionExpected.get(id) || 0),
    0
  );
  const trend = [...trendByDate.entries()].map(([date, summary]) => ({
    date,
    attendance_sessions: summary.attendance_sessions,
    ...summary.counts,
    attendance_percentage: attendancePercentage(summary.counts),
  }));
  const classBreakdown = selectedClasses.map((schoolClass) => {
    const summary = classStats.get(schoolClass.id)!;
    return {
      class_id: schoolClass.id,
      class_name: classNameById.get(schoolClass.id) || schoolClass.class_name,
      total_students: summary.students.size,
      attendance_sessions: summary.attendance_sessions,
      ...summary.counts,
      marked_entries: summary.markedEntries,
      not_marked: Math.max(0, summary.expectedEntries - summary.markedEntries),
      attendance_percentage: attendancePercentage(summary.counts),
    };
  });
  const todayAttendanceSessionExists = todaySessionIds.size > 0;

  return NextResponse.json({
    academic_session: academicSession,
    date_from: dateFrom,
    date_to: dateTo,
    today_date: today,
    today_in_range: todayInRange,
    today_attendance_session_exists: todayAttendanceSessionExists,
    today: {
      total_enrolled_students: todayEnrolledStudents,
      attendance_sessions: todaySessionIds.size,
      ...todayCounts,
      marked_entries: todayMarkedEntries,
      not_marked: todayAttendanceSessionExists
        ? Math.max(0, todayExpectedEntries - todayMarkedEntries)
        : 0,
      attendance_percentage: attendancePercentage(todayCounts),
    },
    monthly: {
      month: monthlyAnchor.slice(0, 7),
      date_from: dateRangeOverlaps(
        monthlyDateStart,
        monthlyDateEnd,
        dateFrom,
        dateTo
      )
        ? monthlyStart
        : null,
      date_to: dateRangeOverlaps(
        monthlyDateStart,
        monthlyDateEnd,
        dateFrom,
        dateTo
      )
        ? monthlyEnd
        : null,
      total_attendance_sessions: monthlySessions.length,
      ...monthlyCounts,
      marked_entries: monthlyMarkedEntries,
      attendance_percentage: attendancePercentage(monthlyCounts),
    },
    overall: {
      total_enrolled_students: totalEnrolledStudents,
      total_attendance_sessions: reportSessions.length,
      ...overallCounts,
      marked_entries: markedEntries,
      attendance_percentage: attendancePercentage(overallCounts),
    },
    classes: classBreakdown,
    trend,
  });
}
