import { NextResponse } from "next/server";
import {
  authorizeIdDocumentViewer,
  isUuid,
} from "@/lib/id-documents-server";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function typeName(value: Record<string, unknown> | undefined) {
  if (!value) return "";
  for (const key of ["exam_type_name", "type_name", "name", "exam_type"]) {
    if (typeof value[key] === "string" && value[key]) return value[key];
  }
  return "";
}

export async function GET(request: Request) {
  const authorization = await authorizeIdDocumentViewer();
  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const { data: canViewStudents, error: studentPermissionError } =
    await authorization.supabase.rpc("has_permission", {
      p_module_name: "students",
      p_permission_name: "view",
    });

  if (studentPermissionError) {
    console.error("Admit card student permission verification error:", studentPermissionError);
    return failure("Unable to verify student-data permissions.", 500);
  }
  if (canViewStudents !== true) {
    return failure("You do not have permission to view student records.", 403);
  }

  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id") || "";
  const classId = params.get("class_id") || "";
  const examinationId = params.get("examination_id") || "";
  const sectionId = params.get("section_id") || "";
  const rawIds = params.get("ids");
  const ids = rawIds ? rawIds.split(",") : null;

  if (
    (sessionId && !isUuid(sessionId)) ||
    (classId && !isUuid(classId)) ||
    (examinationId && !isUuid(examinationId)) ||
    (sectionId && !isUuid(sectionId)) ||
    (ids && (ids.length > 500 || !ids.every(isUuid) || new Set(ids).size !== ids.length))
  ) {
    return failure("Choose valid academic session, class, examination, and section filters.", 400);
  }

  const { data: sessions, error: sessionsError } = await authorization.supabase
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date, is_active")
    .order("start_date", { ascending: false });

  if (sessionsError) {
    console.error("Admit card academic session lookup error:", sessionsError);
    return failure("Unable to load academic sessions under the current RLS policies.", 500);
  }

  const selectedSession = sessionId
    ? (sessions || []).find((session) => session.id === sessionId)
    : null;

  if (sessionId && !selectedSession) {
    return failure("The selected academic session is unavailable.", 404);
  }

  if (!selectedSession) {
    return NextResponse.json(
      { sessions: sessions || [], active_session_id: sessions?.find((session) => session.is_active)?.id || null, classes: [], examinations: [] },
      { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
    );
  }

  const { data: classes, error: classesError } = await authorization.supabase
    .from("classes")
    .select("id, class_name, class_order")
    .eq("academic_session_id", selectedSession.id)
    .order("class_order", { ascending: true });

  if (classesError) {
    console.error("Admit card class lookup error:", classesError);
    return failure("Unable to load classes for the selected academic session.", 500);
  }

  const classIds = (classes || []).map((item) => item.id);
  let examsQuery = authorization.supabase
    .from("examinations")
    .select("id, exam_name, exam_type_id, academic_session_id, class_id, start_date, end_date, result_date, exam_status")
    .eq("academic_session_id", selectedSession.id)
    .order("start_date", { ascending: false });

  if (classId) {
    if (!classIds.includes(classId)) {
      return failure("The selected class does not belong to this academic session.", 400);
    }
    examsQuery = examsQuery.eq("class_id", classId);
  } else if (classIds.length) {
    examsQuery = examsQuery.in("class_id", classIds);
  } else {
    return NextResponse.json(
      { sessions: sessions || [], active_session_id: selectedSession.id, classes: [], examinations: [] },
      { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
    );
  }

  const { data: exams, error: examsError } = await examsQuery;
  if (examsError) {
    console.error("Admit card examination lookup error:", examsError);
    return failure("Unable to load examinations under the current RLS policies.", 500);
  }

  const examTypeIds = [...new Set((exams || []).map((exam) => exam.exam_type_id).filter(Boolean))];
  const { data: examTypes, error: examTypesError } = examTypeIds.length
    ? await authorization.supabase.from("exam_types").select("*").in("id", examTypeIds)
    : { data: [], error: null };

  if (examTypesError) {
    console.error("Admit card examination type lookup error:", examTypesError);
    return failure("Unable to load examination types.", 500);
  }

  const examinations = (exams || []).map((exam) => ({
    ...exam,
    exam_type_name: typeName(
      (examTypes || []).find((item) => item.id === exam.exam_type_id) as
        | Record<string, unknown>
        | undefined
    ),
  }));

  if (!examinationId) {
    return NextResponse.json(
      { sessions: sessions || [], active_session_id: selectedSession.id, classes: classes || [], examinations },
      { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
    );
  }

  const examination = examinations.find((item) => item.id === examinationId);
  if (!examination) {
    return failure("The selected examination is unavailable for this session and class.", 404);
  }

  const [{ data: examSubjects, error: examSubjectsError }, { data: enrollments, error: enrollmentsError, count: enrollmentCount }] =
    await Promise.all([
      authorization.supabase
        .from("exam_subjects")
        .select("id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks")
        .eq("examination_id", examination.id)
        .order("exam_date", { ascending: true })
        .order("start_time", { ascending: true }),
      authorization.supabase
        .from("student_enrollments")
        .select("student_id, academic_session_id, class_id, section_id, roll_number, enrollment_status", { count: "exact" })
        .eq("academic_session_id", selectedSession.id)
        .eq("class_id", examination.class_id)
        .in("enrollment_status", ["enrolled", "promoted"])
        .order("roll_number", { ascending: true })
        .range(0, 500),
    ]);

  if (examSubjectsError || enrollmentsError) {
    console.error("Admit card subjects or enrollment lookup error:", {
      examSubjects: examSubjectsError,
      enrollments: enrollmentsError,
    });
    return failure("Unable to load the examination timetable or active student enrollments.", 500);
  }

  if ((enrollmentCount || 0) > 500) {
    return failure(
      "This class has more than 500 active enrollments. The existing document-generation limit is 500 students per job.",
      413
    );
  }

  const eligibleEnrollments = (enrollments || []).filter(
    (enrollment) =>
      (!sectionId || enrollment.section_id === sectionId) &&
      (!ids || ids.includes(enrollment.student_id))
  );
  const studentIds = [...new Set(eligibleEnrollments.map((item) => item.student_id))];
  const sectionIds = [...new Set(eligibleEnrollments.map((item) => item.section_id).filter((id): id is string => Boolean(id)))];
  const subjectIds = [...new Set((examSubjects || []).map((item) => item.subject_id))];

  const [studentsResult, sectionsResult, subjectsResult] = await Promise.all([
    studentIds.length
      ? authorization.supabase
          .from("students")
          .select("id, admission_number, first_name, last_name, date_of_birth, gender, photo_url, family_id")
          .in("id", studentIds)
      : Promise.resolve({ data: [], error: null }),
    sectionIds.length
      ? authorization.supabase.from("sections").select("id, section_name").in("id", sectionIds)
      : Promise.resolve({ data: [], error: null }),
    subjectIds.length
      ? authorization.supabase.from("subjects").select("id, subject_name, subject_code").in("id", subjectIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (studentsResult.error || sectionsResult.error || subjectsResult.error) {
    console.error("Admit card student or related data lookup error:", {
      students: studentsResult.error,
      sections: sectionsResult.error,
      subjects: subjectsResult.error,
    });
    return failure("Unable to load student, section, or subject details under the current RLS policies.", 500);
  }

  const familyIds = [...new Set((studentsResult.data || []).map((student) => student.family_id).filter((id): id is string => Boolean(id)))];
  const { data: families, error: familiesError } = familyIds.length
    ? await authorization.supabase
        .from("families")
        .select("id, father_name, father_photo_url")
        .in("id", familyIds)
    : { data: [], error: null };

  if (familiesError) {
    console.error("Admit card father details lookup error:", familiesError);
    return failure("Unable to load father photo details under the current RLS policies.", 500);
  }

  const subjectById = new Map((subjectsResult.data || []).map((subject) => [subject.id, subject]));
  const schedule = (examSubjects || []).map((item) => {
    const subject = subjectById.get(item.subject_id);
    const name = subject?.subject_name || "Subject unavailable";
    const time = [item.start_time, item.end_time].filter(Boolean).join(" – ");
    return `${name} · ${item.exam_date || "Date not set"}${time ? ` · ${time}` : ""}`;
  });
  const timetableIssues: string[] = [];
  if (!examination.start_date || !examination.end_date) {
    timetableIssues.push("Examination start and end dates are missing.");
  }
  if (!examSubjects?.length) {
    timetableIssues.push("No subject timetable has been entered for this examination.");
  } else if (examSubjects.some((item) => !item.exam_date || !item.start_time || !item.end_time)) {
    timetableIssues.push("One or more subjects are missing an exam date, start time, or end time.");
  }

  const records = (studentsResult.data || []).map((student) => {
    const matchingEnrollments = eligibleEnrollments.filter(
      (item) => item.student_id === student.id
    );

    const enrollment = matchingEnrollments[0];
    const family = families?.find((item) => item.id === student.family_id);
    const studentClass = classes?.find((item) => item.id === enrollment?.class_id);
    const section = sectionsResult.data?.find((item) => item.id === enrollment?.section_id);
    const fullName = [student.first_name, student.last_name].filter(Boolean).join(" ");
    const issues: string[] = [...timetableIssues];

    if (matchingEnrollments.length !== 1) issues.push("Student does not have exactly one active enrollment for this examination.");
    if (!enrollment?.roll_number) issues.push("Roll number is missing; this student cannot be selected.");
    if (!fullName) issues.push("Student name is missing.");
    if (!student.admission_number) issues.push("Admission number is missing.");
    if (!student.date_of_birth) issues.push("Date of birth is missing.");
    if (!student.gender) issues.push("Gender is missing.");
    if (!enrollment?.section_id) issues.push("No section is assigned.");

    return {
      id: student.id,
      label: `${fullName || "Unnamed student"} · ${student.admission_number || "No admission number"}`,
      photoUrl: student.photo_url || null,
      fatherPhotoUrl: family?.father_photo_url || null,
      issues,
      fields: {
        student_name: fullName,
        admission_number: student.admission_number || "",
        student_photo: student.photo_url || "",
        date_of_birth: student.date_of_birth || "",
        gender: student.gender || "",
        class_name: studentClass?.class_name || "",
        section_name: section?.section_name || "",
        roll_number: enrollment?.roll_number || "",
        academic_session: selectedSession.session_name || "",
        examination_name: examination.exam_name || "",
        examination_type: examination.exam_type_name || "",
        examination_start_date: examination.start_date || "",
        examination_end_date: examination.end_date || "",
        examination_schedule: schedule.join("\n"),
        examination_timetable: schedule.join("\n"),
        father_name: family?.father_name || "",
        father_photo: family?.father_photo_url || "",
        admit_qr_payload: `tcss-admit:v1:${student.id}:${examination.id}`,
      },
    };
  });
  const recordById = new Map(records.map((record) => [record.id, record]));
  const orderedRecords = ids
    ? ids.map((id) => recordById.get(id)).filter((record) => record !== undefined)
    : records;
  const foundIds = new Set(orderedRecords.map((record) => record.id));

  return NextResponse.json(
    {
      sessions: sessions || [],
      active_session_id: selectedSession.id,
      classes: classes || [],
      examinations,
      examination,
      examination_issues: timetableIssues,
      sections: sectionsResult.data || [],
      subjects: (examSubjects || []).map((item) => ({
        ...item,
        subject: subjectById.get(item.subject_id) || null,
      })),
      records: orderedRecords,
      missing_ids: ids ? ids.filter((id) => !foundIds.has(id)) : [],
      total: orderedRecords.length,
      enrollment_count: enrollmentCount || 0,
      duplicate_enrollment_student_ids: studentIds.filter(
        (id) => eligibleEnrollments.filter((item) => item.student_id === id).length !== 1
      ),
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}
