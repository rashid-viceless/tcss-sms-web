import {
  databaseFailure,
  failure,
  getAcademicManager,
  isNonEmptyText,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

export async function POST(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isNonEmptyText(parsed.body.exam_type_name, 100)) {
    return failure("Enter a valid examination type name.", 400);
  }
  const description =
    parsed.body.description === null || parsed.body.description === undefined
      ? null
      : typeof parsed.body.description === "string" && parsed.body.description.length <= 1000
        ? parsed.body.description.trim() || null
        : undefined;
  if (description === undefined) return failure("Enter a valid examination type description.", 400);

  const { data, error } = await actor.supabase
    .from("exam_types")
    .insert({ exam_type_name: parsed.body.exam_type_name.trim(), description })
    .select("id, exam_type_name, description, created_at")
    .single();
  if (error) return databaseFailure(error, "create examination type");
  return Response.json({ exam_type: data }, { status: 201, headers: noStoreHeaders() });
}

export async function PATCH(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.id)) {
    return failure("Choose a valid examination type.", 400);
  }

  const payload: { exam_type_name?: string; description?: string | null } = {};
  if (parsed.body.exam_type_name !== undefined) {
    if (!isNonEmptyText(parsed.body.exam_type_name, 100)) {
      return failure("Enter a valid examination type name.", 400);
    }
    payload.exam_type_name = parsed.body.exam_type_name.trim();
  }
  if (parsed.body.description !== undefined) {
    if (
      parsed.body.description !== null &&
      (typeof parsed.body.description !== "string" || parsed.body.description.length > 1000)
    ) {
      return failure("Enter a valid examination type description.", 400);
    }
    payload.description =
      typeof parsed.body.description === "string"
        ? parsed.body.description.trim() || null
        : null;
  }
  if (!Object.keys(payload).length) return failure("No examination type changes were provided.", 400);

  const { data, error } = await actor.supabase
    .from("exam_types")
    .update(payload)
    .eq("id", parsed.body.id)
    .select("id, exam_type_name, description, created_at")
    .maybeSingle();
  if (error) return databaseFailure(error, "update examination type");
  if (!data) return failure("The examination type is unavailable.", 404);
  return Response.json({ exam_type: data }, { headers: noStoreHeaders() });
}

export async function DELETE(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.id)) {
    return failure("Choose a valid examination type.", 400);
  }

  const { count, error: examsError } = await actor.supabase
    .from("examinations")
    .select("id", { count: "exact", head: true })
    .eq("exam_type_id", parsed.body.id);
  if (examsError) return databaseFailure(examsError, "check examination type usage");
  if ((count || 0) > 0) {
    return failure("This examination type is in use and cannot be deleted.", 409);
  }

  const { error } = await actor.supabase.from("exam_types").delete().eq("id", parsed.body.id);
  if (error) return databaseFailure(error, "delete examination type");
  return Response.json({ success: true }, { headers: noStoreHeaders() });
}
