import {
  type AcademicSupabase,
  databaseFailure,
  failure,
  getAcademicManager,
  isUuid,
  noStoreHeaders,
} from "@/lib/academic-workspace-server";

type Enrollment = {
  student_id: string;
  section_id: string | null;
  roll_number: string | null;
};
type GradeBand = {
  grade_label: string;
  min_percentage: number;
  max_percentage: number;
  is_passing: boolean;
};

function isMissingSchema(error: { code?: string }) {
  return error.code === "42P01" || error.code === "42703" ||
    error.code === "PGRST204" || error.code === "PGRST205";
}

async function loadGradingPolicy(supabase: AcademicSupabase, sessionId: string) {
  const { data: policy, error: policyError } = await supabase
    .from("result_grading_policies")
    .select("id, policy_name")
    .eq("academic_session_id", sessionId)
    .maybeSingle();
  if (policyError) {
    if (isMissingSchema(policyError)) {
      return { policy: null, bands: [] as GradeBand[], schemaReady: false, error: null };
    }
    return { policy: null, bands: [] as GradeBand[], schemaReady: true, error: policyError };
  }
  if (!policy) return { policy: null, bands: [] as GradeBand[], schemaReady: true, error: null };

  const { data: bands, error } = await supabase
    .from("result_grade_bands")
    .select("grade_label, min_percentage, max_percentage, is_passing")
    .eq("grading_policy_id", policy.id)
    .order("sort_order", { ascending: true });
  if (error) {
    if (isMissingSchema(error)) {
      return { policy: null, bands: [] as GradeBand[], schemaReady: false, error: null };
    }
    return { policy: null, bands: [] as GradeBand[], schemaReady: true, error };
  }
  return { policy, bands: (bands || []) as GradeBand[], schemaReady: true, error: null };
}

async function loadEnrollments(
  supabase: AcademicSupabase,
  sessionId: string,
  classId: string
) {
  const enrollments: Enrollment[] = [];
  const pageSize = 500;
  for (let offset = 0; offset <= 10000; offset += pageSize) {
    const { data, error } = await supabase
      .from("student_enrollments")
      .select("student_id, section_id, roll_number")
      .eq("academic_session_id", sessionId)
      .eq("class_id", classId)
      .in("enrollment_status", ["enrolled", "promoted"])
      .order("roll_number", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    if (offset === 10000 && (data || []).length) {
      return {
        data: null,
        error: { code: "RESULT_ROSTER_LIMIT", message: "More than 10,000 enrollments were returned." },
      };
    }
    enrollments.push(...(data || []));
    if ((data || []).length < pageSize) return { data: enrollments, error: null };
  }
  return {
    data: null,
    error: { code: "RESULT_ROSTER_LIMIT", message: "More than 10,000 enrollments were returned." },
  };
}

async function loadResultRows(
  supabase: AcademicSupabase,
  examSubjectIds: string[],
  studentIds: string[]
) {
  const rows: {
    id: string;
    exam_subject_id: string;
    student_id: string;
    obtained_marks: number;
    is_absent: boolean;
    remarks: string | null;
    entered_by: string | null;
    created_at: string;
  }[] = [];
  const pageSize = 500;
  for (const subjectId of examSubjectIds) {
    for (let offset = 0; offset <= 10000; offset += pageSize) {
      const { data, error } = await supabase
        .from("exam_results")
        .select("id, exam_subject_id, student_id, obtained_marks, is_absent, remarks, entered_by, created_at")
        .eq("exam_subject_id", subjectId)
        .in("student_id", studentIds)
        .order("created_at", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) return { data: null, error };
      if (offset === 10000 && (data || []).length) {
        return {
          data: null,
          error: { code: "RESULT_ROSTER_LIMIT", message: "More than 10,000 result rows were returned." },
        };
      }
      rows.push(...(data || []));
      if ((data || []).length < pageSize) break;
    }
  }
  return { data: rows, error: null };
}

export async function GET(request: Request) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;
  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id") || "";
  const examinationId = params.get("examination_id") || "";
  const sectionId = params.get("section_id") || "";
  if (!isUuid(sessionId) || !isUuid(examinationId) || (sectionId && !isUuid(sectionId))) {
    return failure("Choose a valid academic session, examination, and section.", 400);
  }

  const { data: examination, error: examError } = await actor.supabase
    .from("examinations")
    .select("id, exam_name, exam_type_id, academic_session_id, class_id, start_date, end_date, result_date, exam_status")
    .eq("id", examinationId)
    .eq("academic_session_id", sessionId)
    .maybeSingle();
  if (examError) return databaseFailure(examError, "load results examination");
  if (!examination) return failure("The examination is unavailable for the selected session.", 404);

  if (sectionId) {
    const { data: section, error } = await actor.supabase
      .from("sections")
      .select("id")
      .eq("id", sectionId)
      .eq("class_id", examination.class_id)
      .maybeSingle();
    if (error) return databaseFailure(error, "validate result section");
    if (!section) return failure("The selected section does not belong to this examination class.", 400);
  }

  const [{ data: examSubjects, error: subjectsError }, enrollmentResult] = await Promise.all([
    actor.supabase
      .from("exam_subjects")
      .select("id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks")
      .eq("examination_id", examination.id)
      .order("exam_date", { ascending: true })
      .order("start_time", { ascending: true }),
    loadEnrollments(actor.supabase, sessionId, examination.class_id),
  ]);
  if (subjectsError || enrollmentResult.error) {
    console.error("Results subject or enrollment lookup error:", {
      subjects: subjectsError,
      enrollments: enrollmentResult.error,
    });
    if (enrollmentResult.error?.code === "RESULT_ROSTER_LIMIT") {
      return failure("The class roster exceeds the 10,000 student processing limit.", 413);
    }
    return failure("Unable to load examination subjects or enrolled students.", 500);
  }
  const enrollments = (enrollmentResult.data || []).filter(
    (enrollment) => !sectionId || enrollment.section_id === sectionId
  );
  const studentIds = [...new Set(enrollments.map((item) => item.student_id))];
  const subjectIds = [...new Set((examSubjects || []).map((item) => item.subject_id))];
  const examSubjectIds = (examSubjects || []).map((item) => item.id);

  const [{ data: students, error: studentsError }, { data: subjects, error: subjectNamesError }, resultsResult, { data: sections, error: sectionsError }] =
    await Promise.all([
    studentIds.length
      ? actor.supabase
          .from("students")
          .select("id, first_name, last_name, admission_number, photo_url")
          .in("id", studentIds)
      : Promise.resolve({ data: [], error: null }),
    subjectIds.length
      ? actor.supabase.from("subjects").select("id, subject_name, subject_code").in("id", subjectIds)
      : Promise.resolve({ data: [], error: null }),
    examSubjectIds.length && studentIds.length
      ? loadResultRows(actor.supabase, examSubjectIds, studentIds)
      : Promise.resolve({ data: [], error: null }),
    actor.supabase
      .from("sections")
      .select("id, section_name")
      .eq("class_id", examination.class_id),
  ]);
  if (studentsError || subjectNamesError || resultsResult.error || sectionsError) {
    console.error("Results detail lookup error:", {
      students: studentsError,
      subjects: subjectNamesError,
      results: resultsResult.error,
      sections: sectionsError,
    });
    if (resultsResult.error?.code === "RESULT_ROSTER_LIMIT") {
      return failure("The examination has more than 10,000 result records to load.", 413);
    }
    return failure("Unable to load results and student details.", 500);
  }
  const resultRows = resultsResult.data || [];
  const grading = await loadGradingPolicy(actor.supabase, sessionId);
  if (grading.error) return databaseFailure(grading.error, "load grading policy");

  const studentById = new Map((students || []).map((item) => [item.id, item]));
  const subjectById = new Map((subjects || []).map((item) => [item.id, item]));
  const sectionById = new Map((sections || []).map((item) => [item.id, item.section_name]));
  const enrollmentsByStudent = new Map<string, Enrollment[]>();
  for (const enrollment of enrollments) {
    const list = enrollmentsByStudent.get(enrollment.student_id) || [];
    list.push(enrollment);
    enrollmentsByStudent.set(enrollment.student_id, list);
  }
  const duplicateResultKeys = new Set<string>();
  const resultKeyCounts = new Map<string, number>();
  for (const row of resultRows || []) {
    const key = `${row.exam_subject_id}:${row.student_id}`;
    resultKeyCounts.set(key, (resultKeyCounts.get(key) || 0) + 1);
  }
  for (const [key, count] of resultKeyCounts) if (count > 1) duplicateResultKeys.add(key);

  const results = (resultRows || []).map((row) => {
    const examSubject = (examSubjects || []).find((item) => item.id === row.exam_subject_id);
    return {
      ...row,
      subject: examSubject ? subjectById.get(examSubject.subject_id) || null : null,
      total_marks: examSubject?.total_marks ?? null,
      passing_marks: examSubject?.passing_marks ?? null,
      duplicate: duplicateResultKeys.has(`${row.exam_subject_id}:${row.student_id}`),
    };
  });

  const roster = studentIds.map((studentId) => {
    const student = studentById.get(studentId);
    const enrollmentList = enrollmentsByStudent.get(studentId) || [];
    const enrollment = enrollmentList[0];
    const fullName = [student?.first_name, student?.last_name].filter(Boolean).join(" ");
    const studentResults = results.filter((result) => result.student_id === studentId);
    const completedSubjects = new Set(studentResults.map((result) => result.exam_subject_id)).size;
    const obtained = studentResults.reduce(
      (sum, result) => sum + (result.is_absent ? 0 : Number(result.obtained_marks) || 0),
      0
    );
    const maximum = studentResults.reduce(
      (sum, result) => sum + (Number(result.total_marks) || 0),
      0
    );
    const complete =
      (examSubjects || []).length > 0 &&
      completedSubjects === examSubjects?.length &&
      enrollmentList.length === 1 &&
      studentResults.every((result) => !result.duplicate);
    const subjectsPassed = complete && studentResults.every(
      (result) =>
        !result.duplicate &&
        !result.is_absent &&
        Number(result.obtained_marks) >= Number(result.passing_marks)
    );
    const percentage = maximum > 0 ? (obtained / maximum) * 100 : null;
    const gradeBand = complete && percentage !== null
      ? grading.bands.find(
          (band) =>
            percentage >= Number(band.min_percentage) &&
            percentage <= Number(band.max_percentage)
        )
      : undefined;
    const passed = subjectsPassed && (gradeBand ? gradeBand.is_passing : true);
    return {
      student_id: studentId,
      student_name: fullName || "Name unavailable",
      admission_number: student?.admission_number || "",
      photo_url: student?.photo_url || null,
      roll_number: enrollment?.roll_number || "",
      section_name: sectionById.get(enrollment?.section_id || "") || "",
      duplicate_enrollment: enrollmentList.length !== 1,
      completed_subjects: completedSubjects,
      total_subjects: examSubjects?.length || 0,
      obtained_marks: obtained,
      total_marks: maximum,
      percentage,
      overall_status: complete ? (passed ? "Pass" : "Fail") : "Pending",
      grade: gradeBand?.grade_label || null,
    };
  }).sort((a, b) => {
    const rollCompare = a.roll_number.localeCompare(b.roll_number, undefined, { numeric: true });
    return rollCompare || a.student_name.localeCompare(b.student_name);
  });

  return Response.json(
    {
      examination,
      grading_policy: grading.policy,
      grading_policy_schema_ready: grading.schemaReady,
      exam_subjects: (examSubjects || []).map((item) => ({
        ...item,
        subject: subjectById.get(item.subject_id) || null,
      })),
      students: roster,
      results,
      summary: {
        students: roster.length,
        results_entered: results.length,
        complete_results: roster.filter((item) => item.overall_status !== "Pending").length,
        average_percentage:
          roster.filter((item) => item.percentage !== null).length > 0
            ? roster.reduce((sum, item) => sum + (item.percentage || 0), 0) /
              roster.filter((item) => item.percentage !== null).length
            : null,
      },
    },
    { headers: noStoreHeaders() }
  );
}
