import assert from "node:assert/strict";
import test from "node:test";
import {
  hasActiveProfile,
  isManagerRole,
  teacherAttendanceAllocationMatches,
  teacherHomeworkAllocationMatches,
} from "./security-access.ts";

test("manager roles are recognized for administrative attendance and homework access", () => {
  assert.equal(isManagerRole("SUPER_ADMIN"), true);
  assert.equal(isManagerRole("PRINCIPAL"), true);
  assert.equal(isManagerRole("DIRECTOR"), true);
  assert.equal(isManagerRole("TEACHER"), false);
});

test("attendance allocation matching requires the full session, class, and section tuple", () => {
  const allocations = [
    {
      academic_session_id: "session-1",
      class_id: "class-1",
      section_id: "section-1",
    },
  ];

  assert.equal(
    teacherAttendanceAllocationMatches(allocations, "session-1", "class-1", "section-1"),
    true
  );
  assert.equal(
    teacherAttendanceAllocationMatches(allocations, "session-1", "class-1", "section-2"),
    false
  );
  assert.equal(
    teacherAttendanceAllocationMatches(allocations, "session-2", "class-1", "section-1"),
    false
  );
});

test("homework allocation matching requires the complete subject scope", () => {
  const allocations = [
    {
      academic_session_id: "session-1",
      class_id: "class-1",
      section_id: "section-1",
      subject_id: "subject-1",
    },
  ];

  assert.equal(
    teacherHomeworkAllocationMatches(allocations, {
      sessionId: "session-1",
      classId: "class-1",
      sectionId: "section-1",
      subjectId: "subject-1",
    }),
    true
  );
  assert.equal(
    teacherHomeworkAllocationMatches(allocations, {
      sessionId: "session-1",
      classId: "class-2",
      sectionId: "section-1",
      subjectId: "subject-1",
    }),
    false
  );
  assert.equal(
    teacherHomeworkAllocationMatches(allocations, {
      sessionId: "session-1",
      classId: "class-1",
      sectionId: "section-1",
      subjectId: "subject-2",
    }),
    false
  );
});

test("inactive profiles are rejected before privileged creation checks", () => {
  assert.equal(hasActiveProfile({ is_active: false }), false);
  assert.equal(hasActiveProfile({ is_active: true }), true);
  assert.equal(hasActiveProfile(null), false);
  assert.equal(hasActiveProfile({}), false);
});
