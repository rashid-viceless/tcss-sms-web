import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  hasGuardianStudentLink,
  hasRequiredRole,
  resolveSingleRoleCode,
  teacherHasStudentEnrollment,
  type GuardianLink,
  type StudentEnrollmentScope,
  type TeacherAssignment,
} from "@/lib/auth/authorization-rules";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type AuthorizationActor = {
  userId: string;
  email: string | null;
  fullName: string | null;
  profilePhotoUrl: string | null;
  roles: string[];
  supabase: SupabaseClient;
};

export type AuthorizationResult =
  | { actor: AuthorizationActor; response: null }
  | { actor: null; response: NextResponse };

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGuardianLink(value: unknown): value is GuardianLink {
  return (
    isRecord(value) &&
    typeof value.parent_id === "string" &&
    typeof value.student_id === "string"
  );
}

function isTeacherAssignment(value: unknown): value is TeacherAssignment {
  return (
    isRecord(value) &&
    typeof value.academic_session_id === "string" &&
    typeof value.class_id === "string" &&
    (typeof value.section_id === "string" || value.section_id === null)
  );
}

function isStudentEnrollmentScope(
  value: unknown
): value is StudentEnrollmentScope {
  return (
    isRecord(value) &&
    typeof value.student_id === "string" &&
    typeof value.academic_session_id === "string" &&
    typeof value.class_id === "string" &&
    (typeof value.section_id === "string" || value.section_id === null)
  );
}

export async function resolveAuthorizationActor(): Promise<AuthorizationResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      actor: null,
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, email, profile_photo_url, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Authorization profile lookup error:", profileError);
    return {
      actor: null,
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      actor: null,
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Authorization role lookup error:", roleError);
    return {
      actor: null,
      response: failure("Unable to verify assigned roles.", 500),
    };
  }

  if (!assignments || assignments.length !== 1) {
    return {
      actor: null,
      response: failure("Missing or multiple roles assigned.", 403),
    };
  }

  const roleData = assignments[0].roles;
  const role =
    Array.isArray(roleData)
      ? roleData.length === 1
        ? roleData[0]
        : null
      : roleData;
  const roleCode = resolveSingleRoleCode([role?.role_code]);

  if (!roleCode) {
    return {
      actor: null,
      response: failure("Assigned role details are ambiguous or missing.", 403),
    };
  }

  const roles = [roleCode];

  return {
    actor: {
      userId: user.id,
      email: profile.email,
      fullName: profile.full_name,
      profilePhotoUrl: profile.profile_photo_url,
      roles,
      supabase,
    },
    response: null,
  };
}

export function requireAnyRole(
  actor: AuthorizationActor,
  allowedRoles: readonly string[]
): NextResponse | null {
  return allowedRoles.some((role) => hasRequiredRole(actor.roles, role))
    ? null
    : failure("You do not have permission to access this resource.", 403);
}

export async function requirePermission(
  actor: AuthorizationActor,
  moduleName: string,
  permissionName: string
): Promise<NextResponse | null> {
  const { data: permitted, error } = await actor.supabase.rpc(
    "has_permission",
    {
      p_module_name: moduleName,
      p_permission_name: permissionName,
    }
  );

  if (error) {
    console.error("Authorization permission lookup error:", error);
    return failure("Unable to verify the required permission.", 500);
  }

  return permitted === true
    ? null
    : failure("You do not have permission to access this resource.", 403);
}

export async function requireParentStudentScope(
  actor: AuthorizationActor,
  studentId: string
): Promise<NextResponse | null> {
  if (!hasRequiredRole(actor.roles, "PARENT")) {
    return failure("Parent access is not available for this account.", 403);
  }

  const { data: parentRows, error: parentError } = await actor.supabase
    .from("parents")
    .select("id")
    .eq("user_id", actor.userId);

  if (parentError) {
    console.error("Parent authorization lookup error:", parentError);
    return failure("Unable to verify parent access.", 500);
  }

  if (!parentRows || parentRows.length !== 1) {
    return failure("A unique parent profile is required.", 403);
  }

  const { data: guardianRows, error: guardianError } = await actor.supabase
    .from("student_guardians")
    .select("parent_id, student_id")
    .eq("parent_id", parentRows[0].id)
    .eq("student_id", studentId);

  if (guardianError) {
    console.error("Guardian relationship lookup error:", guardianError);
    return failure("Unable to verify the guardian relationship.", 500);
  }

  const rawLinks = guardianRows || [];
  const links = rawLinks.filter(isGuardianLink);
  if (links.length !== rawLinks.length) {
    console.error("Guardian relationship metadata has an invalid shape.");
    return failure("Unable to verify the guardian relationship.", 500);
  }
  return hasGuardianStudentLink(links, parentRows[0].id, studentId)
    ? null
    : failure("You are not an authorized guardian for this student.", 403);
}

export async function requireTeacherStudentScope(
  actor: AuthorizationActor,
  studentId: string
): Promise<NextResponse | null> {
  if (!hasRequiredRole(actor.roles, "TEACHER")) {
    return failure("Teacher access is not available for this account.", 403);
  }

  const { data: staffRows, error: staffError } = await actor.supabase
    .from("staff")
    .select("id")
    .eq("user_id", actor.userId);

  if (staffError) {
    console.error("Teacher identity lookup error:", staffError);
    return failure("Unable to verify teacher access.", 500);
  }

  if (!staffRows || staffRows.length !== 1) {
    return failure("A unique teacher profile is required.", 403);
  }

  const { data: assignments, error: assignmentError } = await actor.supabase
    .from("teacher_subject_allocations")
    .select("academic_session_id, class_id, section_id")
    .eq("staff_id", staffRows[0].id);

  if (assignmentError) {
    console.error("Teacher allocation lookup error:", assignmentError);
    return failure("Unable to verify teacher allocations.", 500);
  }

  const { data: enrollments, error: enrollmentError } = await actor.supabase
    .from("student_enrollments")
    .select("student_id, academic_session_id, class_id, section_id")
    .eq("student_id", studentId);

  if (enrollmentError) {
    console.error("Student enrollment authorization lookup error:", enrollmentError);
    return failure("Unable to verify the student's class assignment.", 500);
  }

  const rawAssignments = assignments || [];
  const rawEnrollments = enrollments || [];
  const teacherAssignments = rawAssignments.filter(isTeacherAssignment);
  const studentEnrollments = rawEnrollments.filter(isStudentEnrollmentScope);
  if (
    teacherAssignments.length !== rawAssignments.length ||
    studentEnrollments.length !== rawEnrollments.length
  ) {
    console.error("Teacher authorization metadata has an invalid shape.");
    return failure("Unable to verify the student's class assignment.", 500);
  }

  return teacherHasStudentEnrollment(
    teacherAssignments,
    studentEnrollments,
    studentId
  )
    ? null
    : failure("This student is outside your assigned classes.", 403);
}
