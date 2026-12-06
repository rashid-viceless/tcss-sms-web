import {
  databaseFailure,
  failure,
  getAcademicManager,
  isObject,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

type Entry = {
  student_id: string;
  obtained_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
};

export async function POST(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Invalid result entry data.", 400);

  const { examination_id: examinationId, exam_subject_id: examSubjectId, section_id: sectionId } =
    parsed.body;
  const rawEntries = parsed.body.results;
  if (
    !isUuid(examinationId) ||
    !isUuid(examSubjectId) ||
    (sectionId !== null && sectionId !== undefined && !isUuid(sectionId)) ||
    !Array.isArray(rawEntries) ||
    rawEntries.length === 0 ||
    rawEntries.length > 1000
  ) {
    return failure("Choose a valid examination subject and provide up to 1,000 student results.", 400);
  }

  const entries: Entry[] = [];
  const seenStudents = new Set<string>();
  for (const value of rawEntries) {
    if (!isObject(value) || !isUuid(value.student_id) || seenStudents.has(value.student_id)) {
      return failure("Each result must reference a unique valid student.", 400);
    }
    seenStudents.add(value.student_id);
    const isAbsent = value.is_absent === true;
    if (value.is_absent !== true && value.is_absent !== false) {
      return failure("Set an attendance status for each student.", 400);
    }
    let obtainedMarks: number | null = 0;
    if (!isAbsent) {
      if (
        typeof value.obtained_marks !== "number" ||
        !Number.isFinite(value.obtained_marks) ||
        value.obtained_marks < 0
      ) {
        return failure("Enter a non-negative obtained marks value for every present student.", 400);
      }
      obtainedMarks = value.obtained_marks;
    }
    if (
      value.remarks !== null &&
      value.remarks !== undefined &&
      (typeof value.remarks !== "string" || value.remarks.length > 1000)
    ) {
      return failure("Result remarks must be 1,000 characters or fewer.", 400);
    }
    entries.push({
      student_id: value.student_id,
      obtained_marks: obtainedMarks,
      is_absent: isAbsent,
      remarks: typeof value.remarks === "string" ? value.remarks.trim() || null : null,
    });
  }

  const { data: examination, error: examError } = await actor.supabase
    .from("examinations")
    .select("id, academic_session_id, class_id")
    .eq("id", examinationId)
    .maybeSingle();
  if (examError) return databaseFailure(examError, "load results examination");
  if (!examination) return failure("The examination is unavailable.", 404);

  const { data: examSubject, error: subjectError } = await actor.supabase
    .from("exam_subjects")
    .select("id, examination_id, total_marks")
    .eq("id", examSubjectId)
    .eq("examination_id", examination.id)
    .maybeSingle();
  if (subjectError) return databaseFailure(subjectError, "load result subject");
  if (!examSubject) return failure("The subject is not part of this examination.", 400);
  if (entries.some((entry) => !entry.is_absent && Number(entry.obtained_marks) > Number(examSubject.total_marks))) {
    return failure("Obtained marks cannot exceed the subject total marks.", 400);
  }

  if (sectionId) {
    const { data: section, error } = await actor.supabase
      .from("sections")
      .select("id")
      .eq("id", sectionId)
      .eq("class_id", examination.class_id)
      .maybeSingle();
    if (error) return databaseFailure(error, "validate result section");
    if (!section) return failure("The selected section does not belong to the examination class.", 400);
  }

  const { data: enrollments, error: enrollmentsError } = await actor.supabase
    .from("student_enrollments")
    .select("student_id, section_id")
    .eq("academic_session_id", examination.academic_session_id)
    .eq("class_id", examination.class_id)
    .in("enrollment_status", ["enrolled", "promoted"])
    .in("student_id", entries.map((entry) => entry.student_id));
  if (enrollmentsError) return databaseFailure(enrollmentsError, "validate result enrollments");

  const enrollmentCounts = new Map<string, number>();
  for (const enrollment of enrollments || []) {
    enrollmentCounts.set(enrollment.student_id, (enrollmentCounts.get(enrollment.student_id) || 0) + 1);
  }
  for (const entry of entries) {
    const matching = (enrollments || []).filter((item) => item.student_id === entry.student_id);
    if (matching.length !== 1) {
      return failure("Every student must have exactly one active enrollment in the examination class.", 409);
    }
    if (sectionId && matching[0].section_id !== sectionId) {
      return failure("A submitted student is not enrolled in the selected section.", 400);
    }
  }
  if ([...enrollmentCounts.values()].some((count) => count > 1)) {
    return failure("Duplicate active student enrollments must be resolved before saving results.", 409);
  }

  const { data: existing, error: existingError } = await actor.supabase
    .from("exam_results")
    .select("id, student_id")
    .eq("exam_subject_id", examSubjectId)
    .in("student_id", entries.map((entry) => entry.student_id));
  if (existingError) return databaseFailure(existingError, "check existing results");
  const existingByStudent = new Map<string, { id: string }>();
  const duplicateIds = new Set<string>();
  for (const result of existing || []) {
    if (existingByStudent.has(result.student_id)) duplicateIds.add(result.student_id);
    else existingByStudent.set(result.student_id, { id: result.id });
  }
  if (duplicateIds.size) {
    return failure("Duplicate stored results were found. Resolve them before editing this subject.", 409);
  }

  let savedCount = 0;
  const issues: string[] = [];
  for (const entry of entries) {
    const record = {
      exam_subject_id: examSubjectId,
      student_id: entry.student_id,
      obtained_marks: entry.obtained_marks,
      is_absent: entry.is_absent,
      remarks: entry.remarks,
      entered_by: actor.userId,
    };
    const existingResult = existingByStudent.get(entry.student_id);
    const { error } = existingResult
      ? await actor.supabase.from("exam_results").update(record).eq("id", existingResult.id)
      : await actor.supabase.from("exam_results").insert(record);
    if (error) {
      console.error("Result save error:", { student_id: entry.student_id, error });
      issues.push(`${entry.student_id}: ${error.code === "23505" ? "a duplicate result exists" : "save failed"}`);
    } else {
      savedCount += 1;
    }
  }

  return Response.json(
    { saved_count: savedCount, total: entries.length, issues },
    { status: issues.length ? 207 : 200, headers: noStoreHeaders() }
  );
}
