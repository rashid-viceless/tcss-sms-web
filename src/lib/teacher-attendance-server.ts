import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const TEACHER_ATTENDANCE_STATUSES = [
  "present",
  "absent",
  "late",
  "leave",
] as const;

export type TeacherAttendanceStatus =
  (typeof TEACHER_ATTENDANCE_STATUSES)[number];

export type TeacherAttendanceSupabase = Awaited<
  ReturnType<typeof createClient>
>;

export type TeacherAttendanceRosterEntry = {
  staff_id: string;
  employee_number: string | null;
  first_name: string;
  last_name: string | null;
};

export type TeacherAttendanceRecord = {
  id: string;
  attendance_session_id: string;
  staff_id: string;
  attendance_status: TeacherAttendanceStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
};

export type TeacherAttendanceActor = {
  supabase: TeacherAttendanceSupabase;
  user: { id: string };
  roles: string[];
  canManage: boolean;
};

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function getTeacherAttendanceActor(): Promise<
  | { actor: TeacherAttendanceActor; error: null }
  | { actor: null; error: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      actor: null,
      error: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Teacher attendance profile lookup error:", profileError);
    return {
      actor: null,
      error: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      actor: null,
      error: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Teacher attendance role lookup error:", roleError);
    return {
      actor: null,
      error: failure("Unable to verify teacher attendance permissions.", 500),
    };
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });
  const canManage = roles.some(
    (role) => role === "SUPER_ADMIN" || role === "PRINCIPAL"
  );

  if (!canManage && !roles.includes("TEACHER")) {
    return {
      actor: null,
      error: failure("Teacher attendance access is not available.", 403),
    };
  }

  return {
    actor: { supabase, user, roles, canManage },
    error: null,
  };
}

export async function getOwnTeacherStaffId(
  actor: TeacherAttendanceActor
): Promise<{ staffId: string | null; error: NextResponse | null }> {
  if (!actor.roles.includes("TEACHER")) {
    return {
      staffId: null,
      error: failure("A Teacher role is required to view personal attendance.", 403),
    };
  }

  const { data: staffId, error } = await actor.supabase.rpc(
    "get_own_teacher_attendance_staff_id"
  );

  if (error) {
    console.error("Teacher attendance self identity lookup error:", error);
    return {
      staffId: null,
      error: failure("Unable to verify the Teacher staff record.", 500),
    };
  }

  if (!staffId) {
    return {
      staffId: null,
      error: failure("No Teacher staff record is linked to this account.", 403),
    };
  }

  return { staffId, error: null };
}

export async function getActiveTeacherRoster(
  actor: TeacherAttendanceActor
): Promise<
  | { roster: TeacherAttendanceRosterEntry[]; error: null }
  | { roster: null; error: NextResponse }
> {
  if (!actor.canManage) {
    return {
      roster: null,
      error: failure("Teacher attendance manager permission required.", 403),
    };
  }

  const { data, error } = await actor.supabase.rpc(
    "get_teacher_attendance_roster"
  );

  if (error) {
    console.error("Teacher attendance roster RPC error:", error);
    return {
      roster: null,
      error: failure("Unable to load the active Teacher roster.", 500),
    };
  }

  return { roster: (data || []) as TeacherAttendanceRosterEntry[], error: null };
}

export function isValidTeacherAttendanceDate(
  value: unknown
): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export function isAllowedTeacherAttendanceOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function failureResponse(error: string, status: number) {
  return failure(error, status);
}
