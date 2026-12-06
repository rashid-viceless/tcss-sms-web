
import { NextRequest, NextResponse } from "next/server";
import {
  getAttendanceAuthorization,
  isValidDate,
} from "@/lib/attendance-server";

const SCHOOL_TIME_ZONE = "Asia/Karachi";

const ALLOWED_ROLES = ["SUPER_ADMIN", "PRINCIPAL"];

type QrPunchResult = {
  success: boolean;
  duplicate: boolean;
  punch_type: "arrival" | "departure" | "duplicate";
  notification_sent?: boolean;
  notification_id?: string | null;
  notification_error?: string | null;
  message?: string;
  student_name?: string;
  attendance?: {
    id: string;
    attendance_status: string;
    check_in_time: string | null;
    check_out_time: string | null;
  };
};

function todayInPakistan(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function normalizeAdmissionNumber(value: unknown): string {
  if (typeof value !== "string") return "";

  return value.trim().toUpperCase().replace(/\s+/g, "");
}

function fullName(student: {
  first_name?: string | null;
  last_name?: string | null;
}): string {
  return [student.first_name, student.last_name]
    .filter(Boolean)
    .join(" ");
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

function hasAllowedRole(roles: unknown[]): boolean {
  return roles.some((role: unknown) => {
    if (typeof role === "string") {
      return ALLOWED_ROLES.includes(role);
    }

    if (
      typeof role === "object" &&
      role !== null &&
      "role_code" in role
    ) {
      const roleCode = role.role_code;

      return (
        typeof roleCode === "string" &&
        ALLOWED_ROLES.includes(roleCode)
      );
    }

    return false;
  });
}

export async function POST(request: NextRequest) {
  try {
    // 1. Validate request origin.
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");

    if (origin && host && new URL(origin).host !== host) {
      return errorResponse("Invalid request origin.", 403);
    }

    // 2. Authenticate user.
    const auth = await getAttendanceAuthorization();

    if (auth instanceof NextResponse) {
      return auth;
    }

    const roles: unknown[] = auth.roles ?? [];

    if (!hasAllowedRole(roles)) {
      return errorResponse(
        "You do not have permission to mark QR attendance.",
        403
      );
    }

    const supabase = auth.supabase;

    if (!supabase) {
      return errorResponse(
        "Database connection is unavailable.",
        500
      );
    }

    // 3. Validate QR payload.
    const body = await request.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("Invalid QR request.", 400);
    }

    const admissionNumber = normalizeAdmissionNumber(
      body.admission_number ?? body.qr_code
    );

    if (!/^STD-TCSS-[A-Z0-9-]+$/.test(admissionNumber)) {
      return errorResponse(
        "Invalid Student Admission Number.",
        400
      );
    }

    const attendanceDate = todayInPakistan();

    if (!isValidDate(attendanceDate)) {
      return errorResponse("Invalid attendance date.", 400);
    }

    // 4. Find student globally by admission number.
    const { data: student, error: studentError } =
      await supabase
        .from("students")
        .select("*")
        .eq("admission_number", admissionNumber)
        .maybeSingle();

    if (studentError) {
      console.error("QR student lookup:", studentError);
      return errorResponse("Unable to search student.", 500);
    }

    if (!student) {
      return errorResponse(
        "Student not found. Please check the QR code.",
        404
      );
    }

    if (student.student_status !== "active") {
      return errorResponse("This student is inactive.", 409);
    }

    // 5. Find the active academic session.
    const { data: sessions, error: sessionError } =
      await supabase
        .from("academic_sessions")
        .select("*")
        .eq("is_active", true)
        .limit(2);

    if (sessionError) {
      console.error("QR session lookup:", sessionError);
      return errorResponse(
        "Unable to find active academic session.",
        500
      );
    }

    if (!sessions || sessions.length === 0) {
      return errorResponse(
        "No active academic session found.",
        409
      );
    }

    if (sessions.length > 1) {
      return errorResponse(
        "Multiple active academic sessions found.",
        409
      );
    }

    const session = sessions[0];

    // 6. Find the student's current enrollment.
    const { data: enrollments, error: enrollmentError } =
      await supabase
        .from("student_enrollments")
        .select("*")
        .eq("student_id", student.id)
        .eq("academic_session_id", session.id)
        .in("enrollment_status", ["enrolled", "promoted"])
        .lte("enrollment_date", attendanceDate)
        .limit(2);

    if (enrollmentError) {
      console.error("QR enrollment lookup:", enrollmentError);
      return errorResponse(
        "Unable to verify student enrollment.",
        500
      );
    }

    if (!enrollments || enrollments.length === 0) {
      return errorResponse(
        "Student has no active enrollment in the current academic session.",
        409
      );
    }

    if (enrollments.length > 1) {
      return errorResponse(
        "Multiple active enrollments found for this student.",
        409
      );
    }

    const enrollment = enrollments[0];

    if (!enrollment.section_id) {
      return errorResponse(
        "Student does not have a valid section assigned.",
        409
      );
    }

    // 7. Verify class.
    const { data: schoolClass, error: classError } =
      await supabase
        .from("classes")
        .select("*")
        .eq("id", enrollment.class_id)
        .maybeSingle();

    if (classError || !schoolClass) {
      console.error("QR class lookup:", classError);
      return errorResponse(
        "Student class could not be verified.",
        409
      );
    }

    // 8. Verify section.
    const { data: section, error: sectionError } =
      await supabase
        .from("sections")
        .select("*")
        .eq("id", enrollment.section_id)
        .maybeSingle();

    if (sectionError || !section) {
      console.error("QR section lookup:", sectionError);
      return errorResponse(
        "Student section could not be verified.",
        409
      );
    }

    // 9. Find or create today's attendance session.
    const {
      data: existingAttendanceSession,
      error: attendanceSessionError,
    } = await supabase
      .from("attendance_sessions")
      .select("*")
      .eq("academic_session_id", session.id)
      .eq("section_id", enrollment.section_id)
      .eq("attendance_date", attendanceDate)
      .maybeSingle();

    if (attendanceSessionError) {
      console.error(
        "QR attendance session lookup:",
        attendanceSessionError
      );

      return errorResponse(
        "Unable to load attendance session.",
        500
      );
    }

    let attendanceSession = existingAttendanceSession;

    if (!attendanceSession) {
      const {
        data: createdSession,
        error: createError,
      } = await supabase
        .from("attendance_sessions")
        .insert({
          academic_session_id: session.id,
          class_id: enrollment.class_id,
          section_id: enrollment.section_id,
          attendance_date: attendanceDate,
          marking_method: "qr",
        })
        .select("*")
        .single();

      if (createError) {
        if (createError.code === "23505") {
          const retry = await supabase
            .from("attendance_sessions")
            .select("*")
            .eq("academic_session_id", session.id)
            .eq("section_id", enrollment.section_id)
            .eq("attendance_date", attendanceDate)
            .maybeSingle();

          if (retry.error) {
            console.error(
              "QR attendance session retry:",
              retry.error
            );

            return errorResponse(
              "Unable to load attendance session.",
              500
            );
          }

          attendanceSession = retry.data;
        } else {
          console.error(
            "QR attendance session creation:",
            createError
          );

          return errorResponse(
            "Unable to create attendance session.",
            500
          );
        }
      } else {
        attendanceSession = createdSession;
      }
    }

    if (!attendanceSession) {
      return errorResponse(
        "Attendance session could not be prepared.",
        500
      );
    }

    // 10. Process arrival/departure atomically in PostgreSQL.
    const { data: punchData, error: punchError } =
      await supabase.rpc("process_student_qr_punch", {
        p_attendance_session_id: attendanceSession.id,
        p_student_id: student.id,
      });

    if (punchError) {
      console.error("QR punch processing:", punchError);

      if (punchError.code === "42501") {
        return errorResponse(
          "You are not authorized to process QR attendance or send notifications.",
          403
        );
      }

      if (punchError.code === "22023") {
        return errorResponse(
          "Student enrollment or attendance session is invalid.",
          409
        );
      }

      return errorResponse(
        "Unable to process QR attendance.",
        500
      );
    }

    const punch = punchData as QrPunchResult | null;

    if (!punch || punch.success !== true) {
      return errorResponse(
        "QR attendance processing returned an invalid response.",
        500
      );
    }

    const studentDetails = {
      id: student.id,
      admission_number: admissionNumber,
      name: fullName(student),
      first_name: student.first_name ?? "",
      last_name: student.last_name ?? "",
      photo_url: student.photo_url ?? null,
      class_name: schoolClass.class_name ?? "",
      section_name: section.section_name ?? "",
      roll_number: enrollment.roll_number ?? null,
    };

    // 11. Duplicate scan response.
    if (punch.duplicate || punch.punch_type === "duplicate") {
      return NextResponse.json({
        success: true,
        duplicate: true,
        punch_type: "duplicate",
        notification_sent: false,
        message:
          punch.message ?? "Attendance punch already recorded.",
        student: studentDetails,
        attendance: punch.attendance ?? null,
      });
    }

    // 12. Log notification failure without losing attendance.
    if (
      punch.notification_sent !== true &&
      punch.notification_error
    ) {
      console.error(
        "QR parent notification failed:",
        punch.notification_error
      );
    }

    const isArrival = punch.punch_type === "arrival";

    const message = isArrival
      ? "Student arrival recorded successfully."
      : "Student departure recorded successfully.";

    // 13. Return successful result.
    return NextResponse.json({
      success: true,
      duplicate: false,
      punch_type: punch.punch_type,
      notification_sent: punch.notification_sent === true,
      notification_message:
        punch.notification_sent === true
          ? "Father has been notified."
          : "Attendance saved, but parent notification could not be sent.",
      message,
      student: studentDetails,
      attendance: punch.attendance ?? null,
    });
  } catch (error) {
    console.error("QR attendance error:", error);

    return errorResponse(
      "An unexpected error occurred while scanning attendance.",
      500
    );
  }
}
