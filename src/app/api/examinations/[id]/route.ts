import {
  databaseFailure,
  failure,
  getAcademicManager,
  isDate,
  isNonEmptyText,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const { id } = await context.params;
  if (!isUuid(id)) return failure("Choose a valid examination.", 400);

  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Invalid examination data.", 400);
  const body = parsed.body;

  const payload: Record<string, string> = {};
  if (body.exam_name !== undefined) {
    if (!isNonEmptyText(body.exam_name, 160)) {
      return failure("Enter a valid examination name.", 400);
    }
    payload.exam_name = body.exam_name.trim();
  }
  if (body.exam_type_id !== undefined) {
    if (!isUuid(body.exam_type_id)) return failure("Choose a valid examination type.", 400);
    const { data, error } = await actor.supabase
      .from("exam_types")
      .select("id")
      .eq("id", body.exam_type_id)
      .maybeSingle();
    if (error) return databaseFailure(error, "validate examination type");
    if (!data) return failure("The selected examination type is unavailable.", 400);
    payload.exam_type_id = body.exam_type_id;
  }
  if (body.academic_session_id !== undefined || body.class_id !== undefined) {
    if (!isUuid(body.academic_session_id) || !isUuid(body.class_id)) {
      return failure("Select a valid session and class together.", 400);
    }
    const { data: classRecord, error } = await actor.supabase
      .from("classes")
      .select("id, academic_session_id")
      .eq("id", body.class_id)
      .maybeSingle();
    if (error) return databaseFailure(error, "validate examination class");
    if (!classRecord || classRecord.academic_session_id !== body.academic_session_id) {
      return failure("The selected class does not belong to the selected session.", 400);
    }
    payload.academic_session_id = body.academic_session_id;
    payload.class_id = body.class_id;
  }
  for (const field of ["start_date", "end_date", "result_date"] as const) {
    if (body[field] !== undefined) {
      if (!isDate(body[field])) return failure(`Enter a valid ${field.replaceAll("_", " ")}.`, 400);
      payload[field] = body[field];
    }
  }
  if (body.exam_status !== undefined) {
    if (!isNonEmptyText(body.exam_status, 50)) return failure("Enter a valid examination status.", 400);
    payload.exam_status = body.exam_status.trim();
  }
  if (!Object.keys(payload).length) return failure("No examination changes were provided.", 400);

  const { data: current, error: currentError } = await actor.supabase
    .from("examinations")
    .select("id, academic_session_id, class_id, start_date, end_date")
    .eq("id", id)
    .maybeSingle();
  if (currentError) return databaseFailure(currentError, "load examination");
  if (!current) return failure("The examination is unavailable.", 404);
  const startDate = payload.start_date || current.start_date;
  const endDate = payload.end_date || current.end_date;
  if (startDate > endDate) return failure("The examination end date must not precede its start date.", 400);
  if (
    (payload.academic_session_id && payload.academic_session_id !== current.academic_session_id) ||
    (payload.class_id && payload.class_id !== current.class_id)
  ) {
    const { count, error } = await actor.supabase
      .from("exam_subjects")
      .select("id", { count: "exact", head: true })
      .eq("examination_id", id);
    if (error) return databaseFailure(error, "check examination subject assignments");
    if ((count || 0) > 0) {
      return failure("The examination class or session cannot change after subjects have been scheduled.", 409);
    }
  }
  const { data: scheduledSubjects, error: scheduledSubjectsError } = await actor.supabase
    .from("exam_subjects")
    .select("exam_date")
    .eq("examination_id", id);
  if (scheduledSubjectsError) return databaseFailure(scheduledSubjectsError, "validate examination dates");
  if ((scheduledSubjects || []).some((subject) => subject.exam_date < startDate || subject.exam_date > endDate)) {
    return failure("The date range cannot exclude an already scheduled subject exam.", 409);
  }

  const { data, error } = await actor.supabase
    .from("examinations")
    .update(payload)
    .eq("id", id)
    .select(
      "id, exam_name, exam_type_id, academic_session_id, class_id, start_date, end_date, result_date, exam_status, created_at"
    )
    .single();
  if (error) return databaseFailure(error, "update examination");
  return Response.json({ examination: data }, { headers: noStoreHeaders() });
}
