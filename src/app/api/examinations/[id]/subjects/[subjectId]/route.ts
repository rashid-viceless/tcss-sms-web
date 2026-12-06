import {
  databaseFailure,
  failure,
  getAcademicManager,
  isDate,
  isTime,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

type RouteContext = { params: Promise<{ id: string; subjectId: string }> };

function validMarks(totalMarks: unknown, passingMarks: unknown) {
  return (
    typeof totalMarks === "number" &&
    Number.isFinite(totalMarks) &&
    totalMarks > 0 &&
    typeof passingMarks === "number" &&
    Number.isFinite(passingMarks) &&
    passingMarks >= 0 &&
    passingMarks <= totalMarks
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const { id, subjectId } = await context.params;
  if (!isUuid(id) || !isUuid(subjectId)) return failure("Choose valid examination and subject records.", 400);

  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Invalid examination subject data.", 400);
  const body = parsed.body;
  const payload: Record<string, string | number> = {};

  if (body.subject_id !== undefined) {
    if (!isUuid(body.subject_id)) return failure("Choose a valid subject.", 400);
    payload.subject_id = body.subject_id;
  }
  if (body.exam_date !== undefined) {
    if (!isDate(body.exam_date)) return failure("Enter a valid exam date.", 400);
    payload.exam_date = body.exam_date;
  }
  if (body.start_time !== undefined) {
    if (!isTime(body.start_time)) return failure("Enter a valid start time.", 400);
    payload.start_time = body.start_time;
  }
  if (body.end_time !== undefined) {
    if (!isTime(body.end_time)) return failure("Enter a valid end time.", 400);
    payload.end_time = body.end_time;
  }
  if (body.total_marks !== undefined) {
    if (typeof body.total_marks !== "number" || !Number.isFinite(body.total_marks)) {
      return failure("Enter a valid total marks value.", 400);
    }
    payload.total_marks = body.total_marks;
  }
  if (body.passing_marks !== undefined) {
    if (typeof body.passing_marks !== "number" || !Number.isFinite(body.passing_marks)) {
      return failure("Enter a valid passing marks value.", 400);
    }
    payload.passing_marks = body.passing_marks;
  }
  if (!Object.keys(payload).length) return failure("No subject changes were provided.", 400);

  const { data: current, error: currentError } = await actor.supabase
    .from("exam_subjects")
    .select("id, examination_id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks")
    .eq("id", subjectId)
    .eq("examination_id", id)
    .maybeSingle();
  if (currentError) return databaseFailure(currentError, "load examination subject");
  if (!current) return failure("The examination subject is unavailable.", 404);

  const totalMarks = payload.total_marks ?? current.total_marks;
  const passingMarks = payload.passing_marks ?? current.passing_marks;
  const startTime = payload.start_time ?? current.start_time;
  const endTime = payload.end_time ?? current.end_time;
  if (!validMarks(totalMarks, passingMarks)) {
    return failure("Passing marks must be between zero and total marks.", 400);
  }
  if (typeof startTime !== "string" || typeof endTime !== "string" || startTime >= endTime) {
    return failure("The subject end time must follow its start time.", 400);
  }

  const { data: examination, error: examError } = await actor.supabase
    .from("examinations")
    .select("start_date, end_date, academic_session_id, class_id")
    .eq("id", id)
    .maybeSingle();
  if (examError) return databaseFailure(examError, "load examination");
  if (!examination) return failure("The examination is unavailable.", 404);

  const examDate = payload.exam_date || current.exam_date;
  if (examDate < examination.start_date || examDate > examination.end_date) {
    return failure("The subject exam date must be within the examination date range.", 400);
  }
  const subjectIdValue = payload.subject_id || current.subject_id;
  const { count: resultCount, error: resultCountError } = await actor.supabase
    .from("exam_results")
    .select("id", { count: "exact", head: true })
    .eq("exam_subject_id", subjectId);
  if (resultCountError) return databaseFailure(resultCountError, "check existing subject results");
  if (subjectIdValue !== current.subject_id && (resultCount || 0) > 0) {
    return failure("The subject cannot change after student results have been entered.", 409);
  }
  if (subjectIdValue !== current.subject_id) {
    const { data: allocation, error: allocationError } = await actor.supabase
      .from("class_subjects")
      .select("id")
      .eq("academic_session_id", examination.academic_session_id)
      .eq("class_id", examination.class_id)
      .eq("subject_id", subjectIdValue)
      .maybeSingle();
    if (allocationError) return databaseFailure(allocationError, "validate class subject");
    if (!allocation) return failure("The subject is not allocated to the examination class.", 400);
  }
  const updatedTotalMarks = Number(payload.total_marks ?? current.total_marks);
  if (updatedTotalMarks < Number(current.total_marks)) {
    const { data: existingResults, error: marksError } = await actor.supabase
      .from("exam_results")
      .select("obtained_marks")
      .eq("exam_subject_id", subjectId);
    if (marksError) return databaseFailure(marksError, "validate existing student marks");
    if ((existingResults || []).some((result) => Number(result.obtained_marks) > updatedTotalMarks)) {
      return failure("Total marks cannot be reduced below a mark already awarded to a student.", 409);
    }
  }

  const { data, error } = await actor.supabase
    .from("exam_subjects")
    .update(payload)
    .eq("id", subjectId)
    .eq("examination_id", id)
    .select("id, examination_id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks, created_at")
    .single();
  if (error) return databaseFailure(error, "update examination subject");
  return Response.json({ exam_subject: data }, { headers: noStoreHeaders() });
}

export async function DELETE(request: Request, context: RouteContext) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const { id, subjectId } = await context.params;
  if (!isUuid(id) || !isUuid(subjectId)) return failure("Choose valid examination and subject records.", 400);

  const { count, error: resultError } = await actor.supabase
    .from("exam_results")
    .select("id", { count: "exact", head: true })
    .eq("exam_subject_id", subjectId);
  if (resultError) return databaseFailure(resultError, "check examination subject results");
  if ((count || 0) > 0) {
    return failure("This subject already has results and cannot be removed from the examination.", 409);
  }

  const { error } = await actor.supabase
    .from("exam_subjects")
    .delete()
    .eq("id", subjectId)
    .eq("examination_id", id);
  if (error) return databaseFailure(error, "remove examination subject");
  return Response.json({ success: true }, { headers: noStoreHeaders() });
}
