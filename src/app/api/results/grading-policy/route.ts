import {
  databaseFailure,
  failure,
  getAcademicManager,
  isNonEmptyText,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

function isMissingSchema(error: { code?: string }) {
  return error.code === "42P01" || error.code === "42703" ||
    error.code === "PGRST204" || error.code === "PGRST205";
}

export async function GET(request: Request) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;
  const sessionId = new URL(request.url).searchParams.get("academic_session_id") || "";
  if (!isUuid(sessionId)) return failure("Choose a valid academic session.", 400);

  const { data: policy, error: policyError } = await actor.supabase
    .from("result_grading_policies")
    .select("id, academic_session_id, policy_name, created_by, created_at")
    .eq("academic_session_id", sessionId)
    .maybeSingle();
  if (policyError) {
    if (isMissingSchema(policyError)) {
      return Response.json(
        { schema_ready: false, policy: null, bands: [] },
        { headers: noStoreHeaders() }
      );
    }
    return databaseFailure(policyError, "load the grading policy");
  }
  if (!policy) {
    return Response.json(
      { schema_ready: true, policy: null, bands: [] },
      { headers: noStoreHeaders() }
    );
  }

  const { data: bands, error: bandsError } = await actor.supabase
    .from("result_grade_bands")
    .select("id, grading_policy_id, grade_label, min_percentage, max_percentage, is_passing, sort_order")
    .eq("grading_policy_id", policy.id)
    .order("sort_order", { ascending: true });
  if (bandsError) {
    if (isMissingSchema(bandsError)) {
      return Response.json(
        { schema_ready: false, policy: null, bands: [] },
        { headers: noStoreHeaders() }
      );
    }
    return databaseFailure(bandsError, "load grading bands");
  }
  return Response.json(
    { schema_ready: true, policy, bands: bands || [] },
    { headers: noStoreHeaders() }
  );
}

export async function POST(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.academic_session_id) ||
      !isNonEmptyText(parsed.body.policy_name, 120)) {
    return failure("Choose a session and enter a grading policy name.", 400);
  }

  const { data: session, error: sessionError } = await actor.supabase
    .from("academic_sessions")
    .select("id")
    .eq("id", parsed.body.academic_session_id)
    .maybeSingle();
  if (sessionError) return databaseFailure(sessionError, "validate grading session");
  if (!session) return failure("The selected academic session is unavailable.", 404);

  const { data, error } = await actor.supabase
    .from("result_grading_policies")
    .insert({
      academic_session_id: parsed.body.academic_session_id,
      policy_name: parsed.body.policy_name.trim(),
      created_by: actor.userId,
    })
    .select("id, academic_session_id, policy_name, created_by, created_at")
    .single();
  if (error) return databaseFailure(error, "create grading policy");
  return Response.json({ policy: data }, { status: 201, headers: noStoreHeaders() });
}

export async function PATCH(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.id) ||
      !isNonEmptyText(parsed.body.policy_name, 120)) {
    return failure("Choose a valid policy and enter its name.", 400);
  }

  const { data, error } = await actor.supabase
    .from("result_grading_policies")
    .update({ policy_name: parsed.body.policy_name.trim() })
    .eq("id", parsed.body.id)
    .select("id, academic_session_id, policy_name, created_by, created_at")
    .maybeSingle();
  if (error) return databaseFailure(error, "update grading policy");
  if (!data) return failure("The grading policy is unavailable.", 404);
  return Response.json({ policy: data }, { headers: noStoreHeaders() });
}
