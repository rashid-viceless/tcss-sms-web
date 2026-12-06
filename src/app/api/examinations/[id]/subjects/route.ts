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

type RouteContext = { params: Promise<{ id: string }> };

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

export async function GET(_request: Request, context: RouteContext) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;
  const { id } = await context.params;
  if (!isUuid(id)) return failure("Choose a valid examination.", 400);

  const [{ data: examination, error: examError }, { data: rows, error: subjectsError }] =
    await Promise.all([
      actor.supabase
        .from("examinations")
        .select("id, exam_name, start_date, end_date, academic_session_id, class_id")
        .eq("id", id)
        .maybeSingle(),
      actor.supabase
        .from("exam_subjects")
        .select("id, examination_id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks, created_at")
        .eq("examination_id", id)
        .order("exam_date", { ascending: true })
        .order("start_time", { ascending: true }),
    ]);
  if (examError || subjectsError) {
    console.error("Examination subject load error:", { exam: examError, subjects: subjectsError });
    return failure("Unable to load examination subjects.", 500);
  }
  if (!examination) return failure("The examination is unavailable.", 404);

  const subjectIds = [...new Set((rows || []).map((row) => row.subject_id))];
  const { data: subjects, error: namesError } = subjectIds.length
    ? await actor.supabase.from("subjects").select("id, subject_name, subject_code").in("id", subjectIds)
    : { data: [], error: null };
  if (namesError) return databaseFailure(namesError, "load subject names");
  const subjectById = new Map((subjects || []).map((subject) => [subject.id, subject]));
  return Response.json(
    {
      examination,
      subjects: (rows || []).map((row) => ({
        ...row,
        subject: subjectById.get(row.subject_id) || null,
      })),
    },
    { headers: noStoreHeaders() }
  );
}

export async function POST(request: Request, context: RouteContext) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const { id } = await context.params;
  if (!isUuid(id)) return failure("Choose a valid examination.", 400);
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Invalid examination subject data.", 400);
  const body = parsed.body;

  if (
    !isUuid(body.subject_id) ||
    !isDate(body.exam_date) ||
    !isTime(body.start_time) ||
    !isTime(body.end_time) ||
    body.start_time >= body.end_time ||
    !validMarks(body.total_marks, body.passing_marks)
  ) {
    return failure("Enter a valid subject, exam date, time range, total marks, and passing marks.", 400);
  }

  const { data: examination, error: examError } = await actor.supabase
    .from("examinations")
    .select("id, start_date, end_date, academic_session_id, class_id")
    .eq("id", id)
    .maybeSingle();
  if (examError) return databaseFailure(examError, "load examination");
  if (!examination) return failure("The examination is unavailable.", 404);
  if (body.exam_date < examination.start_date || body.exam_date > examination.end_date) {
    return failure("The subject exam date must be within the examination date range.", 400);
  }

  const { data: allocation, error: allocationError } = await actor.supabase
    .from("class_subjects")
    .select("id")
    .eq("academic_session_id", examination.academic_session_id)
    .eq("class_id", examination.class_id)
    .eq("subject_id", body.subject_id)
    .maybeSingle();
  if (allocationError) return databaseFailure(allocationError, "validate class subject");
  if (!allocation) return failure("The subject is not allocated to the examination class.", 400);

  const { data, error } = await actor.supabase
    .from("exam_subjects")
    .insert({
      examination_id: id,
      subject_id: body.subject_id,
      exam_date: body.exam_date,
      start_time: body.start_time,
      end_time: body.end_time,
      total_marks: body.total_marks,
      passing_marks: body.passing_marks,
    })
    .select("id, examination_id, subject_id, exam_date, start_time, end_time, total_marks, passing_marks, created_at")
    .single();
  if (error) return databaseFailure(error, "add examination subject");
  return Response.json({ exam_subject: data }, { status: 201, headers: noStoreHeaders() });
}
