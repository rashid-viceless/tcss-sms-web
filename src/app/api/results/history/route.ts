import {
  databaseFailure,
  failure,
  getAcademicManager,
  isUuid,
  noStoreHeaders,
} from "@/lib/academic-workspace-server";

export async function GET(request: Request) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;
  const resultId = new URL(request.url).searchParams.get("exam_result_id") || "";
  if (!isUuid(resultId)) return failure("Choose a valid student result.", 400);

  const { data: result, error: resultError } = await actor.supabase
    .from("exam_results")
    .select("id")
    .eq("id", resultId)
    .maybeSingle();
  if (resultError) return databaseFailure(resultError, "load result history");
  if (!result) return failure("The student result is unavailable.", 404);

  const { data: history, error } = await actor.supabase
    .from("exam_result_history")
    .select("id, operation, previous_obtained_marks, new_obtained_marks, previous_is_absent, new_is_absent, previous_remarks, new_remarks, changed_by, changed_at")
    .eq("exam_result_id", resultId)
    .order("changed_at", { ascending: false });
  if (error) return databaseFailure(error, "load result history");
  return Response.json({ history: history || [] }, { headers: noStoreHeaders() });
}
