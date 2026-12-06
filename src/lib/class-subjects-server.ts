import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJson(request: Request) {
  if (!(request.headers.get("content-type") || "")
    .toLowerCase()
    .includes("application/json")) {
    return { body: null, response: failure("Content-Type must be application/json.", 415) };
  }

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) {
      return { body: null, response: failure("Request body must be a JSON object.", 400) };
    }
    return { body, response: null };
  } catch {
    return { body: null, response: failure("Invalid JSON request body.", 400) };
  }
}

async function getAuthenticatedActor() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Class-subject profile lookup error:", profileError);
    return {
      supabase: null,
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      supabase: null,
      response: failure("An active user profile is required.", 403),
    };
  }

  return { supabase, response: null };
}

async function requireManager(
  request: Request,
  sameOriginRequired: boolean
) {
  if (sameOriginRequired && !isSameOrigin(request)) {
    return {
      supabase: null,
      response: failure("Forbidden request origin.", 403),
    };
  }

  const actor = await getAuthenticatedActor();
  if (actor.response) return actor;

  const { data, error } = await actor.supabase!.rpc("has_permission", {
    p_module_name: "settings",
    p_permission_name: "manage",
  });

  if (error) {
    console.error("Class-subject permission lookup error:", error);
    return {
      supabase: null,
      response: failure("Unable to verify class-subject management permission.", 500),
    };
  }

  if (data !== true) {
    return {
      supabase: null,
      response: failure("Settings management permission required.", 403),
    };
  }

  return { supabase: actor.supabase, response: null };
}

function databaseFailure(
  error: { code?: string },
  operation: "load" | "assign" | "remove"
) {
  console.error(`Class-subject ${operation} error:`, error);

  if (error.code === "42501") {
    return failure("You do not have permission to manage or view these allocations.", 403);
  }
  if (error.code === "23505") {
    return failure("One or more selected subjects are already assigned to this class.", 409);
  }
  if (error.code === "23503") {
    return failure("A referenced session, class, subject, or allocation no longer exists.", 409);
  }
  if (error.code === "42P01" || error.code === "42703") {
    return failure("The class-subject database schema is unavailable or does not match this feature.", 503);
  }
  return failure(`Unable to ${operation} class-subject allocations.`, 500);
}

export async function getClassSubjects(request: Request) {
  const actor = await getAuthenticatedActor();
  if (actor.response) return actor.response;

  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id");
  const classId = url.searchParams.get("class_id");

  if ((sessionId && !isUuid(sessionId)) || (classId && !isUuid(classId))) {
    return failure("A valid academic session or class ID is required.", 400);
  }
  if (classId && !sessionId) {
    return failure("Select an academic session before selecting a class.", 400);
  }

  const [
    { data: sessions, error: sessionsError },
    { data: activeSession, error: activeSessionError },
    { data: subjects, error: subjectsError },
  ] = await Promise.all([
    actor.supabase!
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false }),
    actor.supabase!
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .eq("is_active", true)
      .maybeSingle(),
    actor.supabase!
      .from("subjects")
      .select("id, subject_name, subject_code, created_at")
      .order("subject_name", { ascending: true }),
  ]);

  const failedLookup = sessionsError || activeSessionError || subjectsError;
  if (failedLookup) return databaseFailure(failedLookup, "load");

  let classes: {
    id: string;
    academic_session_id: string;
    class_name: string;
    class_order: number;
  }[] = [];

  if (sessionId) {
    const { data, error } = await actor.supabase!
      .from("classes")
      .select("id, academic_session_id, class_name, class_order")
      .eq("academic_session_id", sessionId)
      .order("class_order", { ascending: true });

    if (error) return databaseFailure(error, "load");
    classes = data || [];
  }

  let allocations: {
    id: string;
    academic_session_id: string;
    class_id: string;
    subject_id: string;
    created_at: string;
  }[] = [];

  if (sessionId && classId) {
    if (!classes.some((classItem) => classItem.id === classId)) {
      return failure("The selected class does not belong to this academic session or is not accessible.", 400);
    }

    const { data, error } = await actor.supabase!
      .from("class_subjects")
      .select("id, academic_session_id, class_id, subject_id, created_at")
      .eq("academic_session_id", sessionId)
      .eq("class_id", classId);

    if (error) return databaseFailure(error, "load");
    allocations = data || [];
  }

  const { data: canManage, error: permissionError } = await actor.supabase!.rpc(
    "has_permission",
    {
      p_module_name: "settings",
      p_permission_name: "manage",
    }
  );

  if (permissionError) {
    console.error("Class-subject permission lookup error:", permissionError);
    return failure("Unable to verify class-subject management permission.", 500);
  }

  return NextResponse.json(
    {
      sessions: sessions || [],
      active_session: activeSession,
      classes,
      subjects: subjects || [],
      allocations,
      can_manage: canManage === true,
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function assignClassSubjects(request: Request) {
  const authorization = await requireManager(request, true);
  if (authorization.response) return authorization.response;

  const { body, response } = await readJson(request);
  if (response || !body) return response;

  if (!isUuid(body.academic_session_id) || !isUuid(body.class_id)) {
    return failure("Select a valid academic session and class.", 400);
  }
  if (
    !Array.isArray(body.subject_ids) ||
    body.subject_ids.length === 0 ||
    !body.subject_ids.every(isUuid)
  ) {
    return failure("Choose at least one valid subject.", 400);
  }

  const subjectIds = [...new Set(body.subject_ids)];
  if (subjectIds.length !== body.subject_ids.length) {
    return failure("The request contains duplicate subjects.", 400);
  }

  const supabase = authorization.supabase!;
  const [
    { data: session, error: sessionError },
    { data: classItem, error: classError },
    { data: subjects, error: subjectsError },
  ] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id")
      .eq("id", body.academic_session_id)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, academic_session_id")
      .eq("id", body.class_id)
      .eq("academic_session_id", body.academic_session_id)
      .maybeSingle(),
    supabase
      .from("subjects")
      .select("id")
      .in("id", subjectIds),
  ]);

  const lookupError = sessionError || classError || subjectsError;
  if (lookupError) return databaseFailure(lookupError, "assign");
  if (!session) return failure("The selected academic session was not found or is not accessible.", 404);
  if (!classItem) return failure("The selected class does not belong to this academic session or is not accessible.", 400);
  if ((subjects || []).length !== subjectIds.length) {
    return failure("One or more selected subjects were not found or are not accessible.", 400);
  }

  const { data: existing, error: existingError } = await supabase
    .from("class_subjects")
    .select("subject_id")
    .eq("academic_session_id", body.academic_session_id)
    .eq("class_id", body.class_id)
    .in("subject_id", subjectIds);

  if (existingError) return databaseFailure(existingError, "assign");
  if (existing?.length) {
    return failure("One or more selected subjects are already assigned to this class.", 409);
  }

  const rows = subjectIds.map((subjectId) => ({
    academic_session_id: body.academic_session_id as string,
    class_id: body.class_id as string,
    subject_id: subjectId,
  }));
  const { data, error } = await supabase
    .from("class_subjects")
    .insert(rows)
    .select("id, academic_session_id, class_id, subject_id, created_at");

  if (error) return databaseFailure(error, "assign");
  return NextResponse.json(
    { allocations: data || [], message: "Subjects assigned successfully." },
    { status: 201 }
  );
}

export async function removeClassSubject(
  request: Request,
  allocationId: unknown
) {
  const authorization = await requireManager(request, true);
  if (authorization.response) return authorization.response;
  if (!isUuid(allocationId)) return failure("A valid allocation ID is required.", 400);

  const { data, error } = await authorization.supabase!
    .from("class_subjects")
    .delete()
    .eq("id", allocationId)
    .select("id")
    .maybeSingle();

  if (error) return databaseFailure(error, "remove");
  if (!data) return failure("Allocation not found or you do not have permission to remove it.", 404);
  return NextResponse.json({ success: true, message: "Subject removed from the class." });
}
