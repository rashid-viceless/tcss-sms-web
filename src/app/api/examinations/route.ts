
import { NextResponse } from "next/server";
import {
  type AcademicSupabase,
  databaseFailure,
  failure,
  getAcademicManager,
  isDate,
  isNonEmptyText,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

const VALID_EXAM_STATUSES = [
  "planned",
  "ongoing",
  "completed",
  "cancelled",
] as const;

type ExamStatus = (typeof VALID_EXAM_STATUSES)[number];

function validExamPayload(
  body: Record<string, unknown>
): body is Record<string, unknown> & {
  exam_name: string;
  exam_type_id: string;
  academic_session_id: string;
  class_id: string;
  start_date: string;
  end_date: string;
  result_date: string;
  exam_status: ExamStatus;
} {
  return (
    isNonEmptyText(body.exam_name, 160) &&
    isUuid(body.exam_type_id) &&
    isUuid(body.academic_session_id) &&
    isUuid(body.class_id) &&
    isDate(body.start_date) &&
    isDate(body.end_date) &&
    isDate(body.result_date) &&
    typeof body.exam_status === "string" &&
    VALID_EXAM_STATUSES.includes(
      body.exam_status.trim() as ExamStatus
    ) &&
    body.start_date <= body.end_date
  );
}

async function validateReferences(
  supabase: AcademicSupabase,
  body: Record<string, unknown>
) {
  const [
    { data: session, error: sessionError },
    { data: classRecord, error: classError },
    { data: type, error: typeError },
  ] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id")
      .eq("id", body.academic_session_id as string)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, academic_session_id")
      .eq("id", body.class_id as string)
      .maybeSingle(),
    supabase
      .from("exam_types")
      .select("id")
      .eq("id", body.exam_type_id as string)
      .maybeSingle(),
  ]);

  if (sessionError || classError || typeError) {
    console.error("Examination reference lookup error:", {
      session: sessionError,
      class: classError,
      examType: typeError,
    });

    return {
      response: failure(
        "Unable to validate the selected examination records.",
        500
      ),
    };
  }

  if (!session) {
    return {
      response: failure(
        "The selected academic session is unavailable.",
        400
      ),
    };
  }

  if (!classRecord || classRecord.academic_session_id !== session.id) {
    return {
      response: failure(
        "The selected class does not belong to the selected session.",
        400
      ),
    };
  }

  if (!type) {
    return {
      response: failure(
        "The selected examination type is unavailable.",
        400
      ),
    };
  }

  return { response: null };
}

export async function GET(request: Request) {
  const actor = await getAcademicManager();

  if (actor.response) return actor.response;

  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id");
  const classId = params.get("class_id");
  const query = (params.get("q") || "").trim();

  if (
    (sessionId && !isUuid(sessionId)) ||
    (classId && !isUuid(classId))
  ) {
    return failure("Choose a valid academic session and class.", 400);
  }

  let examsQuery = actor.supabase
    .from("examinations")
    .select(
      "id, exam_name, exam_type_id, academic_session_id, class_id, start_date, end_date, result_date, exam_status, created_at"
    )
    .order("start_date", { ascending: false });

  if (sessionId) {
    examsQuery = examsQuery.eq("academic_session_id", sessionId);
  }

  if (classId) {
    examsQuery = examsQuery.eq("class_id", classId);
  }

  if (query) {
    examsQuery = examsQuery.ilike(
      "exam_name",
      `%${query.replace(/[%_,]/g, "")}%`
    );
  }

  const { data: examinations, error } = await examsQuery;

  if (error) {
    return databaseFailure(error, "load examinations");
  }

  const examIds = (examinations || []).map((exam) => exam.id);
  const classIds = [
    ...new Set((examinations || []).map((exam) => exam.class_id)),
  ];
  const examTypeIds = [
    ...new Set((examinations || []).map((exam) => exam.exam_type_id)),
  ];

  const [
    { data: subjects, error: subjectError },
    { data: classes, error: classError },
    { data: types, error: typeError },
  ] = await Promise.all([
    examIds.length
      ? actor.supabase
          .from("exam_subjects")
          .select("id, examination_id")
          .in("examination_id", examIds)
      : Promise.resolve({ data: [], error: null }),
    classIds.length
      ? actor.supabase
          .from("classes")
          .select("id, class_name")
          .in("id", classIds)
      : Promise.resolve({ data: [], error: null }),
    examTypeIds.length
      ? actor.supabase
          .from("exam_types")
          .select("id, exam_type_name")
          .in("id", examTypeIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (subjectError || classError || typeError) {
    console.error("Examination related-data lookup error:", {
      subjects: subjectError,
      classes: classError,
      types: typeError,
    });

    return failure("Unable to load examination details.", 500);
  }

  const subjectCounts = new Map<string, number>();

  for (const subject of subjects || []) {
    subjectCounts.set(
      subject.examination_id,
      (subjectCounts.get(subject.examination_id) || 0) + 1
    );
  }

  const classNames = new Map(
    (classes || []).map((item) => [item.id, item.class_name])
  );

  const typeNames = new Map(
    (types || []).map((item) => [item.id, item.exam_type_name])
  );

  const rows = (examinations || []).map((exam) => ({
    ...exam,
    class_name: classNames.get(exam.class_id) || "Class unavailable",
    exam_type_name:
      typeNames.get(exam.exam_type_id) || "Type unavailable",
    subject_count: subjectCounts.get(exam.id) || 0,
  }));

  return NextResponse.json(
    {
      examinations: rows,
      statistics: {
        examinations: rows.length,
        scheduled_subjects: (subjects || []).length,
        upcoming: rows.filter(
          (exam) =>
            exam.start_date >= new Date().toISOString().slice(0, 10)
        ).length,
      },
    },
    { headers: noStoreHeaders() }
  );
}

export async function POST(request: Request) {
  const actor = await getAcademicManager(request);

  if (actor.response) return actor.response;

  const parsed = await readJsonObject(request);

  if (parsed.response) return parsed.response;

  if (!parsed.body) {
    return failure("Invalid examination data.", 400);
  }

  if (!validExamPayload(parsed.body)) {
    return failure(
      "Enter a valid exam name, type, session, class, date range, result date, and a valid exam status.",
      400
    );
  }

  const references = await validateReferences(
    actor.supabase,
    parsed.body
  );

  if (references.response) {
    return references.response;
  }

  const payload = {
    exam_name: parsed.body.exam_name.trim(),
    exam_type_id: parsed.body.exam_type_id,
    academic_session_id: parsed.body.academic_session_id,
    class_id: parsed.body.class_id,
    start_date: parsed.body.start_date,
    end_date: parsed.body.end_date,
    result_date: parsed.body.result_date,
    exam_status: parsed.body.exam_status.trim(),
  };

  const { data, error } = await actor.supabase
    .from("examinations")
    .insert(payload)
    .select(
      "id, exam_name, exam_type_id, academic_session_id, class_id, start_date, end_date, result_date, exam_status, created_at"
    )
    .single();

  if (error) {
    return databaseFailure(error, "create examination");
  }

  return NextResponse.json(
    { examination: data },
    { status: 201, headers: noStoreHeaders() }
  );
}
