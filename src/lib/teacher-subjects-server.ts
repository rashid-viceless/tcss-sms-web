import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const viewRoles = new Set(["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR", "TEACHER"]);
const managerRoles = new Set(["SUPER_ADMIN", "PRINCIPAL"]);

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type AllocationPayload = {
  academic_session_id: string;
  class_id: string;
  section_id: string;
  staff_id: string;
  subject_id: string;
};

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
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

async function getActor() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Teacher-subject profile lookup error:", profileError);
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unable to verify the active user profile.", 500),
    };
  }
  if (!profile?.is_active) {
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Teacher-subject role lookup error:", roleError);
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unable to verify teacher-subject access.", 500),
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
      roles: [],
      response: failure("Teacher-subject allocation access is not available.", 403),
    };
  }

  return { supabase, userId: user.id, roles, response: null };
}

async function requireManager(request: Request) {
  if (!isSameOrigin(request)) {
    return {
      supabase: null,
      response: failure("Forbidden request origin.", 403),
    };
  }

  const actor = await getActor();
  if (actor.response) return actor;
  if (!actor.roles.some((role) => managerRoles.has(role))) {
    return {
      supabase: null,
      response: failure("SUPER_ADMIN or PRINCIPAL access is required.", 403),
    };
  }
  return { supabase: actor.supabase, response: null };
}

function databaseFailure(
  error: { code?: string },
  operation: "load" | "save" | "remove"
) {
  console.error(`Teacher-subject ${operation} error:`, error);

  if (error.code === "42501") {
    return failure("You do not have permission to access these allocations.", 403);
  }
  if (error.code === "23505") {
    return failure("This teacher is already assigned to that class, section, and subject.", 409);
  }
  if (error.code === "23503") {
    return failure("A referenced session, class, section, teacher, or subject no longer exists.", 409);
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure("The teacher-subject database schema is unavailable or does not match this feature.", 503);
  }
  return failure(`Unable to ${operation} teacher-subject allocations.`, 500);
}

function validationPayload(body: Record<string, unknown>): AllocationPayload | null {
  const fields = [
    body.academic_session_id,
    body.class_id,
    body.section_id,
    body.staff_id,
    body.subject_id,
  ];
  if (!fields.every(isUuid)) return null;

  return {
    academic_session_id: body.academic_session_id as string,
    class_id: body.class_id as string,
    section_id: body.section_id as string,
    staff_id: body.staff_id as string,
    subject_id: body.subject_id as string,
  };
}

async function validateAllocation(
  supabase: SupabaseClient,
  allocation: AllocationPayload
) {
  const [
    { data: session, error: sessionError },
    { data: classItem, error: classError },
    { data: section, error: sectionError },
    { data: classSubject, error: classSubjectError },
    { data: staff, error: staffError },
  ] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id")
      .eq("id", allocation.academic_session_id)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id")
      .eq("id", allocation.class_id)
      .eq("academic_session_id", allocation.academic_session_id)
      .maybeSingle(),
    supabase
      .from("sections")
      .select("id")
      .eq("id", allocation.section_id)
      .eq("class_id", allocation.class_id)
      .maybeSingle(),
    supabase
      .from("class_subjects")
      .select("id")
      .eq("academic_session_id", allocation.academic_session_id)
      .eq("class_id", allocation.class_id)
      .eq("subject_id", allocation.subject_id)
      .maybeSingle(),
    supabase
      .from("staff")
      .select("id, user_id")
      .eq("id", allocation.staff_id)
      .eq("employment_status", "active")
      .maybeSingle(),
  ]);
  const lookupError =
    sessionError ||
    classError ||
    sectionError ||
    classSubjectError ||
    staffError;
  if (lookupError) return { error: databaseFailure(lookupError, "save") };

  if (!session) {
    return { error: failure("The selected academic session was not found or is not accessible.", 404) };
  }
  if (!classItem) {
    return { error: failure("The selected class does not belong to this academic session.", 400) };
  }
  if (!section) {
    return { error: failure("The selected section does not belong to this class.", 400) };
  }
  if (!classSubject) {
    return { error: failure("The subject must first be assigned to this class.", 400) };
  }
  if (!staff?.user_id) {
    return { error: failure("Select an active teacher with a linked Teacher role.", 400) };
  }

  const { data: teacherRole, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id, roles!inner(role_code)")
    .eq("user_id", staff.user_id)
    .eq("roles.role_code", "TEACHER")
    .limit(1)
    .maybeSingle();

  if (roleError) return { error: databaseFailure(roleError, "save") };
  if (!teacherRole) {
    return { error: failure("Select an active teacher with a linked Teacher role.", 400) };
  }

  return { error: null };
}

async function findTimetableDependency(
  supabase: SupabaseClient,
  allocation: AllocationPayload
) {
  const { data, error } = await supabase
    .from("class_timetable")
    .select("id")
    .eq("academic_session_id", allocation.academic_session_id)
    .eq("class_id", allocation.class_id)
    .eq("section_id", allocation.section_id)
    .eq("subject_id", allocation.subject_id)
    .eq("teacher_id", allocation.staff_id)
    .limit(1)
    .maybeSingle();

  if (error) return { dependency: null, error: databaseFailure(error, "remove") };
  return { dependency: data, error: null };
}

export async function listTeacherSubjects(request: Request) {
  const actor = await getActor();
  if (actor.response) return actor.response;

  const url = new URL(request.url);
  const requestedSessionId = url.searchParams.get("session_id");
  if (requestedSessionId && !isUuid(requestedSessionId)) {
    return failure("A valid academic session ID is required.", 400);
  }

  const supabase = actor.supabase!;
  const isTeacherOnly =
    actor.roles.includes("TEACHER") &&
    !actor.roles.some((role) => managerRoles.has(role));
  let teacherStaffId: string | null = null;
  if (isTeacherOnly) {
    const { data: teacher, error } = await supabase
      .from("staff")
      .select("id")
      .eq("user_id", actor.userId!)
      .eq("employment_status", "active")
      .maybeSingle();
    if (error) return databaseFailure(error, "load");
    teacherStaffId = teacher?.id || null;
  }

  const { data: sessions, error: sessionsError } = await supabase
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date, is_active")
    .order("start_date", { ascending: false });
  if (sessionsError) return databaseFailure(sessionsError, "load");

  const sessionList = sessions || [];
  const activeSession = sessionList.find((item) => item.is_active) || null;
  const selectedSession =
    sessionList.find((item) => item.id === requestedSessionId) ||
    (!requestedSessionId ? activeSession : null);
  if (requestedSessionId && !selectedSession) {
    return failure("The selected academic session was not found or is not accessible.", 404);
  }

  const [
    { data: classes, error: classesError },
    { data: subjects, error: subjectsError },
    { data: allocations, error: allocationsError },
    { data: allStaff, error: staffError },
  ] = await Promise.all([
    selectedSession
      ? supabase
          .from("classes")
          .select("id, academic_session_id, class_name, class_order")
          .eq("academic_session_id", selectedSession.id)
          .order("class_order", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("subjects")
      .select("id, subject_name, subject_code")
      .order("subject_name", { ascending: true }),
    selectedSession
      ? (() => {
          let query = supabase
            .from("teacher_subject_allocations")
            .select("id, academic_session_id, class_id, section_id, staff_id, subject_id, created_at")
            .eq("academic_session_id", selectedSession.id)
            .order("created_at", { ascending: false });
          if (isTeacherOnly) {
            if (!teacherStaffId) {
              return Promise.resolve({ data: [], error: null });
            }
            query = query.eq("staff_id", teacherStaffId);
          }
          return query;
        })()
      : Promise.resolve({ data: [], error: null }),
    (() => {
      let query = supabase
        .from("staff")
        .select("id, user_id, employee_number, first_name, last_name, department_id, designation_id")
        .eq("employment_status", "active")
        .order("first_name", { ascending: true });
      if (isTeacherOnly) query = query.eq("user_id", actor.userId!);
      return query;
    })(),
  ]);

  const lookupError = classesError || subjectsError || allocationsError || staffError;
  if (lookupError) return databaseFailure(lookupError, "load");

  const allocationRows = allocations || [];
  const allocatedClassIds = new Set(allocationRows.map((item) => item.class_id));
  const allocatedSubjectIds = new Set(allocationRows.map((item) => item.subject_id));
  const classRows = isTeacherOnly
    ? (classes || []).filter((item) => allocatedClassIds.has(item.id))
    : classes || [];
  const visibleSubjects = isTeacherOnly
    ? (subjects || []).filter((item) => allocatedSubjectIds.has(item.id))
    : subjects || [];
  const classIds = classRows.map((item) => item.id);
  const [
    { data: sections, error: sectionsError },
    { data: classSubjects, error: classSubjectsError },
    { data: roleAssignments, error: roleAssignmentsError },
  ] = await Promise.all([
    classIds.length
      ? supabase
          .from("sections")
          .select("id, class_id, section_name")
          .in("class_id", classIds)
          .order("section_name", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    selectedSession && classIds.length
      ? supabase
          .from("class_subjects")
          .select("id, academic_session_id, class_id, subject_id")
          .eq("academic_session_id", selectedSession.id)
          .in("class_id", classIds)
      : Promise.resolve({ data: [], error: null }),
    (allStaff || []).length
      ? supabase
          .from("user_roles")
          .select("user_id, roles!inner(role_code)")
          .in(
            "user_id",
            [...new Set((allStaff || []).map((item) => item.user_id).filter(Boolean))]
          )
          .eq("roles.role_code", "TEACHER")
      : Promise.resolve({ data: [], error: null }),
  ]);

  const relatedError = sectionsError || classSubjectsError || roleAssignmentsError;
  if (relatedError) return databaseFailure(relatedError, "load");

  const visibleSections = isTeacherOnly
    ? (sections || []).filter((item) =>
        allocationRows.some(
          (allocation) =>
            allocation.class_id === item.class_id &&
            allocation.section_id === item.id
        )
      )
    : sections || [];
  const visibleClassSubjects = isTeacherOnly
    ? (classSubjects || []).filter((item) => allocatedSubjectIds.has(item.subject_id))
    : classSubjects || [];
  const teacherUserIds = new Set(
    (roleAssignments || []).map((item) => item.user_id)
  );
  const eligibleStaff = (allStaff || []).filter(
    (item) => item.user_id && teacherUserIds.has(item.user_id)
  );
  const referencedStaffIds = [...new Set(allocationRows.map((item) => item.staff_id))];
  const missingStaffIds = referencedStaffIds.filter(
    (id) => !eligibleStaff.some((item) => item.id === id)
  );
  const { data: referencedStaff, error: referencedStaffError } = missingStaffIds.length
    ? await supabase
        .from("staff")
        .select("id, user_id, employee_number, first_name, last_name, department_id, designation_id")
        .in("id", missingStaffIds)
    : { data: [], error: null };
  if (referencedStaffError) return databaseFailure(referencedStaffError, "load");

  const displayStaff = [...eligibleStaff, ...(referencedStaff || [])];
  const departmentIds = [...new Set(displayStaff.map((item) => item.department_id).filter(Boolean))];
  const designationIds = [...new Set(displayStaff.map((item) => item.designation_id).filter(Boolean))];
  const [{ data: departments, error: departmentsError }, { data: designations, error: designationsError }] =
    await Promise.all([
      departmentIds.length
        ? supabase.from("departments").select("id, department_name").in("id", departmentIds)
        : Promise.resolve({ data: [], error: null }),
      designationIds.length
        ? supabase.from("designations").select("id, designation_name").in("id", designationIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (departmentsError || designationsError) {
    return databaseFailure(departmentsError || designationsError!, "load");
  }

  const classById = new Map(classRows.map((item) => [item.id, item]));
  const sectionById = new Map(visibleSections.map((item) => [item.id, item]));
  const subjectById = new Map(visibleSubjects.map((item) => [item.id, item]));
  const teacherById = new Map(
    displayStaff.map((item) => [
      item.id,
      {
        ...item,
        full_name: [item.first_name, item.last_name].filter(Boolean).join(" "),
        department_name:
          (departments || []).find((department) => department.id === item.department_id)
            ?.department_name || null,
        designation_name:
          (designations || []).find((designation) => designation.id === item.designation_id)
            ?.designation_name || null,
      },
    ])
  );
  const formattedTeachers = eligibleStaff
    .map((item) => teacherById.get(item.id))
    .filter((item) => item !== undefined);
  const sessionById = new Map(sessionList.map((item) => [item.id, item]));

  const formattedAllocations = allocationRows.map((item) => ({
    ...item,
    class_name: classById.get(item.class_id)?.class_name || "Unavailable class",
    section_name: sectionById.get(item.section_id)?.section_name || "Unavailable section",
    subject_name: subjectById.get(item.subject_id)?.subject_name || "Unavailable subject",
    session_name: sessionById.get(item.academic_session_id)?.session_name || "Unavailable session",
    teacher: teacherById.get(item.staff_id) || null,
  }));

  return NextResponse.json(
    {
      sessions: sessionList,
      active_session: activeSession,
      selected_session_id: selectedSession?.id || "",
      classes: classRows,
      sections: visibleSections,
      subjects: visibleSubjects,
      class_subjects: visibleClassSubjects,
      teachers: formattedTeachers,
      allocations: formattedAllocations,
      can_manage: actor.roles.some((role) => managerRoles.has(role)),
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function createTeacherSubject(request: Request) {
  const authorization = await requireManager(request);
  if (authorization.response) return authorization.response;

  const { body, response } = await readJson(request);
  if (response || !body) return response;
  const allocation = validationPayload(body);
  if (!allocation) return failure("Select a valid session, class, section, subject, and teacher.", 400);

  const supabase = authorization.supabase!;
  const validation = await validateAllocation(supabase, allocation);
  if (validation.error) return validation.error;

  const { data: existing, error: duplicateError } = await supabase
    .from("teacher_subject_allocations")
    .select("id")
    .eq("staff_id", allocation.staff_id)
    .eq("class_id", allocation.class_id)
    .eq("section_id", allocation.section_id)
    .eq("subject_id", allocation.subject_id)
    .eq("academic_session_id", allocation.academic_session_id)
    .maybeSingle();
  if (duplicateError) return databaseFailure(duplicateError, "save");
  if (existing) return failure("This teacher is already assigned to that class, section, and subject.", 409);

  const { data, error } = await supabase
    .from("teacher_subject_allocations")
    .insert(allocation)
    .select("id, academic_session_id, class_id, section_id, staff_id, subject_id, created_at")
    .single();
  if (error) return databaseFailure(error, "save");

  return NextResponse.json(
    { allocation: data, message: "Teacher assigned successfully." },
    { status: 201 }
  );
}

export async function updateTeacherSubject(
  request: Request,
  allocationId: unknown
) {
  const authorization = await requireManager(request);
  if (authorization.response) return authorization.response;
  if (!isUuid(allocationId)) return failure("A valid allocation ID is required.", 400);

  const { body, response } = await readJson(request);
  if (response || !body) return response;
  const allocation = validationPayload(body);
  if (!allocation) return failure("Select a valid session, class, section, subject, and teacher.", 400);

  const supabase = authorization.supabase!;
  const { data: current, error: currentError } = await supabase
    .from("teacher_subject_allocations")
    .select("id, academic_session_id, class_id, section_id, staff_id, subject_id")
    .eq("id", allocationId)
    .maybeSingle();
  if (currentError) return databaseFailure(currentError, "save");
  if (!current) return failure("Allocation not found or you do not have permission to update it.", 404);

  const dependency = await findTimetableDependency(supabase, current);
  if (dependency.error) return dependency.error;
  if (dependency.dependency) {
    return failure("This allocation is used by a timetable entry. Remove or update that timetable entry before changing the allocation.", 409);
  }

  const validation = await validateAllocation(supabase, allocation);
  if (validation.error) return validation.error;

  const { data, error } = await supabase
    .from("teacher_subject_allocations")
    .update(allocation)
    .eq("id", allocationId)
    .select("id, academic_session_id, class_id, section_id, staff_id, subject_id, created_at")
    .maybeSingle();
  if (error) return databaseFailure(error, "save");
  if (!data) return failure("Allocation not found or you do not have permission to update it.", 404);

  return NextResponse.json({ allocation: data, message: "Teacher allocation updated successfully." });
}

export async function removeTeacherSubject(
  request: Request,
  allocationId: unknown
) {
  const authorization = await requireManager(request);
  if (authorization.response) return authorization.response;
  if (!isUuid(allocationId)) return failure("A valid allocation ID is required.", 400);

  const supabase = authorization.supabase!;
  const { data: current, error: currentError } = await supabase
    .from("teacher_subject_allocations")
    .select("id, academic_session_id, class_id, section_id, staff_id, subject_id")
    .eq("id", allocationId)
    .maybeSingle();
  if (currentError) return databaseFailure(currentError, "remove");
  if (!current) return failure("Allocation not found or you do not have permission to remove it.", 404);

  const dependency = await findTimetableDependency(supabase, current);
  if (dependency.error) return dependency.error;
  if (dependency.dependency) {
    return failure("This allocation is used by a timetable entry and cannot be removed until that timetable entry is removed or changed.", 409);
  }

  const { data, error } = await supabase
    .from("teacher_subject_allocations")
    .delete()
    .eq("id", allocationId)
    .select("id")
    .maybeSingle();
  if (error) return databaseFailure(error, "remove");
  if (!data) return failure("Allocation not found or you do not have permission to remove it.", 404);

  return NextResponse.json({ success: true, message: "Teacher allocation removed." });
}
