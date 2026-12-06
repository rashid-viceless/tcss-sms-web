import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isManagerRole,
  teacherAttendanceAllocationMatches,
} from "@/lib/security-access";

export type AttendanceReadRole = "manager" | "teacher";

export function getAttendanceReadRole(
  roles: readonly string[]
): AttendanceReadRole | null {
  if (roles.includes("PARENT") || roles.includes("STUDENT")) return null;
  if (roles.some(isManagerRole)) return "manager";
  if (roles.includes("TEACHER")) return "teacher";
  return null;
}

export async function authorizeAttendanceReadScope(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  roles: readonly string[],
  sessionId: string | null,
  classId: string | null,
  sectionId: string | null
) {
  const role = getAttendanceReadRole(roles);

  if (!role) {
    return {
      allowed: false,
      isManager: false,
      reason: "Attendance access is not available for this account.",
      status: 403,
    } as const;
  }

  if (role === "manager") {
    return { allowed: true, isManager: true, reason: null, status: 200 } as const;
  }

  if (!sessionId || !classId || !sectionId) {
    return {
      allowed: false,
      isManager: false,
      reason: "Select an allocated session, class and section.",
      status: 403,
    } as const;
  }

  const teacherScope = await resolveTeacherAttendanceScope(
    supabase,
    userId,
    sessionId,
    classId,
    sectionId
  );

  return {
    ...teacherScope,
    isManager: false,
  } as const;
}

export async function getAttendanceAuthorization() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      ),
    } as const;
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.is_active) {
    if (profileError) {
      console.error("Attendance profile lookup error:", profileError);
    }

    return {
      error: NextResponse.json(
        { error: "An active user profile is required." },
        { status: 403 }
      ),
    } as const;
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Attendance role lookup error:", roleError);

    return {
      error: NextResponse.json(
        { error: "Unable to verify attendance permissions." },
        { status: 500 }
      ),
    } as const;
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });

  return { supabase, user, roles } as const;
}

export function isUuid(value: string | null): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value
      )
  );
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

type TeacherAttendanceAllocation = {
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
};

export async function resolveTeacherAttendanceScope(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  sessionId: string | null,
  classId: string | null,
  sectionId: string | null
) {
  const { data: staffRows, error: staffError } = await supabase
    .from("staff")
    .select("id")
    .eq("user_id", userId)
    .eq("employment_status", "active")
    .maybeSingle();

  if (staffError) {
    console.error("Teacher attendance scope lookup error:", staffError);
    return {
      allowed: false,
      reason: "Unable to verify teacher attendance access.",
      status: 500,
    } as const;
  }

  if (!staffRows) {
    return {
      allocations: [] as TeacherAttendanceAllocation[],
      allowed: false,
      reason: "Teacher attendance access is not available for this account.",
      status: 403,
    } as const;
  }

  const { data: allocations, error: allocationError } = await supabase
    .from("teacher_subject_allocations")
    .select("academic_session_id, class_id, section_id")
    .eq("staff_id", staffRows.id);

  if (allocationError) {
    console.error("Teacher attendance allocations lookup error:", allocationError);
    return {
      allocations: [] as TeacherAttendanceAllocation[],
      allowed: false,
      reason: "Unable to verify teacher attendance allocations.",
      status: 500,
    } as const;
  }

  const allocationRows = (allocations || []) as TeacherAttendanceAllocation[];
  const allowed = teacherAttendanceAllocationMatches(
    allocationRows,
    sessionId,
    classId,
    sectionId
  );

  return {
    allocations: allocationRows,
    allowed,
    reason: allowed
      ? null
      : "This attendance session is outside your assigned teacher scope.",
    status: allowed ? 200 : 403,
  } as const;
}
