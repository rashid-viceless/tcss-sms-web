export function hasActiveProfile(
  profile: { is_active?: boolean | null } | null | undefined
): boolean {
  return profile?.is_active === true;
}

export function isManagerRole(role: string | null | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "DIRECTOR";
}

export function teacherAttendanceAllocationMatches(
  allocations: Array<{
    academic_session_id?: string | null;
    class_id?: string | null;
    section_id?: string | null;
  }> | null | undefined,
  sessionId: string | null,
  classId: string | null,
  sectionId: string | null
): boolean {
  if (!allocations || allocations.length === 0) {
    return false;
  }

  return allocations.some(
    (allocation) =>
      (!sessionId || allocation.academic_session_id === sessionId) &&
      (!classId || allocation.class_id === classId) &&
      (!sectionId || allocation.section_id === sectionId)
  );
}

export function teacherHomeworkAllocationMatches(
  allocations: Array<{
    academic_session_id?: string | null;
    class_id?: string | null;
    section_id?: string | null;
    subject_id?: string | null;
  }> | null | undefined,
  filters?: {
    sessionId?: string | null;
    classId?: string | null;
    sectionId?: string | null;
    subjectId?: string | null;
  }
): boolean {
  if (!allocations || allocations.length === 0) {
    return false;
  }

  return allocations.some(
    (allocation) =>
      (!filters?.sessionId || allocation.academic_session_id === filters.sessionId) &&
      (!filters?.classId || allocation.class_id === filters.classId) &&
      (!filters?.sectionId || allocation.section_id === filters.sectionId) &&
      (!filters?.subjectId || allocation.subject_id === filters.subjectId)
  );
}
