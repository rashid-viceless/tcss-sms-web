import { NextResponse } from "next/server";
import {
  getAttendanceAuthorization,
  isUuid,
  isValidDate,
  resolveTeacherAttendanceScope,
} from "@/lib/attendance-server";

const ATTENDANCE_STATUSES = ["present", "absent", "late", "leave"] as const;
const ELIGIBLE_ENROLLMENT_STATUSES = ["enrolled", "promoted"];
const MAX_RECORDS_PER_REQUEST = 500;
const UPSERT_BATCH_SIZE = 50;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function databaseFailure(error: { code?: string; message?: string }) {
  return error.code === "42501" ? 403 : 500;
}

function isAllowedOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const authorization = await getAttendanceAuthorization();

  if ("error" in authorization) return authorization.error;

  const { supabase, user, roles } = authorization;
  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id");
  const classId = params.get("class_id");
  const sectionId = params.get("section_id");
  const attendanceDate = params.get("attendance_date");

  const isManagerRole = roles.some((role) =>
    ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR"].includes(role)
  );

  if (roles.includes("PARENT")) {
    return failure("Parent access is not available for attendance records.", 403);
  }

  if (!isManagerRole && !roles.includes("TEACHER")) {
    return failure("Attendance access is not available for this account.", 403);
  }

  if (!sessionId && !isManagerRole && roles.includes("TEACHER")) {
    const { data: staffRows, error: staffError } = await supabase
      .from("staff")
      .select("id")
      .eq("user_id", user.id)
      .eq("employment_status", "active")
      .maybeSingle();

    if (staffError) {
      console.error("Teacher attendance session scope lookup error:", staffError);
      return failure("Unable to verify teacher attendance access.", 500);
    }

    if (!staffRows) {
      return failure("Teacher attendance access is not available for this account.", 403);
    }

    const { data: allocations, error: allocationError } = await supabase
      .from("teacher_subject_allocations")
      .select("academic_session_id")
      .eq("staff_id", staffRows.id);

    if (allocationError) {
      console.error("Teacher attendance allocations lookup error:", allocationError);
      return failure("Unable to verify teacher attendance allocations.", 500);
    }

    const allowedSessions = Array.from(
      new Set((allocations || []).map((item) => item.academic_session_id))
    );

    const { data: sessions, error } = allowedSessions.length
      ? await supabase
          .from("academic_sessions")
          .select("id, session_name, start_date, end_date, is_active")
          .in("id", allowedSessions)
          .order("start_date", { ascending: false })
      : { data: [], error: null };

    if (error) {
      console.error("Attendance session list error:", error);
      return failure("Unable to load academic sessions under your access policies.", 403);
    }

    return NextResponse.json({
      sessions: sessions || [],
      active_session: (sessions || []).find((session) => session.is_active) || null,
    });
  }

  if (!sessionId) {
    const { data: sessions, error } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false });

    if (error) {
      console.error("Attendance session list error:", error);
      return failure("Unable to load academic sessions under your access policies.", 403);
    }

    return NextResponse.json({
      sessions: sessions || [],
      active_session: (sessions || []).find((session) => session.is_active) || null,
    });
  }

  if (!isUuid(sessionId)) return failure("Select a valid academic session.", 400);
  if (classId && !isUuid(classId)) return failure("Select a valid class.", 400);
  if (sectionId && !isUuid(sectionId)) return failure("Select a valid section.", 400);

  let teacherAllocations: Array<{
    academic_session_id: string;
    class_id: string;
    section_id: string | null;
  }> = [];

  if (!isManagerRole && roles.includes("TEACHER")) {
    const teacherScope = await resolveTeacherAttendanceScope(
      supabase,
      user.id,
      sessionId,
      classId,
      sectionId
    );

    if (!teacherScope.allowed) {
      return failure(teacherScope.reason || "This attendance session is outside your assigned teacher scope.", teacherScope.status || 403);
    }

    teacherAllocations = teacherScope.allocations;
  }

  const { data: academicSession, error: sessionError } = await supabase
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date, is_active")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError) {
    console.error("Attendance academic session lookup error:", sessionError);
    return failure("Unable to load the selected academic session.", 403);
  }

  if (!academicSession) return failure("Academic session not found.", 404);

  const allowedClassIds = [
    ...new Set(
      teacherAllocations
        .filter((allocation) => allocation.academic_session_id === sessionId)
        .map((allocation) => allocation.class_id)
    ),
  ];
  const classesQuery = supabase
    .from("classes")
    .select("id, academic_session_id, class_name, class_order")
    .eq("academic_session_id", sessionId)
    .order("class_order", { ascending: true });
  const { data: classes, error: classesError } = isManagerRole
    ? await classesQuery
    : allowedClassIds.length
      ? await classesQuery.in("id", allowedClassIds)
      : { data: [], error: null };

  if (classesError) {
    console.error("Attendance class list error:", classesError);
    return failure("Unable to load classes under your access policies.", 403);
  }

  const visibleClasses = isManagerRole
    ? classes || []
    : (classes || []).filter((item) =>
        teacherAllocations.some(
          (allocation) =>
            allocation.academic_session_id === sessionId &&
            allocation.class_id === item.id
        )
      );

  if (!classId) {
    return NextResponse.json({ academic_session: academicSession, classes: visibleClasses });
  }

  const selectedClass = visibleClasses.find((item) => item.id === classId);

  if (!selectedClass) return failure("Class is not available in this academic session.", 404);

  const allowedSectionIds = [
    ...new Set(
      teacherAllocations
        .filter(
          (allocation) =>
            allocation.academic_session_id === sessionId &&
            allocation.class_id === classId &&
            allocation.section_id !== null
        )
        .map((allocation) => allocation.section_id as string)
    ),
  ];
  const sectionsQuery = supabase
    .from("sections")
    .select("id, class_id, section_name, capacity")
    .eq("class_id", classId)
    .order("section_name", { ascending: true });
  const { data: sections, error: sectionsError } = isManagerRole
    ? await sectionsQuery
    : allowedSectionIds.length
      ? await sectionsQuery.in("id", allowedSectionIds)
      : { data: [], error: null };

  if (sectionsError) {
    console.error("Attendance section list error:", sectionsError);
    return failure("Unable to load sections under your access policies.", 403);
  }

  const visibleSections = isManagerRole
    ? sections || []
    : (sections || []).filter((item) =>
        teacherAllocations.some(
          (allocation) =>
            allocation.academic_session_id === sessionId &&
            allocation.class_id === classId &&
            allocation.section_id === item.id
        )
      );

  if (!sectionId || !attendanceDate) {
    return NextResponse.json({
      academic_session: academicSession,
      selected_class: selectedClass,
      sections: visibleSections,
    });
  }

  if (!isValidDate(attendanceDate)) return failure("Select a valid attendance date.", 400);

  if (
    attendanceDate < academicSession.start_date ||
    attendanceDate > academicSession.end_date
  ) {
    return failure("Attendance date must fall within the selected academic session.", 400);
  }

  const selectedSection = visibleSections.find((item) => item.id === sectionId);

  if (!selectedSection) return failure("Section is not available in the selected class.", 404);

  const { data: enrollments, error: enrollmentError } = await supabase
    .from("student_enrollments")
    .select("id, student_id, roll_number, enrollment_status")
    .eq("academic_session_id", sessionId)
    .eq("class_id", classId)
    .eq("section_id", sectionId)
    .lte("enrollment_date", attendanceDate)
    .in("enrollment_status", ELIGIBLE_ENROLLMENT_STATUSES);

  if (enrollmentError) {
    console.error("Attendance roster enrollment error:", enrollmentError);
    return failure("Unable to load enrolled students under your access policies.", 403);
  }

  const eligibleEnrollments = enrollments || [];
  const studentIds = [...new Set(eligibleEnrollments.map((item) => item.student_id))];

  const { data: students, error: studentsError } = studentIds.length
    ? await supabase
        .from("students")
        .select("id, admission_number, first_name, last_name, student_status, photo_url")
        .in("id", studentIds)
    : { data: [], error: null };

  if (studentsError) {
    console.error("Attendance roster student error:", studentsError);
    return failure("Unable to load student records under your access policies.", 403);
  }

  const studentRows = students || [];

  if (studentRows.length !== studentIds.length) {
    return failure(
      "Some enrolled students are not visible under your current access policies.",
      403
    );
  }

  const studentMap = new Map(studentRows.map((student) => [student.id, student]));
  const roster = eligibleEnrollments
    .filter((enrollment) => studentMap.get(enrollment.student_id)?.student_status === "active")
    .map((enrollment) => ({
      enrollment_id: enrollment.id,
      student_id: enrollment.student_id,
      roll_number: enrollment.roll_number,
      ...studentMap.get(enrollment.student_id)!,
    }))
    .sort((first, second) => {
      if (!first.roll_number) return second.roll_number ? 1 : first.admission_number.localeCompare(second.admission_number);
      if (!second.roll_number) return -1;
      return first.roll_number.localeCompare(second.roll_number, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

  const { data: attendanceSession, error: attendanceSessionError } =
    await supabase
      .from("attendance_sessions")
      .select("id, academic_session_id, class_id, section_id, attendance_date, marking_method")
      .eq("academic_session_id", sessionId)
      .eq("section_id", sectionId)
      .eq("attendance_date", attendanceDate)
      .maybeSingle();

  if (attendanceSessionError) {
    console.error("Attendance session lookup error:", attendanceSessionError);
    return failure("Unable to load saved attendance under your access policies.", 403);
  }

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
      console.error("Attendance records lookup error:", error);
      return failure("Unable to load attendance records under your access policies.", 403);
    }

    records = data || [];
  }

  return NextResponse.json({
    academic_session: academicSession,
    selected_class: selectedClass,
    selected_section: selectedSection,
    attendance_session: attendanceSession,
    roster,
    records,
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return failure("Forbidden request origin.", 403);
  }

  const authorization = await getAttendanceAuthorization();

  if ("error" in authorization) return authorization.error;

  const { supabase, user, roles } = authorization;

  if (!roles.some((role) => role === "SUPER_ADMIN" || role === "PRINCIPAL")) {
    return failure("Only Super Admins and Principals can mark or correct attendance.", 403);
  }

  const contentType = request.headers.get("content-type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return failure("Content-Type must be application/json.", 415);
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return failure("Invalid JSON request body.", 400);
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return failure("Invalid attendance data.", 400);
  }

  const body = payload as Record<string, unknown>;
  const { academic_session_id, class_id, section_id, attendance_date } = body;

  if (
    typeof academic_session_id !== "string" ||
    !isUuid(academic_session_id) ||
    typeof class_id !== "string" ||
    !isUuid(class_id) ||
    typeof section_id !== "string" ||
    !isUuid(section_id)
  ) {
    return failure("Select a valid academic session, class and section.", 400);
  }

  if (!isValidDate(attendance_date)) return failure("Select a valid attendance date.", 400);

  if (!Array.isArray(body.records) || body.records.length === 0) {
    return failure("Mark at least one student before saving attendance.", 400);
  }

  if (body.records.length > MAX_RECORDS_PER_REQUEST) {
    return failure(`Save attendance in batches of no more than ${MAX_RECORDS_PER_REQUEST} students.`, 400);
  }

  const records = body.records as unknown[];
  const parsedRecords: {
    student_id: string;
    attendance_status: (typeof ATTENDANCE_STATUSES)[number];
    remarks: string | null;
  }[] = [];
  const uniqueStudentIds = new Set<string>();

  for (const record of records) {
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
      return failure("One or more attendance records are invalid.", 400);
    }

    const item = record as Record<string, unknown>;
    const studentId = item.student_id;
    const attendanceStatus = item.attendance_status;
    const rawRemarks = item.remarks;

    if (
      typeof studentId !== "string" ||
      !isUuid(studentId) ||
      typeof attendanceStatus !== "string" ||
      !ATTENDANCE_STATUSES.includes(
        attendanceStatus as (typeof ATTENDANCE_STATUSES)[number]
      ) ||
      (rawRemarks !== null && typeof rawRemarks !== "string")
    ) {
      return failure("One or more attendance records contain invalid values.", 400);
    }

    if (uniqueStudentIds.has(studentId)) {
      return failure("A student appears more than once in this attendance submission.", 400);
    }

    const remarks = typeof rawRemarks === "string" ? rawRemarks.trim() : null;

    if (remarks && remarks.length > 1000) {
      return failure("Remarks cannot exceed 1000 characters.", 400);
    }

    uniqueStudentIds.add(studentId);
    parsedRecords.push({
      student_id: studentId,
      attendance_status: attendanceStatus as (typeof ATTENDANCE_STATUSES)[number],
      remarks: remarks || null,
    });
  }

  const { data: academicSession, error: sessionError } = await supabase
    .from("academic_sessions")
    .select("id, start_date, end_date")
    .eq("id", academic_session_id)
    .maybeSingle();

  if (sessionError) {
    console.error("Attendance save session lookup error:", sessionError);
    return failure("Unable to verify the selected academic session.", 403);
  }

  if (!academicSession) return failure("Academic session not found.", 404);

  if (attendance_date < academicSession.start_date || attendance_date > academicSession.end_date) {
    return failure("Attendance date must fall within the selected academic session.", 400);
  }

  const { data: selectedClass, error: classError } = await supabase
    .from("classes")
    .select("id")
    .eq("id", class_id)
    .eq("academic_session_id", academic_session_id)
    .maybeSingle();

  if (classError) {
    console.error("Attendance save class validation error:", classError);
    return failure("Unable to verify the selected class.", 403);
  }

  if (!selectedClass) return failure("Class is not available in this academic session.", 404);

  const { data: selectedSection, error: sectionError } = await supabase
    .from("sections")
    .select("id")
    .eq("id", section_id)
    .eq("class_id", class_id)
    .maybeSingle();

  if (sectionError) {
    console.error("Attendance save section validation error:", sectionError);
    return failure("Unable to verify the selected section.", 403);
  }

  if (!selectedSection) return failure("Section is not available in the selected class.", 404);

  const submittedStudentIds = parsedRecords.map((record) => record.student_id);
  const { data: enrollments, error: enrollmentError } = await supabase
    .from("student_enrollments")
    .select("student_id")
    .eq("academic_session_id", academic_session_id)
    .eq("class_id", class_id)
    .eq("section_id", section_id)
    .lte("enrollment_date", attendance_date)
    .in("enrollment_status", ELIGIBLE_ENROLLMENT_STATUSES)
    .in("student_id", submittedStudentIds);

  if (enrollmentError) {
    console.error("Attendance save enrollment validation error:", enrollmentError);
    return failure("Unable to validate student enrollment under your access policies.", 403);
  }

  const enrolledStudentIds = [...new Set((enrollments || []).map((item) => item.student_id))];

  if (enrolledStudentIds.length !== uniqueStudentIds.size) {
    return failure("One or more selected students are not actively enrolled in this section.", 400);
  }

  const { data: activeStudents, error: studentError } = await supabase
    .from("students")
    .select("id")
    .in("id", submittedStudentIds)
    .eq("student_status", "active");

  if (studentError) {
    console.error("Attendance save student validation error:", studentError);
    return failure("Unable to validate student status under your access policies.", 403);
  }

  if ((activeStudents || []).length !== uniqueStudentIds.size) {
    return failure("One or more selected students are not active or are not visible under your access policies.", 400);
  }

  const staffResult = await supabase
    .from("staff")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  const markedBy = staffResult.error ? null : staffResult.data?.id || null;

  if (staffResult.error) {
    console.error("Attendance staff attribution lookup error; marked_by will remain null:", staffResult.error);
  }

  const { data: existingSession, error: existingSessionError } = await supabase
    .from("attendance_sessions")
    .select("id")
    .eq("academic_session_id", academic_session_id)
    .eq("section_id", section_id)
    .eq("attendance_date", attendance_date)
    .maybeSingle();

  if (existingSessionError) {
    console.error("Attendance save existing session lookup error:", existingSessionError);
    return failure("Unable to check for existing attendance under your access policies.", 403);
  }

  let attendanceSessionId = existingSession?.id;

  if (!attendanceSessionId) {
    const { data: createdSession, error: createSessionError } = await supabase
      .from("attendance_sessions")
      .insert({
        academic_session_id,
        class_id,
        section_id,
        attendance_date,
        marking_method: "manual",
        ...(markedBy ? { marked_by: markedBy } : {}),
      })
      .select("id")
      .single();

    if (createSessionError) {
      if (createSessionError.code === "23505") {
        const { data: concurrentSession, error: concurrentLookupError } =
          await supabase
            .from("attendance_sessions")
            .select("id")
            .eq("academic_session_id", academic_session_id)
            .eq("section_id", section_id)
            .eq("attendance_date", attendance_date)
            .maybeSingle();

        if (concurrentLookupError || !concurrentSession) {
          if (concurrentLookupError) {
            console.error("Attendance concurrent session lookup error:", concurrentLookupError);
          }
          return failure("Attendance was started by another user. Refresh and try again.", 409);
        }

        attendanceSessionId = concurrentSession.id;
      } else {
        console.error("Attendance session creation error:", createSessionError);
        return failure(
          createSessionError.code === "42501"
            ? "Your database permissions do not allow creating attendance sessions."
            : "Unable to create the attendance session.",
          databaseFailure(createSessionError)
        );
      }
    } else {
      attendanceSessionId = createdSession.id;
    }
  }

  let savedCount = 0;
  const savedStudentIds: string[] = [];

  for (let index = 0; index < parsedRecords.length; index += UPSERT_BATCH_SIZE) {
    const batch = parsedRecords.slice(index, index + UPSERT_BATCH_SIZE);
    const { error } = await supabase
      .from("attendance_records")
      .upsert(
        batch.map((record) => ({
          attendance_session_id: attendanceSessionId,
          student_id: record.student_id,
          attendance_status: record.attendance_status,
          remarks: record.remarks,
          ...(markedBy ? { marked_by: markedBy } : {}),
        })),
        { onConflict: "attendance_session_id,student_id" }
      );

    if (error) {
      console.error("Attendance record save error:", error);
      return NextResponse.json(
        {
          error:
            savedCount > 0
              ? `Some records could not be saved. ${savedCount} record(s) were saved; refresh to review them before retrying.`
              : error.code === "42501"
                ? "Your database permissions do not allow saving attendance records."
                : "Unable to save attendance records.",
          saved_count: savedCount,
          saved_student_ids: savedStudentIds,
          attendance_session_id: attendanceSessionId,
        },
        { status: savedCount > 0 ? 207 : databaseFailure(error) }
      );
    }

    savedCount += batch.length;
    savedStudentIds.push(...batch.map((record) => record.student_id));
  }

  return NextResponse.json({
    success: true,
    saved_count: savedCount,
    attendance_session_id: attendanceSessionId,
    marked_by: markedBy,
  });
}
