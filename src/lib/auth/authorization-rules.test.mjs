import test from "node:test";
import assert from "node:assert/strict";
import {
  hasGuardianStudentLink,
  hasRequiredRole,
  resolveSingleRoleCode,
  teacherHasStudentEnrollment,
} from "./authorization-rules.ts";

test("unknown or unassigned roles do not satisfy a role check", () => {
  assert.equal(hasRequiredRole(["TEACHER"], "PARENT"), false);
  assert.equal(hasRequiredRole([], "SUPER_ADMIN"), false);
  assert.equal(hasRequiredRole(["SUPER_ADMIN"], "SUPER_ADMIN"), true);
});

test("role resolution rejects missing and ambiguous role assignments", () => {
  assert.equal(resolveSingleRoleCode([]), null);
  assert.equal(resolveSingleRoleCode(["TEACHER", "SUPER_ADMIN"]), null);
  assert.equal(resolveSingleRoleCode([null]), null);
  assert.equal(resolveSingleRoleCode([""]), null);
  assert.equal(resolveSingleRoleCode(["TEACHER"]), "TEACHER");
});

test("guardian authorization requires the exact parent-student link", () => {
  const links = [{ parent_id: "parent-1", student_id: "student-1" }];

  assert.equal(hasGuardianStudentLink(links, "parent-1", "student-1"), true);
  assert.equal(hasGuardianStudentLink(links, "parent-1", "student-2"), false);
  assert.equal(hasGuardianStudentLink(links, "parent-2", "student-1"), false);
});

test("teacher authorization requires the student's enrollment in an allocated class", () => {
  const assignments = [
    {
      academic_session_id: "session-1",
      class_id: "class-1",
      section_id: "section-1",
    },
  ];
  const enrollments = [
    {
      student_id: "student-1",
      academic_session_id: "session-1",
      class_id: "class-1",
      section_id: "section-1",
    },
    {
      student_id: "student-2",
      academic_session_id: "session-1",
      class_id: "class-2",
      section_id: "section-2",
    },
  ];

  assert.equal(
    teacherHasStudentEnrollment(assignments, enrollments, "student-1"),
    true
  );
  assert.equal(
    teacherHasStudentEnrollment(assignments, enrollments, "student-2"),
    false
  );
  assert.equal(
    teacherHasStudentEnrollment(assignments, enrollments, "student-3"),
    false
  );
});
