import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register(new URL("./security-route-test-loader.mjs", import.meta.url), import.meta.url);

const fixture = await import("./security-route-test-support.mjs");
const { GET: getAttendance } = await import("../app/api/attendance/route.ts");
const { GET: getAttendanceHistory } = await import("../app/api/attendance/history/route.ts");
const { GET: getAttendanceReports } = await import("../app/api/attendance/reports/route.ts");
const { GET: getAttendanceSummary } = await import("../app/api/attendance/summary/route.ts");
const { GET: getHomework } = await import("../app/api/homework/route.ts");
const { GET: getStudentHomework } = await import("../app/api/student/homework/route.ts");
const { POST: postTeacher } = await import("../app/api/teachers/route.ts");
const { GET: getSalaryDetail } = await import("../app/api/payroll/[id]/detail/route.ts");

const {
  TEST_IDS: ids,
  configureFixture,
  getCalls,
} = fixture;

const attendanceSensitiveTables = new Set([
  "student_enrollments",
  "students",
  "attendance_sessions",
  "attendance_records",
]);

const attendanceTables = {
  academic_sessions: [
    {
      id: ids.session1,
      session_name: "2026",
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      is_active: true,
    },
  ],
  classes: [
    {
      id: ids.class1,
      academic_session_id: ids.session1,
      class_name: "Class 1",
      class_order: 1,
    },
    {
      id: ids.class2,
      academic_session_id: ids.session1,
      class_name: "Class 2",
      class_order: 2,
    },
  ],
  sections: [
    {
      id: ids.section1,
      class_id: ids.class1,
      section_name: "A",
      capacity: 30,
    },
    {
      id: ids.section2,
      class_id: ids.class1,
      section_name: "B",
      capacity: 30,
    },
  ],
  student_enrollments: [
    {
      id: "90909090-9090-4090-8090-909090909090",
      student_id: ids.student,
      roll_number: "1",
      enrollment_status: "enrolled",
      academic_session_id: ids.session1,
      class_id: ids.class1,
      section_id: ids.section1,
      enrollment_date: "2026-01-01",
    },
  ],
  students: [
    {
      id: ids.student,
      admission_number: "A-1",
      first_name: "Fixture",
      last_name: "Student",
      student_status: "active",
      photo_url: null,
    },
  ],
  attendance_sessions: [
    {
      id: ids.attendanceSession,
      academic_session_id: ids.session1,
      class_id: ids.class1,
      section_id: ids.section1,
      attendance_date: "2026-11-12",
      marking_method: "manual",
    },
  ],
  attendance_records: [
    {
      id: ids.attendanceRecord,
      attendance_session_id: ids.attendanceSession,
      student_id: ids.student,
      attendance_status: "present",
      remarks: null,
    },
  ],
};

const attendanceUrl =
  `http://localhost/api/attendance?academic_session_id=${ids.session1}` +
  `&class_id=${ids.class1}&section_id=${ids.section1}&attendance_date=2026-11-12`;

const attendanceHistoryUrl =
  `http://localhost/api/attendance/history?academic_session_id=${ids.session1}` +
  `&class_id=${ids.class1}&section_id=${ids.section1}` +
  "&date_from=2026-01-01&date_to=2026-12-01";
const attendanceReportsUrl =
  `http://localhost/api/attendance/reports?type=daily&academic_session_id=${ids.session1}` +
  `&class_id=${ids.class1}&section_id=${ids.section1}&attendance_date=2026-11-12`;
const attendanceSummaryUrl =
  `http://localhost/api/attendance/summary?academic_session_id=${ids.session1}` +
  `&class_id=${ids.class1}&section_id=${ids.section1}` +
  "&date_from=2026-01-01&date_to=2026-12-01&today=2026-11-13";

const attendanceReadRoutes = [
  { name: "history", get: getAttendanceHistory, url: attendanceHistoryUrl },
  { name: "reports", get: getAttendanceReports, url: attendanceReportsUrl },
  { name: "summary", get: getAttendanceSummary, url: attendanceSummaryUrl },
];

function makeAttendanceRequest(url = attendanceUrl) {
  return new Request(url);
}

function matchingAllocation() {
  return {
    staff_id: ids.staff,
    academic_session_id: ids.session1,
    class_id: ids.class1,
    section_id: ids.section1,
    subject_id: ids.subject1,
  };
}

function homeworkAssignment(id, allocation, status = "published") {
  return {
    id,
    academic_session_id: allocation.academic_session_id,
    class_id: allocation.class_id,
    section_id: allocation.section_id,
    subject_id: allocation.subject_id,
    title: id,
    instructions: "Fixture instructions",
    assigned_date: "2026-11-01",
    due_date: "2026-11-20",
    max_marks: 10,
    status,
    created_at: "2026-11-01T00:00:00.000Z",
  };
}

function homeworkTables(allocations, assignments) {
  return {
    teacher_subject_allocations: allocations.map((allocation) => ({
      ...allocation,
      staff_id: ids.staff,
    })),
    homework_assignments: assignments,
    academic_sessions: [
      {
        id: ids.session1,
        session_name: "2026",
        start_date: "2026-01-01",
        end_date: "2026-12-31",
        is_active: true,
      },
      {
        id: ids.session2,
        session_name: "2027",
        start_date: "2027-01-01",
        end_date: "2027-12-31",
        is_active: false,
      },
    ],
    classes: [
      { id: ids.class1, class_name: "Class 1", class_order: 1, academic_session_id: ids.session1 },
      { id: ids.class2, class_name: "Class 2", class_order: 2, academic_session_id: ids.session2 },
    ],
    sections: [
      { id: ids.section1, class_id: ids.class1, section_name: "A" },
      { id: ids.section2, class_id: ids.class2, section_name: "B" },
    ],
    subjects: [
      { id: ids.subject1, subject_name: "Math", subject_code: "MATH" },
      { id: ids.subject2, subject_name: "Science", subject_code: "SCI" },
    ],
    class_subjects: [
      { academic_session_id: ids.session1, class_id: ids.class1, subject_id: ids.subject1 },
      { academic_session_id: ids.session2, class_id: ids.class2, subject_id: ids.subject2 },
    ],
    homework_submissions: [],
  };
}

function makeTeacherRequest({ origin = "http://localhost", body = validTeacherBody } = {}) {
  return new Request("http://localhost/api/teachers", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

const validTeacherBody = {
  employee_number: "T-100",
  first_name: "Fixture",
  last_name: "Teacher",
  gender: "male",
  phone: "03001234567",
  email: "fixture.teacher@example.test",
  father_husband_name: "Fixture Parent",
  employment_type: "permanent",
  base_salary: "50000",
};

const salaryPayrollId = ids.homework1;
const salaryTables = {
  payroll: [
    {
      id: salaryPayrollId,
      staff_id: ids.staff,
      salary_month: "2026-11-01",
      basic_salary: 50000,
      allowances: 5000,
      deductions: 1000,
      net_salary: 54000,
      payroll_status: "approved",
      generated_at: "2026-11-01T00:00:00.000Z",
      salary_slip_number: "SAL-2026-11-001",
      remarks: null,
    },
  ],
  payroll_items: [
    {
      id: ids.homework2,
      payroll_id: salaryPayrollId,
      component_type: "allowance",
      component_name: "Fixture allowance",
      amount: 5000,
      source: "manual_adjustment",
      remarks: null,
      created_at: "2026-11-01T00:00:00.000Z",
    },
  ],
  salary_payments: [
    {
      id: ids.homeworkCross,
      payroll_id: salaryPayrollId,
      payment_number: "PAY-001",
      payment_date: "2026-11-01",
      amount: 10000,
      payment_method: "bank",
      transaction_reference: null,
      remarks: null,
    },
  ],
};

function makeSalaryDetailRequest(payrollId = salaryPayrollId) {
  return new Request(`http://localhost/api/payroll/${payrollId}/detail`);
}

async function json(response) {
  return response.json();
}

test("Attendance GET returns 401 for unauthenticated users", async () => {
  configureFixture({ user: null, tables: attendanceTables });

  const response = await getAttendance(makeAttendanceRequest());

  assert.equal(response.status, 401);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && attendanceSensitiveTables.has(query.table)
    ),
    false
  );
});

test("Attendance GET returns 403 for missing and inactive profiles before roster reads", async () => {
  for (const profile of [null, { is_active: false }]) {
    configureFixture({
      roles: ["TEACHER"],
      profile,
      tables: attendanceTables,
    });

    const response = await getAttendance(makeAttendanceRequest());

    assert.equal(response.status, 403);
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && attendanceSensitiveTables.has(query.table)
      ),
      false
    );
  }
});

test("Attendance GET denies parents before roster and attendance queries", async () => {
  configureFixture({ roles: ["PARENT"], tables: attendanceTables });

  const response = await getAttendance(makeAttendanceRequest());

  assert.equal(response.status, 403);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && attendanceSensitiveTables.has(query.table)
    ),
    false
  );
});

test("Attendance GET denies student and unassigned-role users before roster and attendance queries", async () => {
  for (const roles of [["STUDENT"], []]) {
    configureFixture({ roles, tables: attendanceTables });

    const response = await getAttendance(makeAttendanceRequest());

    assert.equal(response.status, 403);
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && attendanceSensitiveTables.has(query.table)
      ),
      false
    );
  }
});

test("Attendance GET retains permitted full attendance access for each manager role", async () => {
  for (const role of ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR"]) {
    configureFixture({ roles: [role], tables: attendanceTables });

    const response = await getAttendance(makeAttendanceRequest());
    const payload = await json(response);

    assert.equal(response.status, 200, role);
    assert.equal(payload.roster.length, 1, role);
    assert.equal(payload.records.length, 1, role);
    assert.ok(
      getCalls().queries.some(
        (query) => query.executed && query.table === "attendance_records"
      ),
      role
    );
  }
});

test("Attendance GET allows a teacher with an exact session, class, and section allocation", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [matchingAllocation()],
    },
  });

  const response = await getAttendance(makeAttendanceRequest());

  assert.equal(response.status, 200);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && query.table === "attendance_records"
    ),
    true
  );
});

test("Attendance GET limits teacher class and section lists to allocated scope", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [matchingAllocation()],
    },
  });

  const sessionResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}`
    )
  );
  const sessionPayload = await json(sessionResponse);

  assert.equal(sessionResponse.status, 200);
  assert.deepEqual(sessionPayload.classes.map((item) => item.id), [ids.class1]);

  const classResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class1}`
    )
  );
  const classPayload = await json(classResponse);

  assert.equal(classResponse.status, 200);
  assert.deepEqual(classPayload.sections.map((item) => item.id), [ids.section1]);
});

test("Attendance GET denies unallocated classes and sections", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [matchingAllocation()],
    },
  });

  const unallocatedClassResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class2}`
    )
  );
  assert.equal(unallocatedClassResponse.status, 403);

  const unallocatedSectionResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class1}&section_id=${ids.section2}`
    )
  );
  assert.equal(unallocatedSectionResponse.status, 403);
});

test("Attendance GET does not treat a null section allocation as access to every section", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [
        { ...matchingAllocation(), section_id: null },
      ],
    },
  });

  const classResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class1}`
    )
  );
  const classPayload = await json(classResponse);

  assert.equal(classResponse.status, 200);
  assert.deepEqual(classPayload.sections, []);

  const sectionResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class1}&section_id=${ids.section1}`
    )
  );
  assert.equal(sectionResponse.status, 403);
});

test("Attendance GET denies a session-only request when allocation belongs to another session", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [
        { ...matchingAllocation(), academic_session_id: ids.session2 },
      ],
    },
  });

  const response = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}`
    )
  );

  assert.equal(response.status, 403);
});

test("Attendance GET preserves manager access to all session classes and class sections", async () => {
  configureFixture({ roles: ["PRINCIPAL"], tables: attendanceTables });

  const sessionResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}`
    )
  );
  const sessionPayload = await json(sessionResponse);
  assert.equal(sessionResponse.status, 200);
  assert.deepEqual(
    sessionPayload.classes.map((item) => item.id).sort(),
    [ids.class1, ids.class2].sort()
  );

  const classResponse = await getAttendance(
    makeAttendanceRequest(
      `http://localhost/api/attendance?academic_session_id=${ids.session1}&class_id=${ids.class1}`
    )
  );
  const classPayload = await json(classResponse);
  assert.equal(classResponse.status, 200);
  assert.deepEqual(
    classPayload.sections.map((item) => item.id).sort(),
    [ids.section1, ids.section2].sort()
  );
});

test("Attendance GET denies teachers with a wrong session, class, section, or no allocation before roster reads", async () => {
  const wrongAllocations = [
    { ...matchingAllocation(), academic_session_id: ids.session2 },
    { ...matchingAllocation(), class_id: ids.class2 },
    { ...matchingAllocation(), section_id: ids.section2 },
    null,
  ];

  for (const allocation of wrongAllocations) {
    configureFixture({
      roles: ["TEACHER"],
      tables: {
        ...attendanceTables,
        teacher_subject_allocations: allocation ? [allocation] : [],
      },
    });

    const response = await getAttendance(makeAttendanceRequest());

    assert.equal(response.status, 403);
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && attendanceSensitiveTables.has(query.table)
      ),
      false
    );
  }
});

test("attendance history, reports and summary deny unauthenticated and inactive users before attendance reads", async () => {
  for (const route of attendanceReadRoutes) {
    for (const options of [
      { user: null, roles: ["TEACHER"] },
      { profile: null, roles: ["TEACHER"] },
      { profile: { is_active: false }, roles: ["TEACHER"] },
    ]) {
      configureFixture({ ...options, tables: attendanceTables });

      const response = await route.get(new Request(route.url));

      assert.equal(response.status, options.user === null ? 401 : 403, route.name);
      assert.equal(
        getCalls().queries.some(
          (query) => query.executed && attendanceSensitiveTables.has(query.table)
        ),
        false,
        route.name
      );
    }
  }
});

test("attendance history, reports and summary deny missing, parent, student and unsupported roles before attendance reads", async () => {
  for (const route of attendanceReadRoutes) {
    for (const roles of [[], ["PARENT"], ["STUDENT"], ["ACCOUNTANT"]]) {
      configureFixture({ roles, tables: attendanceTables });

      const response = await route.get(new Request(route.url));

      assert.equal(response.status, 403, `${route.name}: ${roles.join(",") || "missing role"}`);
      assert.equal(
        getCalls().queries.some(
          (query) => query.executed && attendanceSensitiveTables.has(query.table)
        ),
        false,
        route.name
      );
    }
  }
});

test("attendance history, reports and summary preserve manager access", async () => {
  for (const route of attendanceReadRoutes) {
    for (const role of ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR"]) {
      configureFixture({ roles: [role], tables: attendanceTables });

      const response = await route.get(new Request(route.url));

      assert.equal(response.status, 200, `${route.name}: ${role}`);
      assert.ok(
        getCalls().queries.some(
          (query) => query.executed && query.table === "attendance_sessions"
        ),
        `${route.name}: ${role}`
      );
    }
  }
});

test("attendance history, reports and summary allow teachers with an exact allocation", async () => {
  for (const route of attendanceReadRoutes) {
    configureFixture({
      roles: ["TEACHER"],
      tables: {
        ...attendanceTables,
        teacher_subject_allocations: [matchingAllocation()],
      },
    });

    const response = await route.get(new Request(route.url));

    assert.equal(response.status, 200, route.name);
    assert.ok(
      getCalls().queries.some(
        (query) => query.executed && query.table === "attendance_sessions"
      ),
      route.name
    );
  }
});

test("attendance history, reports and summary deny teacher session, class and section mismatches before attendance reads", async () => {
  const mismatchedAllocations = [
    { ...matchingAllocation(), academic_session_id: ids.session2 },
    { ...matchingAllocation(), class_id: ids.class2 },
    { ...matchingAllocation(), section_id: ids.section2 },
  ];

  for (const route of attendanceReadRoutes) {
    for (const allocation of mismatchedAllocations) {
      configureFixture({
        roles: ["TEACHER"],
        tables: {
          ...attendanceTables,
          teacher_subject_allocations: [allocation],
        },
      });

      const response = await route.get(new Request(route.url));

      assert.equal(response.status, 403, route.name);
      assert.equal(
        getCalls().queries.some(
          (query) => query.executed && attendanceSensitiveTables.has(query.table)
        ),
        false,
        route.name
      );
    }
  }
});

test("attendance history and summary deny teacher requests with omitted class or section filters", async () => {
  const routeRequests = [
    {
      name: "history without class and section",
      get: getAttendanceHistory,
      url: `http://localhost/api/attendance/history?academic_session_id=${ids.session1}`,
    },
    {
      name: "history without section",
      get: getAttendanceHistory,
      url: `http://localhost/api/attendance/history?academic_session_id=${ids.session1}&class_id=${ids.class1}`,
    },
    {
      name: "summary without class and section",
      get: getAttendanceSummary,
      url: `http://localhost/api/attendance/summary?academic_session_id=${ids.session1}&date_from=2026-01-01&date_to=2026-12-01&today=2026-11-13`,
    },
    {
      name: "summary without section",
      get: getAttendanceSummary,
      url: `http://localhost/api/attendance/summary?academic_session_id=${ids.session1}&class_id=${ids.class1}&date_from=2026-01-01&date_to=2026-12-01&today=2026-11-13`,
    },
    {
      name: "reports without class and section",
      get: getAttendanceReports,
      url: `http://localhost/api/attendance/reports?type=daily&academic_session_id=${ids.session1}&attendance_date=2026-11-12`,
    },
  ];

  for (const route of routeRequests) {
    configureFixture({
      roles: ["TEACHER"],
      tables: {
        ...attendanceTables,
        teacher_subject_allocations: [matchingAllocation()],
      },
    });

    const response = await route.get(new Request(route.url));

    assert.ok([400, 403].includes(response.status), route.name);
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && attendanceSensitiveTables.has(query.table)
      ),
      false,
      route.name
    );
  }
});

test("attendance history detail authorizes the resolved teacher session tuple before loading records", async () => {
  configureFixture({
    roles: ["TEACHER"],
    tables: {
      ...attendanceTables,
      teacher_subject_allocations: [
        { ...matchingAllocation(), class_id: ids.class2 },
      ],
    },
  });

  const response = await getAttendanceHistory(
    new Request(
      `http://localhost/api/attendance/history?attendance_session_id=${ids.attendanceSession}`
    )
  );

  assert.equal(response.status, 403);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && ["attendance_records", "students"].includes(query.table)
    ),
    false
  );
});

test("Homework GET denies unauthenticated and inactive users before assignment reads", async () => {
  for (const options of [{ user: null }, { profile: { is_active: false } }]) {
    configureFixture({
      ...options,
      roles: ["TEACHER"],
      tables: homeworkTables([], []),
    });

    const response = await getHomework(new Request("http://localhost/api/homework"));

    assert.equal(response.status, options.user === null ? 401 : 403);
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && query.table === "homework_assignments"
      ),
      false
    );
  }
});

test("Homework GET preserves manager listing access", async () => {
  const assignment = homeworkAssignment(ids.homework1, matchingAllocation());

  for (const role of ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR"]) {
    configureFixture({
      roles: [role],
      tables: homeworkTables([], [assignment]),
    });

    const response = await getHomework(new Request("http://localhost/api/homework"));
    const payload = await json(response);

    assert.equal(response.status, 200, role);
    assert.deepEqual(payload.assignments.map((item) => item.id), [ids.homework1]);
    assert.equal(
      getCalls().queries.find((query) => query.table === "homework_assignments")
        ?.orExpressions.length,
      0
    );
  }
});

test("Homework GET applies the exact allocation tuples to the assignment query when filters are omitted", async () => {
  const first = matchingAllocation();
  const second = {
    academic_session_id: ids.session2,
    class_id: ids.class2,
    section_id: ids.section2,
    subject_id: ids.subject2,
  };
  const crossTuple = {
    academic_session_id: ids.session1,
    class_id: ids.class2,
    section_id: ids.section2,
    subject_id: ids.subject1,
  };

  configureFixture({
    roles: ["TEACHER"],
    tables: homeworkTables(
      [first, second],
      [
        homeworkAssignment(ids.homework1, first),
        homeworkAssignment(ids.homework2, second),
        homeworkAssignment(ids.homeworkCross, crossTuple),
      ]
    ),
  });

  const response = await getHomework(new Request("http://localhost/api/homework"));
  const payload = await json(response);
  const assignmentQuery = getCalls().queries.find(
    (query) => query.table === "homework_assignments"
  );

  assert.equal(response.status, 200);
  assert.deepEqual(
    payload.assignments.map((item) => item.id).sort(),
    [ids.homework1, ids.homework2].sort()
  );
  assert.equal(assignmentQuery.orExpressions.length, 1);
  assert.match(assignmentQuery.orExpressions[0], new RegExp(ids.session1));
  assert.match(assignmentQuery.orExpressions[0], new RegExp(ids.class1));
  assert.match(assignmentQuery.orExpressions[0], new RegExp(ids.section1));
  assert.match(assignmentQuery.orExpressions[0], new RegExp(ids.subject1));
  assert.equal(
    assignmentQuery.filters.some((filter) => filter.operator === "in"),
    false
  );
});

test("Homework GET denies teacher filters outside the exact allocation tuple", async () => {
  const allocation = matchingAllocation();
  const unauthorizedFilters = [
    {
      session_id: ids.session2,
      class_id: ids.class1,
      section_id: ids.section1,
      subject_id: ids.subject1,
    },
    {
      session_id: ids.session1,
      class_id: ids.class2,
      section_id: ids.section1,
      subject_id: ids.subject1,
    },
    {
      session_id: ids.session1,
      class_id: ids.class1,
      section_id: ids.section2,
      subject_id: ids.subject1,
    },
    {
      session_id: ids.session1,
      class_id: ids.class1,
      section_id: ids.section1,
      subject_id: ids.subject2,
    },
  ];

  for (const filters of unauthorizedFilters) {
    configureFixture({
      roles: ["TEACHER"],
      tables: homeworkTables([allocation], []),
    });

    const response = await getHomework(
      new Request(
        `http://localhost/api/homework?${new URLSearchParams(filters)}`
      )
    );

    assert.equal(response.status, 403, JSON.stringify(filters));
    assert.equal(
      getCalls().queries.some(
        (query) => query.executed && query.table === "homework_assignments"
      ),
      false,
      JSON.stringify(filters)
    );
  }
});

test("generic Homework GET denies parents before loading assignments", async () => {
  configureFixture({
    roles: ["PARENT"],
    tables: homeworkTables([], [
      homeworkAssignment(ids.homework1, matchingAllocation()),
    ]),
  });

  const response = await getHomework(new Request("http://localhost/api/homework"));

  assert.equal(response.status, 403);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && query.table === "homework_assignments"
    ),
    false
  );
});

test("student Homework route remains separate and returns only published enrolled assignments", async () => {
  const enrollment = {
    student_id: ids.student,
    academic_session_id: ids.session1,
    class_id: ids.class1,
    section_id: ids.section1,
    enrollment_status: "enrolled",
  };
  const matching = homeworkAssignment(ids.homework1, matchingAllocation());
  const otherSection = homeworkAssignment(ids.homework2, {
    ...matchingAllocation(),
    section_id: ids.section2,
  });
  const draft = homeworkAssignment(
    ids.homeworkCross,
    matchingAllocation(),
    "draft"
  );

  configureFixture({
    roles: ["STUDENT"],
    tables: {
      ...homeworkTables([], [matching, otherSection, draft]),
      students: [
        {
          id: ids.student,
          user_id: ids.user,
          student_status: "active",
        },
      ],
      academic_sessions: [
        {
          id: ids.session1,
          session_name: "2026",
          is_active: true,
        },
      ],
      student_enrollments: [enrollment],
    },
  });

  const response = await getStudentHomework(
    new Request("http://localhost/api/student/homework")
  );
  const payload = await json(response);

  assert.equal(response.status, 200);
  assert.deepEqual(payload.assignments.map((item) => item.id), [ids.homework1]);
  const assignmentQuery = getCalls().queries.find(
    (query) => query.table === "homework_assignments"
  );
  assert.ok(
    assignmentQuery.filters.some(
      (filter) =>
        filter.operator === "eq" &&
        filter.column === "status" &&
        filter.value === "published"
    )
  );
});

test("Teacher creation POST denies unauthenticated users", async () => {
  configureFixture({ user: null });

  const response = await postTeacher(makeTeacherRequest());

  assert.equal(response.status, 401);
  assert.equal(getCalls().rpc.length, 0);
});

test("Teacher creation POST denies missing and inactive profiles before is_super_admin RPC", async () => {
  for (const profile of [null, { is_active: false }]) {
    configureFixture({ profile });

    const response = await postTeacher(makeTeacherRequest());

    assert.equal(response.status, 403);
    assert.equal(
      getCalls().rpc.some((call) => call.name === "is_super_admin"),
      false
    );
    assert.equal(getCalls().invites.length, 0);
  }
});

test("Teacher creation POST rejects invalid origins before authentication", async () => {
  configureFixture({});

  const response = await postTeacher(
    makeTeacherRequest({ origin: "https://attacker.example" })
  );

  assert.equal(response.status, 403);
  assert.equal(getCalls().auth.length, 0);
  assert.equal(getCalls().rpc.length, 0);
});

test("Teacher creation POST preserves active Super Admin authorization and registration", async () => {
  configureFixture({
    rpcData: { is_super_admin: true },
  });

  const response = await postTeacher(makeTeacherRequest());
  const payload = await json(response);

  assert.equal(response.status, 201);
  assert.equal(payload.staff_id, ids.teacherStaff);
  assert.deepEqual(
    getCalls().rpc.map((call) => call.name),
    [
      "is_super_admin",
      "check_teacher_registration_rate_limit",
      "register_teacher_staff",
    ]
  );
  assert.equal(getCalls().invites.length, 1);
  assert.ok(
    getCalls().queries.some(
      (query) => query.clientKind === "admin" && query.table === "staff"
    )
  );
});

test("Teacher creation POST preserves rate limiting and body validation", async () => {
  configureFixture({
    rpcData: {
      is_super_admin: true,
      check_teacher_registration_rate_limit: false,
    },
  });

  const rateLimited = await postTeacher(makeTeacherRequest());

  assert.equal(rateLimited.status, 429);
  assert.equal(getCalls().invites.length, 0);

  configureFixture({ rpcData: { is_super_admin: true } });
  const invalidBody = await postTeacher(makeTeacherRequest({ body: {} }));

  assert.equal(invalidBody.status, 400);
  assert.deepEqual(
    getCalls().rpc.map((call) => call.name),
    ["is_super_admin", "check_teacher_registration_rate_limit"]
  );
  assert.equal(getCalls().invites.length, 0);
});

test("Teacher salary detail only loads the teacher's own payroll", async () => {
  configureFixture({
    roles: ["TEACHER"],
    rpcData: { get_own_teacher_attendance_staff_id: ids.staff },
    tables: salaryTables,
  });

  const response = await getSalaryDetail(makeSalaryDetailRequest(), {
    params: Promise.resolve({ id: salaryPayrollId }),
  });
  const payload = await json(response);
  const payrollQuery = getCalls().queries.find((query) => query.table === "payroll");

  assert.equal(response.status, 200);
  assert.equal(payload.payroll.staff_id, ids.staff);
  assert.ok(
    payrollQuery.filters.some(
      (filter) =>
        filter.operator === "eq" &&
        filter.column === "id" &&
        filter.value === salaryPayrollId
    )
  );
  assert.ok(
    payrollQuery.filters.some(
      (filter) =>
        filter.operator === "eq" &&
        filter.column === "staff_id" &&
        filter.value === ids.staff
    )
  );
  assert.ok(getCalls().queries.some((query) => query.executed && query.table === "payroll_items"));
  assert.ok(getCalls().queries.some((query) => query.executed && query.table === "salary_payments"));
});

test("Teacher salary detail returns not found for another employee without loading items or payments", async () => {
  configureFixture({
    roles: ["TEACHER"],
    rpcData: { get_own_teacher_attendance_staff_id: ids.staff },
    tables: {
      ...salaryTables,
      payroll: [{ ...salaryTables.payroll[0], staff_id: ids.teacherStaff }],
    },
  });

  const response = await getSalaryDetail(makeSalaryDetailRequest(), {
    params: Promise.resolve({ id: salaryPayrollId }),
  });
  const payload = await json(response);

  assert.equal(response.status, 404);
  assert.equal(payload.error, "Salary record not found.");
  assert.equal(
    getCalls().queries.some(
      (query) =>
        query.executed &&
        ["payroll_items", "salary_payments"].includes(query.table)
    ),
    false
  );
});

test("Missing teacher payroll returns not found without loading related salary data", async () => {
  configureFixture({
    roles: ["TEACHER"],
    rpcData: { get_own_teacher_attendance_staff_id: ids.staff },
    tables: { ...salaryTables, payroll: [] },
  });

  const response = await getSalaryDetail(makeSalaryDetailRequest(), {
    params: Promise.resolve({ id: salaryPayrollId }),
  });

  assert.equal(response.status, 404);
  assert.equal(
    getCalls().queries.some(
      (query) =>
        query.executed &&
        ["payroll_items", "salary_payments"].includes(query.table)
    ),
    false
  );
});

test("Salary detail denies unauthenticated and inactive users before payroll reads", async () => {
  for (const options of [
    { user: null, roles: ["TEACHER"] },
    { profile: null, roles: ["TEACHER"] },
    { profile: { is_active: false }, roles: ["TEACHER"] },
  ]) {
    configureFixture({ ...options, tables: salaryTables });

    const response = await getSalaryDetail(makeSalaryDetailRequest(), {
      params: Promise.resolve({ id: salaryPayrollId }),
    });

    assert.equal(response.status, options.user === null ? 401 : 403);
    assert.equal(
      getCalls().queries.some(
        (query) =>
          query.executed &&
          ["payroll", "payroll_items", "salary_payments"].includes(query.table)
      ),
      false
    );
  }
});

test("Salary detail preserves manager access", async () => {
  for (const role of ["SUPER_ADMIN", "ACCOUNTANT", "DIRECTOR"]) {
    configureFixture({ roles: [role], tables: salaryTables });

    const response = await getSalaryDetail(makeSalaryDetailRequest(), {
      params: Promise.resolve({ id: salaryPayrollId }),
    });
    const payload = await json(response);

    assert.equal(response.status, 200, role);
    assert.equal(payload.payroll.id, salaryPayrollId, role);
    assert.ok(getCalls().queries.some((query) => query.executed && query.table === "payroll_items"), role);
    assert.ok(getCalls().queries.some((query) => query.executed && query.table === "salary_payments"), role);
  }

  configureFixture({ roles: ["PRINCIPAL"], tables: salaryTables });
  const principalResponse = await getSalaryDetail(makeSalaryDetailRequest(), {
    params: Promise.resolve({ id: salaryPayrollId }),
  });
  assert.equal(principalResponse.status, 403);
  assert.equal(
    getCalls().queries.some(
      (query) => query.executed && ["payroll", "payroll_items", "salary_payments"].includes(query.table)
    ),
    false
  );
});
