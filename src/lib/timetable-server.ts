import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const viewRoles = new Set(["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR", "TEACHER"]);
const managerRoles = new Set(["SUPER_ADMIN", "PRINCIPAL"]);

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type TimetablePayload = {
  academic_session_id: string;
  class_id: string;
  section_id: string;
  weekday_id: string;
  period_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  room_id: string | null;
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
    console.error("Timetable profile lookup error:", profileError);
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
    console.error("Timetable role lookup error:", roleError);
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unable to verify timetable access.", 500),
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
      response: failure("Timetable access is not available.", 403),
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
  error: { code?: string; message?: string },
  operation: "load" | "save" | "remove"
) {
  console.error(`Timetable ${operation} error:`, error);
  if (error.code === "42501") {
    return failure("You do not have permission to access this timetable.", 403);
  }
  if (error.code === "23505") {
    const message = error.message || "";
    if (message.includes("class_timetable_teacher_slot_unique")) {
      return failure("That teacher already has a timetable entry in this period.", 409);
    }
    if (message.includes("class_timetable_room_slot_unique")) {
      return failure("That room is already booked for this period.", 409);
    }
    return failure("This section already has a timetable entry in this period.", 409);
  }
  if (error.code === "23503") {
    return failure("A referenced session, class, section, weekday, period, subject, teacher, or room no longer exists.", 409);
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure("The timetable database schema is unavailable or does not match this feature.", 503);
  }
  return failure(`Unable to ${operation} the timetable entry.`, 500);
}

function payloadFrom(body: Record<string, unknown>): TimetablePayload | null {
  const nullableUuid = (value: unknown) =>
    value === null || value === undefined || isUuid(value);
  if (
    !isUuid(body.academic_session_id) ||
    !isUuid(body.class_id) ||
    !isUuid(body.section_id) ||
    !isUuid(body.weekday_id) ||
    !isUuid(body.period_id) ||
    !nullableUuid(body.subject_id) ||
    !nullableUuid(body.teacher_id) ||
    !nullableUuid(body.room_id)
  ) {
    return null;
  }
  return {
    academic_session_id: body.academic_session_id,
    class_id: body.class_id,
    section_id: body.section_id,
    weekday_id: body.weekday_id,
    period_id: body.period_id,
    subject_id: (body.subject_id as string | null | undefined) || null,
    teacher_id: (body.teacher_id as string | null | undefined) || null,
    room_id: (body.room_id as string | null | undefined) || null,
  };
}

async function validateEntry(
  supabase: SupabaseClient,
  entry: TimetablePayload
) {
  const [
    { data: session, error: sessionError },
    { data: classItem, error: classError },
    { data: section, error: sectionError },
    { data: weekday, error: weekdayError },
    { data: period, error: periodError },
    { data: room, error: roomError },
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
      .from("sections")
      .select("id")
      .eq("id", entry.section_id)
      .eq("class_id", entry.class_id)
      .maybeSingle(),
    supabase
      .from("weekdays")
      .select("id")
      .eq("id", entry.weekday_id)
      .eq("is_school_day", true)
      .maybeSingle(),
    supabase
      .from("periods")
      .select("id, is_break")
      .eq("id", entry.period_id)
      .maybeSingle(),
    entry.room_id
      ? supabase
          .from("rooms")
          .select("id")
          .eq("id", entry.room_id)
          .eq("is_active", true)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const lookupError =
    sessionError ||
    classError ||
    sectionError ||
    weekdayError ||
    periodError ||
    roomError;
  if (lookupError) return databaseFailure(lookupError, "save");

  if (!session) return failure("The selected academic session was not found or is not accessible.", 404);
  if (!classItem) return failure("The selected class does not belong to this academic session.", 400);
  if (!section) return failure("The selected section does not belong to this class.", 400);
  if (!weekday) return failure("Choose a school weekday.", 400);
  if (!period) return failure("Choose a valid period.", 400);
  if (entry.room_id && !room) return failure("Choose an active room.", 400);
  if (period.is_break && (entry.subject_id || entry.teacher_id)) {
    return failure("Break periods cannot be assigned a subject or teacher.", 400);
  }
  if (entry.teacher_id && !entry.subject_id) {
    return failure("Select a subject before assigning a teacher.", 400);
  }

  if (entry.subject_id) {
    const { data: classSubject, error } = await supabase
      .from("class_subjects")
      .select("id")
      .eq("academic_session_id", entry.academic_session_id)
      .eq("class_id", entry.class_id)
      .eq("subject_id", entry.subject_id)
      .maybeSingle();
    if (error) return databaseFailure(error, "save");
    if (!classSubject) return failure("The selected subject is not assigned to this class in this academic session.", 400);
  }

  if (entry.teacher_id && entry.subject_id) {
    const [
      { data: allocation, error: allocationError },
      { data: staff, error: staffError },
    ] = await Promise.all([
      supabase
        .from("teacher_subject_allocations")
        .select("id")
        .eq("academic_session_id", entry.academic_session_id)
        .eq("class_id", entry.class_id)
        .eq("section_id", entry.section_id)
        .eq("subject_id", entry.subject_id)
        .eq("staff_id", entry.teacher_id)
        .maybeSingle(),
      supabase
        .from("staff")
        .select("id, user_id")
        .eq("id", entry.teacher_id)
        .eq("employment_status", "active")
        .maybeSingle(),
    ]);
    if (allocationError || staffError) {
      return databaseFailure(allocationError || staffError!, "save");
    }
    if (!allocation) {
      return failure("The teacher must have an allocation for this session, class, section, and subject.", 400);
    }
    if (!staff?.user_id) {
      return failure("Select an active teacher with a linked Teacher role.", 400);
    }
    const { data: role, error: roleError } = await supabase
      .from("user_roles")
      .select("user_id, roles!inner(role_code)")
      .eq("user_id", staff.user_id)
      .eq("roles.role_code", "TEACHER")
      .limit(1)
      .maybeSingle();
    if (roleError) return databaseFailure(roleError, "save");
    if (!role) return failure("Select an active teacher with a linked Teacher role.", 400);
  }
  return null;
}

async function checkConflicts(
  supabase: SupabaseClient,
  entry: TimetablePayload,
  excludedId?: string
) {
  let slotQuery = supabase
    .from("class_timetable")
    .select("id")
    .eq("academic_session_id", entry.academic_session_id)
    .eq("section_id", entry.section_id)
    .eq("weekday_id", entry.weekday_id)
    .eq("period_id", entry.period_id);
  if (excludedId) slotQuery = slotQuery.neq("id", excludedId);
  const { data: slot, error: slotError } = await slotQuery.limit(1).maybeSingle();
  if (slotError) return databaseFailure(slotError, "save");
  if (slot) return failure("This section already has a timetable entry in this period.", 409);

  if (entry.teacher_id) {
    let teacherQuery = supabase
      .from("class_timetable")
      .select("id")
      .eq("academic_session_id", entry.academic_session_id)
      .eq("weekday_id", entry.weekday_id)
      .eq("period_id", entry.period_id)
      .eq("teacher_id", entry.teacher_id);
    if (excludedId) teacherQuery = teacherQuery.neq("id", excludedId);
    const { data: teacherConflict, error } = await teacherQuery.limit(1).maybeSingle();
    if (error) return databaseFailure(error, "save");
    if (teacherConflict) return failure("That teacher already has a timetable entry in this period.", 409);
  }

  if (entry.room_id) {
    let roomQuery = supabase
      .from("class_timetable")
      .select("id")
      .eq("academic_session_id", entry.academic_session_id)
      .eq("weekday_id", entry.weekday_id)
      .eq("period_id", entry.period_id)
      .eq("room_id", entry.room_id);
    if (excludedId) roomQuery = roomQuery.neq("id", excludedId);
    const { data: roomConflict, error } = await roomQuery.limit(1).maybeSingle();
    if (error) return databaseFailure(error, "save");
    if (roomConflict) return failure("That room is already booked for this period.", 409);
  }

  return null;
}

export async function listTimetable(request: Request) {
  const actor = await getActor();
  if (actor.response) return actor.response;

  const url = new URL(request.url);
  const requestedSessionId = url.searchParams.get("session_id");
  const classId = url.searchParams.get("class_id");
  const sectionId = url.searchParams.get("section_id");
  if (
    (requestedSessionId && !isUuid(requestedSessionId)) ||
    (classId && !isUuid(classId)) ||
    (sectionId && !isUuid(sectionId))
  ) {
    return failure("A valid academic session, class, or section ID is required.", 400);
  }
  if (sectionId && !classId) return failure("Select a class before selecting a section.", 400);

  const supabase = actor.supabase!;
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

  const [
    { data: classes, error: classesError },
    { data: periods, error: periodsError },
    { data: weekdays, error: weekdaysError },
    { data: rooms, error: roomsError },
    { data: subjects, error: subjectsError },
    { data: staff, error: staffError },
    { data: entries, error: entriesError },
    { data: classSubjects, error: classSubjectsError },
    { data: teacherAllocations, error: teacherAllocationsError },
  ] = await Promise.all([
    selectedSession
      ? supabase
          .from("classes")
          .select("id, academic_session_id, class_name, class_order")
          .eq("academic_session_id", selectedSession.id)
          .order("class_order", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("periods")
      .select("id, period_name, period_number, start_time, end_time, is_break")
      .order("period_number", { ascending: true }),
    supabase
      .from("weekdays")
      .select("id, day_name, day_order, is_school_day")
      .order("day_order", { ascending: true }),
    supabase
      .from("rooms")
      .select("id, room_name, room_type, capacity, is_active")
      .order("room_name", { ascending: true }),
    supabase
      .from("subjects")
      .select("id, subject_name, subject_code")
      .order("subject_name", { ascending: true }),
    (() => {
      let query = supabase
        .from("staff")
        .select("id, user_id, employee_number, first_name, last_name, department_id, designation_id")
        .eq("employment_status", "active")
        .order("first_name", { ascending: true });
      if (isTeacherOnly) query = query.eq("user_id", actor.userId!);
      return query;
    })(),
    selectedSession
      ? (() => {
          if (isTeacherOnly && !teacherStaffId) {
            return Promise.resolve({ data: [], error: null });
          }
          let query = supabase
            .from("class_timetable")
            .select("id, academic_session_id, class_id, section_id, weekday_id, period_id, subject_id, teacher_id, room_id, created_at")
            .eq("academic_session_id", selectedSession.id);
          if (classId) query = query.eq("class_id", classId);
          if (sectionId) query = query.eq("section_id", sectionId);
          if (isTeacherOnly) query = query.eq("teacher_id", teacherStaffId!);
          return query;
        })()
      : Promise.resolve({ data: [], error: null }),
    selectedSession
      ? supabase
          .from("class_subjects")
          .select("id, academic_session_id, class_id, subject_id")
          .eq("academic_session_id", selectedSession.id)
      : Promise.resolve({ data: [], error: null }),
    selectedSession
      ? (() => {
          if (isTeacherOnly && !teacherStaffId) {
            return Promise.resolve({ data: [], error: null });
          }
          let query = supabase
            .from("teacher_subject_allocations")
            .select("id, academic_session_id, class_id, section_id, staff_id, subject_id")
            .eq("academic_session_id", selectedSession.id);
          if (isTeacherOnly) query = query.eq("staff_id", teacherStaffId!);
          return query;
        })()
      : Promise.resolve({ data: [], error: null }),
  ]);
  const firstError =
    classesError ||
    periodsError ||
    weekdaysError ||
    roomsError ||
    subjectsError ||
    staffError ||
    entriesError ||
    classSubjectsError ||
    teacherAllocationsError;
  if (firstError) return databaseFailure(firstError, "load");

  const allocationRows = teacherAllocations || [];
  const allocatedClassIds = new Set(allocationRows.map((item) => item.class_id));
  const allocatedSubjectIds = new Set(allocationRows.map((item) => item.subject_id));
  const allocatedSectionIds = new Set(allocationRows.map((item) => item.section_id));
  const classRows = isTeacherOnly
    ? (classes || []).filter((item) => allocatedClassIds.has(item.id))
    : classes || [];
  const visibleSubjects = isTeacherOnly
    ? (subjects || []).filter((item) => allocatedSubjectIds.has(item.id))
    : subjects || [];
  const entryRows = isTeacherOnly
    ? (entries || []).filter((item) =>
        allocationRows.some(
          (allocation) =>
            allocation.class_id === item.class_id &&
            allocation.section_id === item.section_id &&
            allocation.subject_id === item.subject_id
        )
      )
    : entries || [];
  if (classId && !classRows.some((item) => item.id === classId)) {
    return failure("The selected class does not belong to this academic session or is not accessible.", 400);
  }
  const classIds = classRows.map((item) => item.id);
  const { data: sections, error: sectionsError } = classIds.length
    ? await supabase
        .from("sections")
        .select("id, class_id, section_name")
        .in("class_id", classIds)
        .order("section_name", { ascending: true })
    : { data: [], error: null };
  if (sectionsError) return databaseFailure(sectionsError, "load");
  const visibleSections = isTeacherOnly
    ? (sections || []).filter((item) => allocatedSectionIds.has(item.id))
    : sections || [];
  if (sectionId && !visibleSections.some((item) => item.id === sectionId && item.class_id === classId)) {
    return failure("The selected section does not belong to this class.", 400);
  }

  const activeStaff = isTeacherOnly
    ? (staff || []).filter((item) => item.id === teacherStaffId)
    : staff || [];
  const userIds = [...new Set(activeStaff.map((item) => item.user_id).filter(Boolean))];
  const { data: roleAssignments, error: rolesError } = userIds.length
    ? await supabase
        .from("user_roles")
        .select("user_id, roles!inner(role_code)")
        .in("user_id", userIds)
        .eq("roles.role_code", "TEACHER")
    : { data: [], error: null };
  if (rolesError) return databaseFailure(rolesError, "load");
  const teacherUserIds = new Set((roleAssignments || []).map((item) => item.user_id));
  const eligibleStaff = activeStaff.filter(
    (item) => item.user_id && teacherUserIds.has(item.user_id)
  );
  const relatedStaffIds = [...new Set(entryRows.map((item) => item.teacher_id).filter(Boolean))];
  const missingStaffIds = relatedStaffIds.filter(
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
  const [
    { data: departments, error: departmentsError },
    { data: designations, error: designationsError },
  ] = await Promise.all([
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

  const teacherMap = new Map(
    displayStaff.map((item) => [
      item.id,
      {
        id: item.id,
        employee_number: item.employee_number,
        full_name: [item.first_name, item.last_name].filter(Boolean).join(" "),
        department_name:
          (departments || []).find((value) => value.id === item.department_id)?.department_name || null,
        designation_name:
          (designations || []).find((value) => value.id === item.designation_id)?.designation_name || null,
      },
    ])
  );
  const periodMap = new Map((periods || []).map((item) => [item.id, item]));
  const weekdayMap = new Map((weekdays || []).map((item) => [item.id, item]));
  const subjectMap = new Map(visibleSubjects.map((item) => [item.id, item]));
  const roomMap = new Map((rooms || []).map((item) => [item.id, item]));
  const classMap = new Map(classRows.map((item) => [item.id, item]));
  const sectionMap = new Map(visibleSections.map((item) => [item.id, item]));
  const formattedEntries = entryRows.map((item) => ({
    ...item,
    period: periodMap.get(item.period_id) || null,
    weekday: weekdayMap.get(item.weekday_id) || null,
    class_name: classMap.get(item.class_id)?.class_name || null,
    section_name: sectionMap.get(item.section_id)?.section_name || null,
    subject: item.subject_id ? subjectMap.get(item.subject_id) || null : null,
    teacher: item.teacher_id ? teacherMap.get(item.teacher_id) || null : null,
    room: item.room_id ? roomMap.get(item.room_id) || null : null,
  }));
  const formattedTeachers = eligibleStaff.map((item) => teacherMap.get(item.id)!);

  return NextResponse.json(
    {
      sessions: sessionList,
      active_session: activeSession,
      selected_session_id: selectedSession?.id || "",
      classes: classRows,
      sections: visibleSections,
      periods: periods || [],
      weekdays: (weekdays || []).filter((item) => item.is_school_day),
      rooms: (rooms || []).filter((item) => item.is_active),
      subjects: visibleSubjects,
      class_subjects: isTeacherOnly
        ? (classSubjects || []).filter(
            (item) =>
              classIds.includes(item.class_id) &&
              allocatedSubjectIds.has(item.subject_id)
          )
        : classSubjects || [],
      teacher_allocations: allocationRows,
      teachers: formattedTeachers,
      entries: formattedEntries,
      can_manage: actor.roles.some((role) => managerRoles.has(role)),
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

async function persistEntry(
  supabase: SupabaseClient,
  entry: TimetablePayload,
  id?: string
) {
  if (id) {
    const { data: current, error } = await supabase
      .from("class_timetable")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (error) return databaseFailure(error, "save");
    if (!current) return failure("Timetable entry not found or you do not have permission to update it.", 404);
  }

  const validationError = await validateEntry(supabase, entry);
  if (validationError) return validationError;
  const conflict = await checkConflicts(supabase, entry, id);
  if (conflict) return conflict;

  const query = id
    ? supabase.from("class_timetable").update(entry).eq("id", id)
    : supabase.from("class_timetable").insert(entry);
  const { data, error } = await query
    .select("id, academic_session_id, class_id, section_id, weekday_id, period_id, subject_id, teacher_id, room_id, created_at")
    .maybeSingle();
  if (error) return databaseFailure(error, "save");
  if (!data) return failure("Timetable entry not found or you do not have permission to save it.", 404);

  return NextResponse.json(
    {
      entry: data,
      message: id ? "Timetable entry updated successfully." : "Timetable entry saved successfully.",
    },
    { status: id ? 200 : 201 }
  );
}

export async function createTimetableEntry(request: Request) {
  const manager = await requireManager(request);
  if (manager.response) return manager.response;
  const { body, response } = await readJson(request);
  if (response || !body) return response;
  const entry = payloadFrom(body);
  if (!entry) {
    return failure("Select a valid session, class, section, weekday, and period.", 400);
  }
  return persistEntry(manager.supabase!, entry);
}

export async function updateTimetableEntry(
  request: Request,
  entryId: unknown
) {
  if (!isUuid(entryId)) return failure("A valid timetable entry ID is required.", 400);
  const manager = await requireManager(request);
  if (manager.response) return manager.response;
  const { body, response } = await readJson(request);
  if (response || !body) return response;
  const entry = payloadFrom(body);
  if (!entry) {
    return failure("Select a valid session, class, section, weekday, and period.", 400);
  }
  return persistEntry(manager.supabase!, entry, entryId);
}

export async function removeTimetableEntry(
  request: Request,
  entryId: unknown
) {
  const authorization = await requireManager(request);
  if (authorization.response) return authorization.response;
  if (!isUuid(entryId)) return failure("A valid timetable entry ID is required.", 400);

  const { data, error } = await authorization.supabase!
    .from("class_timetable")
    .delete()
    .eq("id", entryId)
    .select("id")
    .maybeSingle();
  if (error) return databaseFailure(error, "remove");
  if (!data) return failure("Timetable entry not found or you do not have permission to remove it.", 404);
  return NextResponse.json({ success: true, message: "Timetable entry removed." });
}
