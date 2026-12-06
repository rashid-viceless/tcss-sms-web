import {
  type AcademicSupabase,
  databaseFailure,
  failure,
  getAcademicManager,
  isNonEmptyText,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

type BandInput = {
  grading_policy_id: string;
  grade_label: string;
  min_percentage: number;
  max_percentage: number;
  is_passing: boolean;
  sort_order: number;
};

function readBand(value: Record<string, unknown>): BandInput | null {
  if (
    !isUuid(value.grading_policy_id) ||
    !isNonEmptyText(value.grade_label, 40) ||
    typeof value.min_percentage !== "number" ||
    !Number.isFinite(value.min_percentage) ||
    typeof value.max_percentage !== "number" ||
    !Number.isFinite(value.max_percentage) ||
    typeof value.is_passing !== "boolean" ||
    typeof value.sort_order !== "number" ||
    !Number.isInteger(value.sort_order)
  ) {
    return null;
  }
  if (
    value.min_percentage < 0 ||
    value.max_percentage > 100 ||
    value.min_percentage > value.max_percentage ||
    Number(value.min_percentage.toFixed(2)) !== value.min_percentage ||
    Number(value.max_percentage.toFixed(2)) !== value.max_percentage ||
    Number(value.sort_order) < 1
  ) {
    return null;
  }
  return {
    grading_policy_id: value.grading_policy_id,
    grade_label: value.grade_label.trim(),
    min_percentage: value.min_percentage,
    max_percentage: value.max_percentage,
    is_passing: value.is_passing,
    sort_order: value.sort_order,
  };
}

async function validateBand(
  supabase: AcademicSupabase,
  band: BandInput,
  excludeId?: string
) {
  const [{ data: policy, error: policyError }, { data: bands, error: bandsError }] =
    await Promise.all([
      supabase
        .from("result_grading_policies")
        .select("id")
        .eq("id", band.grading_policy_id)
        .maybeSingle(),
      supabase
        .from("result_grade_bands")
        .select("id, grade_label, min_percentage, max_percentage, sort_order")
        .eq("grading_policy_id", band.grading_policy_id),
    ]);
  if (policyError || bandsError) {
    const error = policyError || bandsError;
    if (error) return { response: databaseFailure(error, "validate grading band") };
  }
  if (!policy) return { response: failure("The grading policy is unavailable.", 404) };
  const otherBands = (bands || []).filter((item) => item.id !== excludeId);
  if (otherBands.some((item) =>
    band.min_percentage <= Number(item.max_percentage) &&
    Number(item.min_percentage) <= band.max_percentage
  )) {
    return { response: failure("Grade percentage ranges must not overlap.", 409) };
  }
  if (otherBands.some((item) =>
    item.grade_label.toLocaleLowerCase() === band.grade_label.toLocaleLowerCase() ||
    Number(item.sort_order) === band.sort_order
  )) {
    return { response: failure("Grade labels and display order must be unique within a policy.", 409) };
  }
  return { response: null };
}

export async function POST(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body) return failure("Invalid grading band data.", 400);
  const band = readBand(parsed.body);
  if (!band) return failure("Enter a grade label, non-overlapping percentage range from 0 to 100, pass setting, and positive sort order.", 400);
  const validation = await validateBand(actor.supabase, band);
  if (validation.response) return validation.response;

  const { data, error } = await actor.supabase
    .from("result_grade_bands")
    .insert(band)
    .select("id, grading_policy_id, grade_label, min_percentage, max_percentage, is_passing, sort_order")
    .single();
  if (error) return databaseFailure(error, "create grading band");
  return Response.json({ band: data }, { status: 201, headers: noStoreHeaders() });
}

export async function PATCH(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.id)) {
    return failure("Choose a valid grading band.", 400);
  }
  const band = readBand(parsed.body);
  if (!band) return failure("Enter a valid grading band and percentage range.", 400);
  const validation = await validateBand(actor.supabase, band, parsed.body.id);
  if (validation.response) return validation.response;

  const { data, error } = await actor.supabase
    .from("result_grade_bands")
    .update(band)
    .eq("id", parsed.body.id)
    .select("id, grading_policy_id, grade_label, min_percentage, max_percentage, is_passing, sort_order")
    .maybeSingle();
  if (error) return databaseFailure(error, "update grading band");
  if (!data) return failure("The grading band is unavailable.", 404);
  return Response.json({ band: data }, { headers: noStoreHeaders() });
}

export async function DELETE(request: Request) {
  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  if (!parsed.body || !isUuid(parsed.body.id)) {
    return failure("Choose a valid grading band.", 400);
  }
  const { error } = await actor.supabase
    .from("result_grade_bands")
    .delete()
    .eq("id", parsed.body.id);
  if (error) return databaseFailure(error, "delete grading band");
  return Response.json({ success: true }, { headers: noStoreHeaders() });
}
