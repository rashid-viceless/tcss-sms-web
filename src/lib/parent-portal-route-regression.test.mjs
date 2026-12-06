import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register(new URL("./security-route-test-loader.mjs", import.meta.url), import.meta.url);

const fixture = await import("./security-route-test-support.mjs");
const { GET: getParentPortal } = await import("../app/api/parent/route.ts");
const { GET: getParentData } = await import("../app/api/parent/data/route.ts");
const { GET: getParentNotifications } = await import("../app/api/parent/notifications/route.ts");

const { TEST_IDS: ids, configureFixture, getCalls } = fixture;
const parentId = "abababab-abab-4bab-8bab-abababababab";
const secondParentId = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const linkedStudentId = ids.student;
const secondStudentId = "dededede-dede-4ede-8ede-dededededede";
const otherFamilyStudentId = "efefefef-efef-4fef-8fef-efefefefefef";
const sensitiveTables = new Set([
  "students",
  "student_enrollments",
  "attendance_records",
  "attendance_sessions",
  "homework_assignments",
  "homework_submissions",
  "daily_diaries",
  "class_timetable",
  "examinations",
  "exam_subjects",
  "exam_results",
  "fee_invoices",
  "fee_payments",
]);

function parentTables({
  parents = [{ id: parentId, user_id: ids.user, primary_phone: "555-0100" }],
  guardians = [{ parent_id: parentId, student_id: linkedStudentId }],
  students = [
    {
      id: linkedStudentId,
      admission_number: "A-001",
      first_name: "Linked",
      last_name: "Child",
      photo_url: null,
      student_status: "active",
    },
  ],
} = {}) {
  return {
    parents,
    student_guardians: guardians,
    students,
  };
}

function configureParent(options = {}) {
  configureFixture({
    roles: ["PARENT"],
    tables: parentTables(),
    ...options,
  });
}

function childDataUrl(studentId = linkedStudentId, module = "profile") {
  return `http://localhost/api/parent/data?student_id=${studentId}&module=${module}`;
}

function sensitiveQueries() {
  return getCalls().queries.filter((query) => query.executed && sensitiveTables.has(query.table));
}

test("unauthenticated requests cannot open the parent portal or child data", async () => {
  configureParent({ user: null });
  const portal = await getParentPortal();
  const data = await getParentData(new Request(childDataUrl()));
  assert.equal(portal.status, 401);
  assert.equal(data.status, 401);
});

test("inactive parent profiles are denied before parent or child lookups", async () => {
  configureParent({ profile: { is_active: false } });
  const response = await getParentData(new Request(childDataUrl()));
  assert.equal(response.status, 403);
  assert.equal(getCalls().queries.some((query) => query.executed && query.table === "parents"), false);
  assert.deepEqual(sensitiveQueries(), []);
});

test("non-parent roles cannot access parent resources", async () => {
  configureParent({ roles: ["TEACHER"] });
  const response = await getParentData(new Request(childDataUrl()));
  assert.equal(response.status, 403);
  assert.equal(getCalls().queries.some((query) => query.executed && query.table === "parents"), false);
  assert.deepEqual(sensitiveQueries(), []);
});

test("a linked child and its student photo are returned after the guardian link is verified", async () => {
  const photoUrl = "https://storage.example/student-photo.png";
  configureParent({
    tables: parentTables({
      students: [{
        id: linkedStudentId,
        admission_number: "A-001",
        first_name: "Linked",
        last_name: "Child",
        photo_url: photoUrl,
        student_status: "active",
      }],
    }),
  });
  const response = await getParentData(new Request(childDataUrl()));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.data.student.id, linkedStudentId);
  assert.equal(result.data.student.photo_url, photoUrl);
  const guardianCheck = getCalls().queries.find(
    (query) => query.table === "student_guardians" && query.executed
  );
  assert.deepEqual(guardianCheck.filters, [
    { operator: "eq", column: "parent_id", value: parentId },
    { operator: "eq", column: "student_id", value: linkedStudentId },
  ]);
});

test("results fail closed without an authoritative publication workflow", async () => {
  configureParent();
  const response = await getParentData(new Request(childDataUrl(linkedStudentId, "results")));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /no verified result-publication status/i);
  assert.equal(
    getCalls().queries.some((query) => query.executed && query.table === "exam_results"),
    false
  );
  assert.equal(
    getCalls().queries.some((query) => query.executed && query.table === "examinations"),
    false
  );
});

test("attendance filters remain inside the child's exact enrollment tuple", async () => {
  configureParent({
    tables: {
      ...parentTables(),
      student_enrollments: [
        {
          student_id: linkedStudentId,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          enrollment_status: "enrolled",
          roll_number: "7",
          enrollment_date: "2026-08-01",
        },
      ],
      academic_sessions: [{ id: ids.session1, session_name: "2026-2027", is_active: true }],
      classes: [{ id: ids.class1, class_name: "Class 1" }],
      sections: [{ id: ids.section1, section_name: "A" }],
      attendance_records: [
        {
          id: ids.attendanceRecord,
          student_id: linkedStudentId,
          attendance_session_id: ids.attendanceSession,
          attendance_status: "present",
          created_at: "2026-11-15T08:00:00.000Z",
        },
        {
          id: ids.homeworkCross,
          student_id: linkedStudentId,
          attendance_session_id: ids.homework1,
          attendance_status: "absent",
          created_at: "2026-11-16T08:00:00.000Z",
        },
      ],
      attendance_sessions: [
        {
          id: ids.attendanceSession,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          attendance_date: "2026-11-15",
        },
        {
          id: ids.homework1,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section2,
          attendance_date: "2026-11-16",
        },
      ],
    },
  });
  const url = `${childDataUrl(linkedStudentId, "attendance")}&month=2026-11&academic_session_id=${ids.session1}`;
  const response = await getParentData(new Request(url));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result.data.attendance.map((record) => record.id), [ids.attendanceRecord]);
  assert.equal(result.data.total, 1);
  assert.equal(result.data.page_size, 1);
  assert.deepEqual(result.data.summary, { present: 1 });
});

test("homework remains visible when parent submission-read policy is unavailable", async () => {
  configureParent({
    tables: {
      ...parentTables(),
      student_enrollments: [
        {
          student_id: linkedStudentId,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          enrollment_status: "enrolled",
          roll_number: "7",
          enrollment_date: "2026-08-01",
        },
      ],
      homework_assignments: [
        {
          id: ids.homework1,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          subject_id: ids.subject1,
          title: "Read chapter one",
          instructions: "Read the assigned chapter.",
          assigned_date: "2026-11-10",
          due_date: "2026-11-20",
          max_marks: 10,
          status: "published",
          created_at: "2026-11-10T00:00:00.000Z",
        },
      ],
      subjects: [{ id: ids.subject1, subject_name: "English", subject_code: "ENG" }],
    },
    queryErrors: { homework_submissions: { code: "42501" } },
  });
  const response = await getParentData(
    new Request(childDataUrl(linkedStudentId, "homework"))
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.data.submission_status_available, false);
  assert.equal(result.data.assignments[0].submission, null);
});

test("examination schedules do not leak cross-session class combinations", async () => {
  const secondSession = ids.session2;
  configureParent({
    tables: {
      ...parentTables(),
      student_enrollments: [
        {
          student_id: linkedStudentId,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          enrollment_status: "enrolled",
          roll_number: "7",
          enrollment_date: "2026-08-01",
        },
        {
          student_id: linkedStudentId,
          academic_session_id: secondSession,
          class_id: ids.class2,
          section_id: ids.section2,
          enrollment_status: "promoted",
          roll_number: "8",
          enrollment_date: "2025-08-01",
        },
      ],
      examinations: [
        {
          id: ids.homework1,
          exam_name: "Class 1 exam",
          academic_session_id: ids.session1,
          class_id: ids.class1,
          start_date: "2026-11-20",
          exam_status: "scheduled",
        },
        {
          id: ids.homework2,
          exam_name: "Unlinked cross-pair exam",
          academic_session_id: ids.session1,
          class_id: ids.class2,
          start_date: "2026-11-21",
          exam_status: "scheduled",
        },
      ],
      exam_subjects: [
        {
          id: ids.attendanceRecord,
          examination_id: ids.homework1,
          subject_id: ids.subject1,
          exam_date: "2026-11-20",
          start_time: "09:00",
          end_time: "10:00",
        },
        {
          id: ids.homeworkCross,
          examination_id: ids.homework2,
          subject_id: ids.subject2,
          exam_date: "2026-11-21",
          start_time: "09:00",
          end_time: "10:00",
        },
      ],
      subjects: [
        { id: ids.subject1, subject_name: "English", subject_code: "ENG" },
        { id: ids.subject2, subject_name: "Math", subject_code: "MATH" },
      ],
    },
  });
  const response = await getParentData(
    new Request(childDataUrl(linkedStudentId, "examinations"))
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(
    result.data.map((item) => item.examination.exam_name),
    ["Class 1 exam"]
  );
});

test("invalid attendance filters are rejected before attendance records are read", async () => {
  configureParent();
  const response = await getParentData(
    new Request(`${childDataUrl(linkedStudentId, "attendance")}&month=2026-13`)
  );
  assert.equal(response.status, 400);
  assert.equal(
    getCalls().queries.some((query) => query.executed && query.table === "attendance_records"),
    false
  );
});

test("daily diary results are filtered to the selected month and linked enrollment", async () => {
  configureParent({
    tables: {
      ...parentTables(),
      student_enrollments: [
        {
          student_id: linkedStudentId,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          section_id: ids.section1,
          enrollment_status: "enrolled",
          roll_number: "7",
          enrollment_date: "2026-08-01",
        },
      ],
      academic_sessions: [{ id: ids.session1, session_name: "2026-2027", is_active: true }],
      classes: [{ id: ids.class1, class_name: "Class 1" }],
      sections: [{ id: ids.section1, section_name: "A" }],
      daily_diaries: [
        {
          id: ids.attendanceRecord,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          diary_date: "2026-11-12",
          diary_text: "Actual class diary content",
        },
        {
          id: ids.homework1,
          academic_session_id: ids.session1,
          class_id: ids.class1,
          diary_date: "2026-10-12",
          diary_text: "Outside the selected month",
        },
      ],
    },
  });
  const response = await getParentData(
    new Request(`${childDataUrl(linkedStudentId, "diary")}&month=2026-11`)
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result.data.map((entry) => entry.diary_date), ["2026-11-12"]);
  assert.equal(result.data[0].diary_text, "Actual class diary content");

  const diaryQuery = getCalls().queries.find(
    (query) => query.table === "daily_diaries" && query.executed
  );
  assert.ok(diaryQuery.filters.some(
    (filter) => filter.operator === "gte" && filter.column === "diary_date" && filter.value === "2026-11-01"
  ));
  assert.ok(diaryQuery.filters.some(
    (filter) => filter.operator === "lt" && filter.column === "diary_date" && filter.value === "2026-12-01"
  ));
  assert.ok(diaryQuery.filters.some(
    (filter) => filter.operator === "in" && filter.column === "academic_session_id"
  ));
});

test("an unlinked child is denied before child records are queried", async () => {
  configureParent();
  const response = await getParentData(new Request(childDataUrl(secondStudentId, "attendance")));
  assert.equal(response.status, 403);
  assert.deepEqual(sensitiveQueries(), []);
});

test("the parent can see multiple linked children without family-wide access", async () => {
  configureParent({
    tables: parentTables({
      guardians: [
        { parent_id: parentId, student_id: linkedStudentId },
        { parent_id: parentId, student_id: secondStudentId },
      ],
      students: [
        {
          id: linkedStudentId,
          admission_number: "A-001",
          first_name: "First",
          last_name: "Child",
          student_status: "active",
        },
        {
          id: secondStudentId,
          admission_number: "A-002",
          first_name: "Second",
          last_name: "Child",
          student_status: "active",
        },
      ],
    }),
  });
  const response = await getParentPortal();
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result.children.map((child) => child.id), [linkedStudentId, secondStudentId]);
});

test("duplicate parent records are rejected instead of choosing one", async () => {
  configureParent({
    tables: parentTables({
      parents: [
        { id: parentId, user_id: ids.user },
        { id: secondParentId, user_id: ids.user },
      ],
    }),
  });
  const response = await getParentPortal();
  assert.equal(response.status, 403);
  assert.equal(getCalls().queries.some((query) => query.executed && query.table === "student_guardians"), false);
  assert.deepEqual(sensitiveQueries(), []);
});

test("a child sharing a family identifier is not accessible without the exact guardian link", async () => {
  configureParent({
    tables: {
      ...parentTables(),
      students: [
        ...parentTables().students,
        {
          id: otherFamilyStudentId,
          family_id: "same-family",
          admission_number: "A-OTHER",
          first_name: "Other",
          last_name: "Family",
          student_status: "active",
        },
      ],
    },
  });
  const response = await getParentData(new Request(childDataUrl(otherFamilyStudentId, "fees")));
  assert.equal(response.status, 403);
  assert.deepEqual(sensitiveQueries(), []);
  assert.equal(
    getCalls().queries.some((query) => query.filters.some((filter) => filter.column === "family_id")),
    false
  );
});

test("attendance, homework, results and fees all deny unlinked student access", async () => {
  for (const moduleName of ["attendance", "homework", "results", "fees"]) {
    configureParent();
    const response = await getParentData(new Request(childDataUrl(secondStudentId, moduleName)));
    assert.equal(response.status, 403, `${moduleName} must reject the unlinked child`);
    assert.deepEqual(sensitiveQueries(), [], `${moduleName} must not query sensitive student records`);
  }
});

test("fee history is filtered to the linked student and uses invoice-linked payment receipts", async () => {
  const secondStudentInvoiceId = "21212121-2121-4212-8212-212121212121";
  const invoiceId = ids.attendanceRecord;
  const paymentId = ids.homework1;
  configureParent({
    tables: {
      ...parentTables({
        guardians: [
          { parent_id: parentId, student_id: linkedStudentId },
          { parent_id: parentId, student_id: secondStudentId },
        ],
        students: [
          ...parentTables().students,
          {
            id: secondStudentId,
            admission_number: "A-002",
            first_name: "Another",
            last_name: "Child",
            student_status: "active",
          },
        ],
      }),
      fee_invoices: [
        {
          id: invoiceId,
          invoice_number: "INV-001",
          student_id: linkedStudentId,
          category_id: ids.subject1,
          issue_date: "2026-11-01",
          due_date: "2026-11-10",
          billing_month: "2026-11-01",
          billing_period: "November 2026",
          subtotal: "1200.00",
          discount_amount: "0.00",
          total_amount: "1200.00",
          paid_amount: "1200.00",
          balance_due: "0.00",
          status: "paid",
          created_at: "2026-11-01T00:00:00.000Z",
        },
        {
          id: secondStudentInvoiceId,
          invoice_number: "INV-002",
          student_id: secondStudentId,
          category_id: ids.subject2,
          issue_date: "2026-11-01",
          due_date: "2026-11-10",
          billing_month: "2026-11-01",
          billing_period: "November 2026",
          subtotal: "900.00",
          discount_amount: "0.00",
          total_amount: "900.00",
          paid_amount: "0.00",
          balance_due: "900.00",
          status: "unpaid",
          created_at: "2026-11-01T00:00:00.000Z",
        },
      ],
      fee_categories: [
        { id: ids.subject1, name: "Tuition" },
        { id: ids.subject2, name: "Other child's fee" },
      ],
      fee_payments: [
        {
          id: paymentId,
          student_id: linkedStudentId,
          invoice_id: invoiceId,
          category_id: ids.subject1,
          receipt_number: "TCSS-REC-1000",
          payment_date: "2026-11-05",
          amount_paid: "1200.00",
          payment_method: "cash",
          transaction_reference: null,
          remarks: "Received at school",
        },
        {
          id: ids.homeworkCross,
          student_id: secondStudentId,
          invoice_id: secondStudentInvoiceId,
          category_id: ids.subject2,
          receipt_number: "TCSS-REC-1001",
          payment_date: "2026-11-06",
          amount_paid: "900.00",
          payment_method: "bank_transfer",
          transaction_reference: null,
          remarks: null,
        },
      ],
    },
  });

  const response = await getParentData(new Request(childDataUrl(linkedStudentId, "fees")));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.data.billed, "1200.00");
  assert.equal(result.data.paid, "1200.00");
  assert.equal(result.data.balance, "0.00");
  assert.deepEqual(result.data.invoices.map((invoice) => invoice.invoice_number), ["INV-001"]);
  assert.equal(result.data.invoices[0].amount_paid, "1200.00");
  assert.equal(result.data.invoices[0].items[0].description, "Tuition");
  assert.deepEqual(result.data.payments[0].allocations, [
    { invoice_number: "INV-001", allocated_amount: "1200.00" },
  ]);
  assert.equal(result.data.payments[0].receipt.receipt_number, "TCSS-REC-1000");

  const invoiceQuery = getCalls().queries.find((query) => query.table === "fee_invoices" && query.executed);
  const paymentQuery = getCalls().queries.find((query) => query.table === "fee_payments" && query.executed);
  const categoriesQuery = getCalls().queries.find((query) => query.table === "fee_categories" && query.executed);
  assert.ok(invoiceQuery.filters.some((filter) => filter.operator === "eq" && filter.column === "student_id" && filter.value === linkedStudentId));
  assert.ok(paymentQuery.filters.some((filter) => filter.operator === "eq" && filter.column === "student_id" && filter.value === linkedStudentId));
  assert.ok(categoriesQuery.filters.some((filter) => filter.operator === "in" && filter.column === "id" && filter.values.includes(ids.subject1)));
  assert.ok([invoiceQuery, paymentQuery, categoriesQuery].every((query) => query.clientKind === "session"));
});

test("parent notifications rely on recipient-scoped RLS without selecting restricted recipient columns", async () => {
  configureParent({
    tables: {
      ...parentTables(),
      notifications: [
        {
          id: ids.attendanceRecord,
          recipient_type: "parent",
          recipient_id: parentId,
          title: "For this parent",
          message: "Private notification",
          created_at: "2026-11-13T00:00:00.000Z",
          read_at: null,
        },
        {
          id: ids.homework1,
          recipient_type: "parent",
          recipient_id: secondParentId,
          title: "For another parent",
          message: "Do not return",
          created_at: "2026-11-13T00:00:00.000Z",
          read_at: null,
        },
      ],
    },
    rowFilter: (table, row) =>
      table !== "notifications" ||
      (row.recipient_type === "parent" && row.recipient_id === parentId),
  });
  const response = await getParentNotifications();
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result.notifications.map((item) => item.title), ["For this parent"]);
  const notificationQuery = getCalls().queries.find(
    (query) => query.table === "notifications" && query.executed
  );
  assert.deepEqual(notificationQuery.filters, []);
  assert.equal(notificationQuery.columns.includes("recipient_id"), false);
  assert.equal(notificationQuery.columns.includes("recipient_type"), false);
});
