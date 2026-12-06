export type TeacherAssignment = {
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
};

export type StudentEnrollmentScope = {
  student_id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
};

export type GuardianLink = {
  parent_id: string;
  student_id: string;
};

export function hasRequiredRole(
  assignedRoles: readonly string[],
  requiredRole: string
): boolean {
  return assignedRoles.includes(requiredRole);
}

export function resolveSingleRoleCode(
  roleCodes: readonly (string | null | undefined)[]
): string | null {
  if (roleCodes.length !== 1) return null;

  const [roleCode] = roleCodes;
  return typeof roleCode === "string" && roleCode.trim()
    ? roleCode
    : null;
}

export function hasGuardianStudentLink(
  links: readonly GuardianLink[],
  parentId: string,
  studentId: string
): boolean {
  return links.some(
    (link) => link.parent_id === parentId && link.student_id === studentId
  );
}

export function teacherHasStudentEnrollment(
  assignments: readonly TeacherAssignment[],
  enrollments: readonly StudentEnrollmentScope[],
  studentId: string
): boolean {
  return enrollments.some(
    (enrollment) =>
      enrollment.student_id === studentId &&
      assignments.some(
        (assignment) =>
          assignment.academic_session_id === enrollment.academic_session_id &&
          assignment.class_id === enrollment.class_id &&
          assignment.section_id === enrollment.section_id
      )
  );
}
