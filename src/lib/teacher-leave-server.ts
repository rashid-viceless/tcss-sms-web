import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type TeacherLeaveSupabase = Awaited<
  ReturnType<typeof createClient>
>;

export type TeacherLeaveActor = {
  supabase: TeacherLeaveSupabase;
  userId: string;
  profileId: string;
  roles: string[];
  canManage: boolean;
  canViewAll: boolean;
};

export type TeacherLeaveStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

export const TEACHER_LEAVE_STATUSES: TeacherLeaveStatus[] = [
  "pending",
  "approved",
  "rejected",
  "cancelled",
];

export const TEACHER_LEAVE_MANAGER_ROLES = [
  "SUPER_ADMIN",
  "HR_MANAGER",
  "PRINCIPAL",
];

export const TEACHER_LEAVE_VIEW_ROLES = [
  "SUPER_ADMIN",
  "HR_MANAGER",
  "PRINCIPAL",
  "DIRECTOR",
];

export async function getTeacherLeaveActor(): Promise<{
  actor: TeacherLeaveActor | null;
  error: NextResponse | null;
}> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      actor: null,
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !profile ||
    profile.is_active !== true
  ) {
    return {
      actor: null,
      error: NextResponse.json(
        { error: "Your account is inactive or unavailable." },
        { status: 403 }
      ),
    };
  }

  const { data: roleRows, error: rolesError } = await supabase
    .from("user_roles")
    .select("roles!inner(role_code)")
    .eq("user_id", user.id);

  if (rolesError) {
    return {
      actor: null,
      error: NextResponse.json(
        { error: "Unable to verify account permissions." },
        { status: 500 }
      ),
    };
  }

  // Explicitly type the Supabase relationship result.
  // This avoids TypeScript inferring the relationship as never.
  type RoleRelation = {
    role_code: string | null;
  };

  type UserRoleRow = {
    roles: RoleRelation | RoleRelation[] | null;
  };

  const typedRoleRows = (roleRows ?? []) as unknown as UserRoleRow[];

  const roles = typedRoleRows
    .map((row) => {
      const relation = row.roles;

      if (Array.isArray(relation)) {
        return relation[0]?.role_code;
      }

      return relation?.role_code;
    })
    .filter(
      (role): role is string =>
        typeof role === "string" && role.length > 0
    );

  const canManage = roles.some((role) =>
    TEACHER_LEAVE_MANAGER_ROLES.includes(role)
  );

  const canViewAll = roles.some((role) =>
    TEACHER_LEAVE_VIEW_ROLES.includes(role)
  );

  const isTeacher = roles.includes("TEACHER");

  if (!canViewAll && !isTeacher) {
    return {
      actor: null,
      error: NextResponse.json(
        {
          error:
            "You do not have permission to access Teacher Leave Management.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    actor: {
      supabase,
      userId: user.id,
      profileId: profile.id,
      roles,
      canManage,
      canViewAll,
    },
    error: null,
  };
}

export async function getOwnTeacherStaffId(
  actor: TeacherLeaveActor
): Promise<{
  staffId: string | null;
  error: NextResponse | null;
}> {
  if (!actor.roles.includes("TEACHER")) {
    return {
      staffId: null,
      error: NextResponse.json(
        { error: "Teacher account required." },
        { status: 403 }
      ),
    };
  }

  const { data, error } = await actor.supabase.rpc(
    "get_own_teacher_attendance_staff_id"
  );

  if (error || !data) {
    return {
      staffId: null,
      error: NextResponse.json(
        {
          error:
            error?.message ??
            "Your Teacher staff record could not be verified.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    staffId: data as string,
    error: null,
  };
}

export function isValidTeacherLeaveStatus(
  value: unknown
): value is TeacherLeaveStatus {
  return (
    typeof value === "string" &&
    TEACHER_LEAVE_STATUSES.includes(
      value as TeacherLeaveStatus
    )
  );
}

export function isValidTeacherLeaveDate(
  value: unknown
): value is string {
  if (typeof value !== "string") {
    return false;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function isValidTeacherLeaveDecision(
  value: unknown
): value is "approved" | "rejected" {
  return value === "approved" || value === "rejected";
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export function failureResponse(
  message: string,
  status = 400
) {
  return NextResponse.json(
    { error: message },
    { status }
  );
}