import { NextResponse } from "next/server";
import {
  authorizeIdDocumentViewer,
  isObject,
  isSameOrigin,
  isUuid,
} from "@/lib/id-documents-server";
import { isDocumentCategory, normalizeDesign } from "@/lib/id-documents-validation";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function readJson(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > 1_000_000) return null;

  try {
    const value: unknown = await request.json();
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const authorization = await authorizeIdDocumentViewer();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const url = new URL(request.url);
  const category = url.searchParams.get("category");
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("page_size") || "20", 10) || 20));

  if (category && !isDocumentCategory(category)) {
    return failure("Choose a valid document category.", 400);
  }

  let query = authorization.supabase
    .from("id_document_jobs")
    .select("id, category, design_id, status, selected_count, generated_count, failed_count, record_ids, design_snapshot, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (category) query = query.eq("category", category);

  const { data, error, count } = await query;

  if (error) {
    console.error("ID document job history fetch error:", error);
    return failure("Unable to load print history. Apply the ID document migration first.", 503);
  }

  const { data: totals, error: totalsError } = await authorization.supabase.rpc(
    "get_id_document_job_totals"
  );

  if (totalsError) {
    console.error("ID document job totals error:", totalsError);
    return failure("Unable to load generation totals.", 500);
  }

  return NextResponse.json(
    { jobs: data || [], total: count || 0, totals: totals?.[0] || { job_count: 0, generated_count: 0, failed_count: 0 }, page, page_size: pageSize },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);

  const authorization = await authorizeIdDocumentViewer();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const body = await readJson(request);

  if (!body) return failure("Invalid or oversized generation request.", 400);

  const category = body.category;
  if (!isDocumentCategory(category)) {
    return failure("Choose a valid document category.", 400);
  }

  const design = normalizeDesign(category, body.design_snapshot);
  if (!design) return failure("The design snapshot is invalid.", 400);

  const designId = isUuid(body.design_id) ? body.design_id : undefined;

  if (!designId) return failure("Select a valid shared design.", 400);

  const { data: savedDesign, error: designError } =
    await authorization.supabase
      .from("id_document_designs")
      .select("id, category")
      .eq("id", designId)
      .maybeSingle();

  if (designError) {
    console.error("ID document generation design lookup error:", designError);
    return failure("Unable to verify the selected design.", 500);
  }

  if (!savedDesign || savedDesign.category !== category) {
    return failure("The selected design is unavailable for this category.", 400);
  }

  if (
    !Array.isArray(body.record_ids) ||
    body.record_ids.length < 1 ||
    body.record_ids.length > 500 ||
    !body.record_ids.every(isUuid) ||
    new Set(body.record_ids).size !== body.record_ids.length
  ) {
    return failure("Select between 1 and 500 unique records.", 400);
  }

  if (category === "student" || category === "certificate") {
    const academicSessionId = design.academicSessionId;
    if (!academicSessionId) {
      return failure("Select an academic session before generating student documents.", 400);
    }

    const { data: canViewStudents, error: studentPermissionError } =
      await authorization.supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "view",
      });

    if (studentPermissionError) {
      console.error("ID document student permission verification error:", studentPermissionError);
      return failure("Unable to verify student-data permissions.", 500);
    }
    if (canViewStudents !== true) {
      return failure("You do not have permission to view student records.", 403);
    }

    const [{ data: session, error: sessionError }, { data: students, error: studentsError }, { data: enrollments, error: enrollmentError }] =
      await Promise.all([
        authorization.supabase
          .from("academic_sessions")
          .select("id")
          .eq("id", academicSessionId)
          .maybeSingle(),
        authorization.supabase
          .from("students")
          .select("id")
          .in("id", body.record_ids as string[]),
        authorization.supabase
          .from("student_enrollments")
          .select("student_id, academic_session_id")
          .in("student_id", body.record_ids as string[])
          .eq("academic_session_id", academicSessionId),
      ]);

    if (sessionError || studentsError || enrollmentError) {
      console.error("ID document student relationship verification error:", {
        session: sessionError,
        students: studentsError,
        enrollments: enrollmentError,
      });
      return failure("Unable to verify student and academic-session records.", 500);
    }

    const enrollmentsByStudent = new Map<string, number>();
    for (const enrollment of enrollments || []) {
      enrollmentsByStudent.set(
        enrollment.student_id,
        (enrollmentsByStudent.get(enrollment.student_id) || 0) + 1
      );
    }
    if (
      !session ||
      students?.length !== body.record_ids.length ||
      body.record_ids.some((id) => enrollmentsByStudent.get(id) !== 1)
    ) {
      return failure("Every selected student must have exactly one enrollment in the selected academic session.", 400);
    }
  } else if (category === "teacher") {
    const { data: isSuperAdmin, error: teacherPermissionError } =
      await authorization.supabase.rpc("is_super_admin");
    if (teacherPermissionError) {
      console.error("ID document teacher authorization error:", teacherPermissionError);
      return failure("Unable to verify teacher-data authorization.", 500);
    }
    if (isSuperAdmin !== true) {
      return failure("Super Admin permission is required to generate teacher documents.", 403);
    }
    const { data: staff, error: staffError } = await authorization.supabase
      .from("staff")
      .select("id")
      .in("id", body.record_ids as string[]);
    if (staffError) {
      console.error("ID document staff relationship verification error:", staffError);
      return failure("Unable to verify selected teacher records.", 500);
    }
    if (staff?.length !== body.record_ids.length) {
      return failure("One or more selected teachers are unavailable.", 400);
    }
  } else if (category === "parent") {
    const { data: families, error: familyError } = await authorization.supabase
      .from("families")
      .select("id")
      .in("id", body.record_ids as string[]);
    if (familyError) {
      console.error("ID document family relationship verification error:", familyError);
      return failure("Unable to verify selected family records.", 500);
    }
    if (families?.length !== body.record_ids.length) {
      return failure("One or more selected families are unavailable.", 400);
    }
  }

  if (category === "admit") {
    const context = design.admitContext;
    if (!context) {
      return failure("Select an academic session, class, and examination before generating admit cards.", 400);
    }

    const [{ data: examination, error: examinationError }, { data: session, error: sessionError }] =
      await Promise.all([
        authorization.supabase
          .from("examinations")
          .select("id, academic_session_id, class_id, start_date, end_date")
          .eq("id", context.examinationId)
          .maybeSingle(),
        authorization.supabase
          .from("academic_sessions")
          .select("id")
          .eq("id", context.academicSessionId)
          .maybeSingle(),
      ]);

    if (examinationError || sessionError) {
      console.error("Admit card generation relationship verification error:", {
        examination: examinationError,
        session: sessionError,
      });
      return failure("Unable to verify the examination and academic session.", 500);
    }

    if (
      !examination ||
      !session ||
      examination.academic_session_id !== context.academicSessionId ||
      examination.class_id !== context.classId
    ) {
      return failure("The examination does not belong to the selected class and academic session.", 400);
    }

    if (!examination.start_date || !examination.end_date) {
      return failure("Set the examination start and end dates before generating admit cards.", 400);
    }

    const { data: timetable, error: timetableError } = await authorization.supabase
      .from("exam_subjects")
      .select("exam_date, start_time, end_time")
      .eq("examination_id", examination.id);

    if (timetableError) {
      console.error("Admit card timetable verification error:", timetableError);
      return failure("Unable to verify the examination timetable.", 500);
    }

    if (!timetable?.length || timetable.some((item) => !item.exam_date || !item.start_time || !item.end_time)) {
      return failure("Complete each examination subject's date, start time, and end time before generating admit cards.", 400);
    }

    const { data: eligibleEnrollments, error: enrollmentError } =
      await authorization.supabase
        .from("student_enrollments")
        .select("student_id, academic_session_id, class_id, roll_number, enrollment_status")
        .in("student_id", body.record_ids as string[])
        .eq("academic_session_id", context.academicSessionId)
        .eq("class_id", context.classId)
        .in("enrollment_status", ["enrolled", "promoted"])
        .not("roll_number", "is", null);

    if (enrollmentError) {
      console.error("Admit card enrollment verification error:", enrollmentError);
      return failure("Unable to verify active student enrollments.", 500);
    }

    const eligibleIds = new Set((eligibleEnrollments || []).map((item) => item.student_id));
    if (
      eligibleIds.size !== body.record_ids.length ||
      (eligibleEnrollments || []).length !== body.record_ids.length
    ) {
      return failure("Every selected student must have exactly one active enrollment with a roll number in this examination class and session.", 400);
    }
  }

  const generatedCount = body.generated_count;
  const failedCount = body.failed_count;
  const selectedCount = body.record_ids.length;

  if (
    typeof generatedCount !== "number" ||
    !Number.isInteger(generatedCount) ||
    generatedCount < 0 ||
    typeof failedCount !== "number" ||
    !Number.isInteger(failedCount) ||
    failedCount < 0 ||
    generatedCount + failedCount !== selectedCount
  ) {
    return failure("Generation totals do not match the selected records.", 400);
  }

  const { data, error } = await authorization.supabase
    .from("id_document_jobs")
    .insert({
      owner_id: authorization.user.id,
      design_id: designId,
      category,
      status: failedCount ? "partial" : "generated",
      selected_count: selectedCount,
      generated_count: generatedCount,
      failed_count: failedCount,
      record_ids: body.record_ids,
      design_snapshot: design,
    })
    .select("id, category, design_id, status, selected_count, generated_count, failed_count, record_ids, design_snapshot, created_at")
    .single();

  if (error) {
    console.error("ID document generation history save error:", error);
    return failure("Unable to save generation history.", 500);
  }

  return NextResponse.json({ job: data }, { status: 201 });
}
