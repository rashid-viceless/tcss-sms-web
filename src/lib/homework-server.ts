
import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { teacherHomeworkAllocationMatches } from "@/lib/security-access";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const viewRoles = new Set([
  "SUPER_ADMIN",
  "PRINCIPAL",
  "DIRECTOR",
  "TEACHER",
]);

const managerRoles = new Set([
  "SUPER_ADMIN",
  "PRINCIPAL",
  "DIRECTOR",
]);

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

type AssignmentPayload = {
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  title: string;
  instructions: string;
  assigned_date: string;
  due_date: string;
  max_marks: number;
  status: "draft" | "published" | "archived";
};

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function noStoreHeaders() {
  return {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
  };
}

async function readJson(request: Request) {
  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return {
      body: null,
      response: failure("Content-Type must be application/json.", 415),
    };
  }

  try {
    const body: unknown = await request.json();

    if (!isObject(body)) {
      return {
        body: null,
        response: failure("Request body must be a JSON object.", 400),
      };
    }

    return { body, response: null };
  } catch {
    return {
      body: null,
      response: failure("Invalid JSON request body.", 400),
    };
  }
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Homework ${operation} error:`, error);

  if (error.code === "42501") {
    return failure("You do not have permission to access this homework data.", 403);
  }

  if (error.code === "23505") {
    return failure("A homework record with the same unique value already exists.", 409);
  }

  if (error.code === "23503") {
    return failure("A referenced academic record no longer exists.", 409);
  }

  if (
    error.code === "23514" ||
    error.code === "22P02" ||
    error.code === "22003" ||
    error.code === "22007"
  ) {
    return failure("The supplied homework data is invalid.", 400);
  }

  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure(
      "The homework database schema is unavailable or does not match this feature.",
      503
    );
  }

  return failure(`Unable to ${operation} homework data.`, 500);
}

async function getActor(request?: Request) {
  if (request && !isSameOrigin(request)) {
    return {
      supabase: null,
      userId: null,
      roles: [] as string[],
      response: failure("Forbidden request origin.", 403),
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      userId: null,
      roles: [] as string[],
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Homework profile lookup error:", profileError);

    return {
      supabase: null,
      userId: null,
      roles: [] as string[],
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      supabase: null,
      userId: null,
      roles: [] as string[],
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Homework role lookup error:", roleError);

    return {
      supabase: null,
      userId: null,
      roles: [] as string[],
      response: failure("Unable to verify homework access.", 500),
    };
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;

    return role?.role_code ? [role.role_code] : [];
  });

  if (!roles.some((role) => viewRoles.has(role))) {
    return {
      supabase: null,
      userId: null,
      roles,
      response: failure("Homework access is not available.", 403),
    };
  }

  return {
    supabase,
    userId: user.id,
    roles,
    response: null,
  };
}

async function requireManager(request: Request) {
  const actor = await getActor(request);

  if (actor.response) return actor;

  if (!actor.roles.some((role) => managerRoles.has(role))) {
    return {
      ...actor,
      response: failure(
        "SUPER_ADMIN, PRINCIPAL or DIRECTOR access is required.",
        403
      ),
    };
  }

  return actor;
}

export async function resolveTeacherHomeworkScope(
  supabase: SupabaseClient,
  userId: string,
  filters?: {
    sessionId?: string | null;
    classId?: string | null;
    sectionId?: string | null;
    subjectId?: string | null;
  }
) {
  const { data: staffRows, error: staffError } = await supabase
    .from("staff")
    .select("id")
    .eq("user_id", userId)
    .eq("employment_status", "active")
    .maybeSingle();

  if (staffError) {
    console.error("Homework teacher scope lookup error:", staffError);
    return {
      allocations: [] as Array<{
        academic_session_id: string;
        class_id: string;
        section_id: string | null;
        subject_id: string;
      }>,
      allowed: false,
      reason: "Unable to verify homework teacher access.",
      status: 500,
    } as const;
  }

  if (!staffRows) {
    return {
      allocations: [] as Array<{
        academic_session_id: string;
        class_id: string;
        section_id: string | null;
        subject_id: string;
      }>,
      allowed: false,
      reason: "Homework access is not available for this teacher account.",
      status: 403,
    } as const;
  }

  const { data: allocations, error: allocationError } = await supabase
    .from("teacher_subject_allocations")
    .select("academic_session_id, class_id, section_id, subject_id")
    .eq("staff_id", staffRows.id);

  if (allocationError) {
    console.error("Homework teacher allocations lookup error:", allocationError);
    return {
      allocations: [] as Array<{
        academic_session_id: string;
        class_id: string;
        section_id: string | null;
        subject_id: string;
      }>,
      allowed: false,
      reason: "Unable to verify teacher homework allocations.",
      status: 500,
    } as const;
  }

  const normalizedAllocations = (allocations || []) as Array<{
    academic_session_id: string;
    class_id: string;
    section_id: string | null;
    subject_id: string;
  }>;

  const sessionId = filters?.sessionId ?? null;
  const classId = filters?.classId ?? null;
  const sectionId = filters?.sectionId ?? null;
  const subjectId = filters?.subjectId ?? null;

  const allowed = teacherHomeworkAllocationMatches(normalizedAllocations, {
    sessionId,
    classId,
    sectionId,
    subjectId,
  });

  return {
    allocations: normalizedAllocations,
    allowed,
    reason: allowed
      ? null
      : "You are not assigned to this homework session, class, section, or subject.",
    status: allowed ? 200 : 403,
  } as const;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function payloadFrom(
  body: Record<string, unknown>
): AssignmentPayload | null {
  const sectionId =
    body.section_id === null || body.section_id === undefined || body.section_id === ""
      ? null
      : body.section_id;

  const status = body.status ?? "draft";

  if (
    !isUuid(body.academic_session_id) ||
    !isUuid(body.class_id) ||
    !isUuid(body.subject_id) ||
    (sectionId !== null && !isUuid(sectionId)) ||
    typeof body.title !== "string" ||
    !body.title.trim() ||
    body.title.trim().length > 200 ||
    typeof body.instructions !== "string" ||
    !body.instructions.trim() ||
    body.instructions.trim().length > 10000 ||
    !validDate(body.assigned_date) ||
    !validDate(body.due_date) ||
    body.due_date < body.assigned_date ||
    typeof body.max_marks !== "number" ||
    !Number.isFinite(body.max_marks) ||
    body.max_marks <= 0 ||
    body.max_marks > 100000 ||
    !["draft", "published", "archived"].includes(String(status))
  ) {
    return null;
  }

  return {
    academic_session_id: body.academic_session_id,
    class_id: body.class_id,
    section_id: sectionId as string | null,
    subject_id: body.subject_id,
    title: body.title.trim(),
    instructions: body.instructions.trim(),
    assigned_date: body.assigned_date,
    due_date: body.due_date,
    max_marks: body.max_marks,
    status: status as AssignmentPayload["status"],
  };
}

async function validateTarget(
  supabase: SupabaseClient,
  userId: string,
  roles: string[],
  entry: AssignmentPayload
) {
  const isManager = roles.some((role) => managerRoles.has(role));

  const [
    { data: session, error: sessionError },
    { data: classItem, error: classError },
    { data: subject, error: subjectError },
  ] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id")
      .eq("id", entry.academic_session_id)
      .maybeSingle(),

    supabase
      .from("classes")
      .select("id")
      .eq("id", entry.class_id)
      .eq("academic_session_id", entry.academic_session_id)
      .maybeSingle(),

    supabase
      .from("subjects")
      .select("id")
      .eq("id", entry.subject_id)
      .maybeSingle(),
  ]);

  const lookupError = sessionError || classError || subjectError;

  if (lookupError) return databaseFailure(lookupError, "validate");

  if (!session) return failure("The selected academic session was not found.", 404);

  if (!classItem) {
    return failure("The selected class does not belong to this academic session.", 400);
  }

  if (!subject) return failure("The selected subject was not found.", 404);

  if (entry.section_id) {
    const { data: section, error } = await supabase
      .from("sections")
      .select("id")
      .eq("id", entry.section_id)
      .eq("class_id", entry.class_id)
      .maybeSingle();

    if (error) return databaseFailure(error, "validate");

    if (!section) {
      return failure("The selected section does not belong to this class.", 400);
    }
  }

  if (!isManager) {
    if (!roles.includes("TEACHER")) {
      return failure("Teacher access is required to create homework.", 403);
    }

    if (!entry.section_id) {
      return failure("Teachers must select an allocated section.", 400);
    }

    const { data: allowed, error } = await supabase.rpc(
      "homework_teacher_can_target",
      {
        p_session_id: entry.academic_session_id,
        p_class_id: entry.class_id,
        p_section_id: entry.section_id,
        p_subject_id: entry.subject_id,
      }
    );

    if (error) return databaseFailure(error, "verify teacher allocation");

    if (!allowed) {
      return failure(
        "You are not allocated to this session, class, section and subject.",
        403
      );
    }

    const { data: staff, error: staffError } = await supabase
      .from("staff")
      .select("id")
      .eq("user_id", userId)
      .eq("employment_status", "active")
      .maybeSingle();

    if (staffError) return databaseFailure(staffError, "verify teacher");

    if (!staff) {
      return failure("Your active Teacher staff profile was not found.", 403);
    }
  }

  const { data: classSubject, error: classSubjectError } = await supabase
    .from("class_subjects")
    .select("id")
    .eq("academic_session_id", entry.academic_session_id)
    .eq("class_id", entry.class_id)
    .eq("subject_id", entry.subject_id)
    .maybeSingle();

  if (classSubjectError) {
    return databaseFailure(classSubjectError, "validate subject");
  }

  if (!classSubject) {
    return failure(
      "The selected subject is not assigned to this class in this academic session.",
      400
    );
  }

  return null;
}

async function canManageAssignment(
  supabase: SupabaseClient,
  roles: string[],
  assignmentId: string
) {
  if (roles.some((role) => managerRoles.has(role))) return true;

  if (!roles.includes("TEACHER")) return false;

  const { data, error } = await supabase.rpc(
    "homework_teacher_can_manage",
    { p_assignment_id: assignmentId }
  );

  if (error) {
    console.error("Homework management permission error:", error);
    return false;
  }

  return data === true;
}

export async function listHomework(request: Request) {
  const actor = await getActor();

  if (actor.response) return actor.response;

  const supabase = actor.supabase!;
  const url = new URL(request.url);

  const sessionId = url.searchParams.get("session_id");
  const classId = url.searchParams.get("class_id");
  const sectionId = url.searchParams.get("section_id");
  const subjectId = url.searchParams.get("subject_id");
  const status = url.searchParams.get("status");

  if (
    (sessionId && !isUuid(sessionId)) ||
    (classId && !isUuid(classId)) ||
    (sectionId && !isUuid(sectionId)) ||
    (subjectId && !isUuid(subjectId))
  ) {
    return failure("A valid session, class, section or subject ID is required.", 400);
  }

  if (sectionId && !classId) {
    return failure("Select a class before selecting a section.", 400);
  }

  if (
    status &&
    !["draft", "published", "archived"].includes(status)
  ) {
    return failure("Invalid homework status filter.", 400);
  }

  let query = supabase
    .from("homework_assignments")
    .select("*")
    .order("assigned_date", { ascending: false })
    .order("created_at", { ascending: false });

  let teacherAllocations: {
    academic_session_id: string;
    class_id: string;
    section_id: string | null;
    subject_id: string;
  }[] = [];

  if (
    actor.roles.includes("TEACHER") &&
    !actor.roles.some((role) => managerRoles.has(role))
  ) {
    const teacherScope = await resolveTeacherHomeworkScope(supabase, actor.userId!, {
      sessionId: sessionId,
      classId: classId,
      sectionId: sectionId,
      subjectId: subjectId,
    });

    if (teacherScope.status !== 200) {
      return failure(
        teacherScope.reason || "You are not assigned to this homework scope.",
        teacherScope.status || 403
      );
    }

    teacherAllocations = teacherScope.allocations;

    if (teacherAllocations.length === 0) {
      return failure("No homework assignments are available in your allocated scope.", 403);
    }

    const allowedSessionIds = [
      ...new Set(teacherAllocations.map((allocation) => allocation.academic_session_id)),
    ];
    const allowedClassIds = [
      ...new Set(teacherAllocations.map((allocation) => allocation.class_id)),
    ];
    const allowedSectionIds = [
      ...new Set(
        teacherAllocations
          .map((allocation) => allocation.section_id)
          .filter((sectionId): sectionId is string => typeof sectionId === "string")
      ),
    ];
    const allowedSubjectIds = [
      ...new Set(teacherAllocations.map((allocation) => allocation.subject_id)),
    ];

    if (sessionId && !allowedSessionIds.includes(sessionId)) {
      return failure("You are not assigned to this academic session.", 403);
    }
    if (classId && !allowedClassIds.includes(classId)) {
      return failure("You are not assigned to this class.", 403);
    }
    if (sectionId && !allowedSectionIds.includes(sectionId)) {
      return failure("You are not assigned to this section.", 403);
    }
    if (subjectId && !allowedSubjectIds.includes(subjectId)) {
      return failure("You are not assigned to this subject.", 403);
    }

    const allocationFilters = teacherAllocations.map((allocation) => {
      const sectionFilter =
        allocation.section_id === null
          ? "section_id.is.null"
          : `section_id.eq.${allocation.section_id}`;

      return `and(academic_session_id.eq.${allocation.academic_session_id},class_id.eq.${allocation.class_id},${sectionFilter},subject_id.eq.${allocation.subject_id})`;
    });

    query = query.or(allocationFilters.join(","));
  }

  if (sessionId) query = query.eq("academic_session_id", sessionId);
  if (classId) query = query.eq("class_id", classId);
  if (sectionId) query = query.eq("section_id", sectionId);
  if (subjectId) query = query.eq("subject_id", subjectId);
  if (status) query = query.eq("status", status);

  const [
    { data: assignments, error: assignmentsError },
    { data: sessions, error: sessionsError },
    { data: classes, error: classesError },
    { data: subjects, error: subjectsError },
    { data: classSubjects, error: classSubjectsError },
  ] = await Promise.all([
    query,
    supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false }),
    supabase
      .from("classes")
      .select("id, class_name, class_order, academic_session_id")
      .order("class_order", { ascending: true }),
    supabase
      .from("subjects")
      .select("id, subject_name, subject_code")
      .order("subject_name", { ascending: true }),
    supabase
      .from("class_subjects")
      .select("academic_session_id, class_id, subject_id"),
  ]);

  const firstError =
    assignmentsError ||
    sessionsError ||
    classesError ||
    subjectsError ||
    classSubjectsError;

  if (firstError) return databaseFailure(firstError, "load");

  const classIds = [...new Set((classes || []).map((item) => item.id))];

  const { data: sections, error: sectionsError } = classIds.length
    ? await supabase
        .from("sections")
        .select("id, class_id, section_name")
        .in("class_id", classIds)
        .order("section_name", { ascending: true })
    : { data: [], error: null };

  if (sectionsError) return databaseFailure(sectionsError, "load sections");

  const classMap = new Map((classes || []).map((item) => [item.id, item]));
  const sectionMap = new Map((sections || []).map((item) => [item.id, item]));
  const subjectMap = new Map((subjects || []).map((item) => [item.id, item]));
  const sessionMap = new Map((sessions || []).map((item) => [item.id, item]));

  const formattedAssignments = await Promise.all(
    (assignments || []).map(async (item) => ({
      ...item,
      session: sessionMap.get(item.academic_session_id) || null,
      class: classMap.get(item.class_id) || null,
      section: item.section_id ? sectionMap.get(item.section_id) || null : null,
      subject: subjectMap.get(item.subject_id) || null,
      can_manage: await canManageAssignment(
        supabase,
        actor.roles,
        item.id
      ),
    }))
  );

  return NextResponse.json(
    {
      assignments: formattedAssignments,
      sessions: sessions || [],
      classes: classes || [],
      sections: sections || [],
      subjects: subjects || [],
      class_subjects: classSubjects || [],
      teacher_allocations: teacherAllocations,
      can_manage: actor.roles.some((role) => managerRoles.has(role)),
      actor_roles: actor.roles,
    },
    { headers: noStoreHeaders() }
  );
}

async function persistAssignment(
  supabase: SupabaseClient,
  userId: string,
  roles: string[],
  entry: AssignmentPayload,
  assignmentId?: string
) {
  if (assignmentId) {
    const allowed = await canManageAssignment(
      supabase,
      roles,
      assignmentId
    );

    if (!allowed) {
      return failure(
        "Homework assignment not found or you do not have permission to update it.",
        404
      );
    }
  }

  const validationError = await validateTarget(
    supabase,
    userId,
    roles,
    entry
  );

  if (validationError) return validationError;

  const payload = {
    ...entry,
    updated_by: userId,
  };

  const query = assignmentId
    ? supabase
        .from("homework_assignments")
        .update(payload)
        .eq("id", assignmentId)
    : supabase
        .from("homework_assignments")
        .insert({
          ...payload,
          created_by: userId,
        });

  const { data, error } = await query
    .select("*")
    .maybeSingle();

  if (error) return databaseFailure(error, "save");

  if (!data) {
    return failure(
      "Homework assignment was not saved or is not accessible.",
      404
    );
  }

  return NextResponse.json(
    {
      assignment: data,
      message: assignmentId
        ? "Homework assignment updated successfully."
        : "Homework assignment created successfully.",
    },
    { status: assignmentId ? 200 : 201, headers: noStoreHeaders() }
  );
}

export async function createHomework(request: Request) {
  const actor = await getActor(request);

  if (actor.response) return actor.response;

  const { body, response } = await readJson(request);

  if (response || !body) return response;

  const entry = payloadFrom(body);

  if (!entry) {
    return failure(
      "Enter a valid session, class, section, subject, title, instructions, dates and maximum marks.",
      400
    );
  }

  return persistAssignment(
    actor.supabase!,
    actor.userId!,
    actor.roles,
    entry
  );
}

export async function updateHomework(
  request: Request,
  assignmentId: unknown
) {
  if (!isUuid(assignmentId)) {
    return failure("A valid homework assignment ID is required.", 400);
  }

  const actor = await getActor(request);

  if (actor.response) return actor.response;

  const { body, response } = await readJson(request);

  if (response || !body) return response;

  const entry = payloadFrom(body);

  if (!entry) {
    return failure("The supplied homework assignment data is invalid.", 400);
  }

  return persistAssignment(
    actor.supabase!,
    actor.userId!,
    actor.roles,
    entry,
    assignmentId
  );
}

export async function removeHomework(
  request: Request,
  assignmentId: unknown
) {
  if (!isUuid(assignmentId)) {
    return failure("A valid homework assignment ID is required.", 400);
  }

  const actor = await requireManager(request);

  if (actor.response) return actor.response;

  const { data: submissions, error: submissionError } = await actor.supabase!
    .from("homework_submissions")
    .select("id")
    .eq("assignment_id", assignmentId)
    .limit(1);

  if (submissionError) {
    return databaseFailure(submissionError, "check submissions");
  }

  if (submissions && submissions.length > 0) {
    return failure(
      "This homework has student submissions and cannot be deleted. Archive it instead.",
      409
    );
  }

  const { data, error } = await actor.supabase!
    .from("homework_assignments")
    .delete()
    .eq("id", assignmentId)
    .select("id")
    .maybeSingle();

  if (error) return databaseFailure(error, "remove");

  if (!data) {
    return failure(
      "Homework assignment not found or you do not have permission to remove it.",
      404
    );
  }

  return NextResponse.json(
    { success: true, message: "Homework assignment removed successfully." },
    { headers: noStoreHeaders() }
  );
}
