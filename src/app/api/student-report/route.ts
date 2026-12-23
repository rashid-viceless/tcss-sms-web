import { connection, NextRequest, NextResponse } from "next/server";
import {
  authorizeReportsAccess,
  type ReportsActor,
} from "@/lib/reports-server";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const pageSize = 1000;
const allowedEnrollmentStatuses = ["enrolled", "promoted"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

type AdminClient = ReportsActor["admin"];
type PageResponse<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

type SchoolClass = {
  id: string;
  class_name: string;
  class_order: number | null;
};

type Section = {
  id: string;
  class_id: string;
  section_name: string;
};

type StudentRow = {
  id: string;
  admission_number: string | null;
  first_name: string | null;
  last_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  blood_group: string | null;
  religion: string | null;
  address: string | null;
  admission_date: string | null;
  photo_url: string | null;
  family_id: string | null;
  student_status: string;
};

type Enrollment = {
  student_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  enrollment_date: string | null;
  enrollment_status: string;
};

type RosterStudent = StudentRow & {
  full_name: string;
  roll_number: string | null;
  class_id: string;
  class_name: string;
  section_id: string | null;
  section_name: string | null;
  enrollment_date: string | null;
};

type AttendanceSession = {
  id: string;
  class_id: string;
  section_id: string;
  attendance_date: string;
};

type AttendanceRecord = {
  id: string;
  attendance_session_id: string;
  student_id: string;
  attendance_status: string;
  check_in_time: string | null;
  check_out_time: string | null;
};

type FeeInvoice = {
  id: string;
  invoice_number: string;
  student_id: string;
  category_id: string | null;
  billing_month: string | null;
  billing_period: string | null;
  issue_date: string | null;
  due_date: string | null;
  total_amount: number | string | null;
  paid_amount: number | string | null;
  balance_due: number | string | null;
  status: string | null;
};

type FeePayment = {
  id: string;
  receipt_number: string | null;
  invoice_id: string | null;
  student_id: string;
  amount_paid: number | string | null;
  payment_method: string | null;
  payment_date: string | null;
  transaction_reference: string | null;
};

type TimetableEntry = {
  id: string;
  class_id: string;
  section_id: string | null;
  weekday_id: string;
  period_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  room_id: string | null;
};

type LeaveLink = {
  leave_request_id: string;
  student_id: string;
};

type LeaveRequest = {
  id: string;
  leave_type: string | null;
  start_date: string | null;
  end_date: string | null;
  reason: string | null;
  leave_status: string | null;
  admin_remarks: string | null;
  created_at: string;
};

type Complaint = {
  id: string;
  parent_id: string;
  student_id: string | null;
  category: string | null;
  subject: string | null;
  message: string | null;
  status: string | null;
  admin_reply: string | null;
  created_at: string;
};

function failure(message: string, status = 500) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders },
  );
}

async function readAll<T>(
  createPage: (from: number, to: number) => PageResponse<T>,
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await createPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);

    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

function monthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

function amount(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function fullName(firstName: string | null, lastName: string | null) {
  return [firstName, lastName].filter(Boolean).join(" ").trim();
}

async function loadRoster(admin: AdminClient) {
  const { data: session, error: sessionError } = await admin
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (sessionError) throw new Error(sessionError.message);
  if (!session) return { session: null, students: [] as RosterStudent[] };

  const [classes, sections, enrollments, students] = await Promise.all([
    readAll<SchoolClass>((from, to) =>
      admin
        .from("classes")
        .select("id, class_name, class_order")
        .eq("academic_session_id", session.id)
        .order("class_order", { ascending: true })
        .range(from, to),
    ),
    readAll<Section>((from, to) =>
      admin
        .from("sections")
        .select("id, class_id, section_name")
        .order("section_name", { ascending: true })
        .range(from, to),
    ),
    readAll<Enrollment>((from, to) =>
      admin
        .from("student_enrollments")
        .select(
          "student_id, class_id, section_id, roll_number, enrollment_date, enrollment_status",
        )
        .eq("academic_session_id", session.id)
        .in("enrollment_status", [...allowedEnrollmentStatuses])
        .range(from, to),
    ),
    readAll<StudentRow>((from, to) =>
      admin
        .from("students")
        .select(
          "id, admission_number, first_name, last_name, gender, date_of_birth, blood_group, religion, address, admission_date, photo_url, family_id, student_status",
        )
        .eq("student_status", "active")
        .order("admission_number", { ascending: true })
        .range(from, to),
    ),
  ]);

  const classById = new Map(classes.map((item) => [item.id, item]));
  const sectionById = new Map(sections.map((item) => [item.id, item]));
  const studentById = new Map(students.map((item) => [item.id, item]));
  const roster: RosterStudent[] = [];
  const seenStudentIds = new Set<string>();

  for (const enrollment of enrollments) {
    if (seenStudentIds.has(enrollment.student_id)) continue;

    const student = studentById.get(enrollment.student_id);
    const schoolClass = classById.get(enrollment.class_id);
    if (!student || !schoolClass) continue;

    seenStudentIds.add(enrollment.student_id);
    roster.push({
      ...student,
      full_name: fullName(student.first_name, student.last_name) || "Student",
      roll_number: enrollment.roll_number,
      class_id: schoolClass.id,
      class_name: schoolClass.class_name,
      section_id: enrollment.section_id,
      section_name: enrollment.section_id
        ? sectionById.get(enrollment.section_id)?.section_name || null
        : null,
      enrollment_date: enrollment.enrollment_date,
    });
  }

  roster.sort((first, second) => {
    const classOrder =
      (classById.get(first.class_id)?.class_order ?? 0) -
      (classById.get(second.class_id)?.class_order ?? 0);
    if (classOrder) return classOrder;

    const sectionOrder = (first.section_name || "").localeCompare(
      second.section_name || "",
      undefined,
      { numeric: true, sensitivity: "base" },
    );
    if (sectionOrder) return sectionOrder;

    return (first.roll_number || first.admission_number || "").localeCompare(
      second.roll_number || second.admission_number || "",
      undefined,
      { numeric: true, sensitivity: "base" },
    );
  });

  return { session, students: roster };
}

async function loadReports(
  admin: AdminClient,
  roster: RosterStudent[],
  sessionId: string,
  studentIds: string[],
  month: string,
) {
  const students = roster.filter((student) => studentIds.includes(student.id));
  const ids = students.map((student) => student.id);
  const classIds = [...new Set(students.map((student) => student.class_id))];
  const familyIds = [
    ...new Set(
      students
        .map((student) => student.family_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const { start, end } = monthBounds(month);

  const [
    families,
    attendanceSessions,
    invoices,
    payments,
    timetableEntries,
    leaveLinks,
    studentComplaints,
    feeCategories,
  ] = await Promise.all([
    familyIds.length
      ? readAll((from, to) =>
          admin
            .from("families")
            .select(
              "id, family_id, user_id, father_name, father_mobile, father_email, father_photo_url, photo_url",
            )
            .in("id", familyIds)
            .range(from, to),
        )
      : Promise.resolve([]),
    classIds.length
      ? readAll<AttendanceSession>((from, to) =>
          admin
            .from("attendance_sessions")
            .select("id, class_id, section_id, attendance_date")
            .eq("academic_session_id", sessionId)
            .in("class_id", classIds)
            .gte("attendance_date", start)
            .lte("attendance_date", end)
            .order("attendance_date", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([]),
    readAll<FeeInvoice>((from, to) =>
      admin
        .from("fee_invoices")
        .select(
          "id, invoice_number, student_id, category_id, billing_month, billing_period, issue_date, due_date, total_amount, paid_amount, balance_due, status",
        )
        .in("student_id", ids)
        .gte("billing_month", start)
        .lte("billing_month", end)
        .order("issue_date", { ascending: true })
        .range(from, to),
    ),
    readAll<FeePayment>((from, to) =>
      admin
        .from("fee_payments")
        .select(
          "id, receipt_number, invoice_id, student_id, amount_paid, payment_method, payment_date, transaction_reference",
        )
        .in("student_id", ids)
        .gte("payment_date", start)
        .lte("payment_date", end)
        .order("payment_date", { ascending: true })
        .range(from, to),
    ),
    classIds.length
      ? readAll<TimetableEntry>((from, to) =>
          admin
            .from("class_timetable")
            .select(
              "id, class_id, section_id, weekday_id, period_id, subject_id, teacher_id, room_id",
            )
            .eq("academic_session_id", sessionId)
            .in("class_id", classIds)
            .range(from, to),
        )
      : Promise.resolve([]),
    readAll<LeaveLink>((from, to) =>
      admin
        .from("parent_leave_request_students")
        .select("leave_request_id, student_id")
        .in("student_id", ids)
        .range(from, to),
    ),
    readAll<Complaint>((from, to) =>
      admin
        .from("complaints")
        .select(
          "id, parent_id, student_id, category, subject, message, status, admin_reply, created_at",
        )
        .in("student_id", ids)
        .order("created_at", { ascending: false })
        .range(from, to),
    ),
    readAll<{ id: string; name: string }>((from, to) =>
      admin
        .from("fee_categories")
        .select("id, name")
        .order("name", { ascending: true })
        .range(from, to),
    ),
  ]);

  const familyRows = families as Array<{
    id: string;
    family_id: string | null;
    user_id: string | null;
    father_name: string | null;
    father_mobile: string | null;
    father_email: string | null;
    father_photo_url: string | null;
    photo_url: string | null;
  }>;
  const familyById = new Map(familyRows.map((family) => [family.id, family]));
  const parentIds = [
    ...new Set(
      students
        .map((student) => familyById.get(student.family_id || "")?.user_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const parentComplaintRows = parentIds.length
    ? await readAll<Complaint>((from, to) =>
        admin
          .from("complaints")
          .select(
            "id, parent_id, student_id, category, subject, message, status, admin_reply, created_at",
          )
          .in("parent_id", parentIds)
          .is("student_id", null)
          .order("created_at", { ascending: false })
          .range(from, to),
      )
      : [];

  const attendanceSessionRows = attendanceSessions as AttendanceSession[];
  const attendanceSessionIds = attendanceSessionRows.map((row) => row.id);
  const attendanceRecords = attendanceSessionIds.length
    ? await readAll<AttendanceRecord>((from, to) =>
        admin
          .from("attendance_records")
          .select(
            "id, attendance_session_id, student_id, attendance_status, check_in_time, check_out_time",
          )
          .in("attendance_session_id", attendanceSessionIds)
          .in("student_id", ids)
          .range(from, to),
      )
    : [];

  const timetableRows = timetableEntries as TimetableEntry[];
  const weekdayIds = [...new Set(timetableRows.map((row) => row.weekday_id))];
  const periodIds = [...new Set(timetableRows.map((row) => row.period_id))];
  const subjectIds = [
    ...new Set(
      timetableRows
        .map((row) => row.subject_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const teacherIds = [
    ...new Set(
      timetableRows
        .map((row) => row.teacher_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const roomIds = [
    ...new Set(
      timetableRows
        .map((row) => row.room_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [weekdays, periods, subjects, teachers, rooms] = await Promise.all([
    weekdayIds.length
      ? readAll<{ id: string; day_name: string; day_order: number }>((from, to) =>
          admin
            .from("weekdays")
            .select("id, day_name, day_order")
            .in("id", weekdayIds)
            .range(from, to),
        )
      : Promise.resolve([]),
    periodIds.length
      ? readAll<{
          id: string;
          period_name: string;
          period_number: number;
          start_time: string;
          end_time: string;
          is_break: boolean;
        }>((from, to) =>
          admin
            .from("periods")
            .select(
              "id, period_name, period_number, start_time, end_time, is_break",
            )
            .in("id", periodIds)
            .range(from, to),
        )
      : Promise.resolve([]),
    subjectIds.length
      ? readAll<{ id: string; subject_name: string }>((from, to) =>
          admin
            .from("subjects")
            .select("id, subject_name")
            .in("id", subjectIds)
            .range(from, to),
        )
      : Promise.resolve([]),
    teacherIds.length
      ? readAll<{ id: string; first_name: string | null; last_name: string | null }>(
          (from, to) =>
            admin
              .from("staff")
              .select("id, first_name, last_name")
              .in("id", teacherIds)
              .range(from, to),
        )
      : Promise.resolve([]),
    roomIds.length
      ? readAll<{ id: string; room_name: string }>((from, to) =>
          admin
            .from("rooms")
            .select("id, room_name")
            .in("id", roomIds)
            .range(from, to),
        )
      : Promise.resolve([]),
  ]);

  const leaveLinksRows = leaveLinks as LeaveLink[];
  const leaveRequestIds = [
    ...new Set(leaveLinksRows.map((link) => link.leave_request_id)),
  ];
  const leaveRequests = leaveRequestIds.length
    ? await readAll<LeaveRequest>((from, to) =>
        admin
          .from("parent_leave_requests")
          .select(
            "id, leave_type, start_date, end_date, reason, leave_status, admin_remarks, created_at",
          )
          .in("id", leaveRequestIds)
          .order("created_at", { ascending: false })
          .range(from, to),
      )
    : [];

  const userProfileRows = parentIds.length
    ? await readAll<{
        id: string;
        full_name: string | null;
        phone: string | null;
        email: string | null;
        profile_photo_url: string | null;
      }>((from, to) =>
        admin
          .from("user_profiles")
          .select("id, full_name, phone, email, profile_photo_url")
          .in("id", parentIds)
          .range(from, to),
      )
    : [];

  const recordBySessionAndStudent = new Map(
    (attendanceRecords as AttendanceRecord[]).map((record) => [
      `${record.attendance_session_id}:${record.student_id}`,
      record,
    ]),
  );
  const familyByStudentId = new Map(
    students.map((student) => [
      student.id,
      familyById.get(student.family_id || "") || null,
    ]),
  );
  const profileById = new Map(userProfileRows.map((profile) => [profile.id, profile]));
  const categoryById = new Map(
    (feeCategories as Array<{ id: string; name: string }>).map((category) => [
      category.id,
      category.name,
    ]),
  );
  const invoiceRows = invoices as FeeInvoice[];
  const paymentRows = payments as FeePayment[];
  const invoiceById = new Map(invoiceRows.map((invoice) => [invoice.id, invoice]));
  const weekdayById = new Map(
    (weekdays as Array<{ id: string; day_name: string; day_order: number }>).map(
      (weekday) => [weekday.id, weekday],
    ),
  );
  const periodById = new Map(
    (
      periods as Array<{
        id: string;
        period_name: string;
        period_number: number;
        start_time: string;
        end_time: string;
        is_break: boolean;
      }>
    ).map((period) => [period.id, period]),
  );
  const subjectById = new Map(
    (subjects as Array<{ id: string; subject_name: string }>).map((subject) => [
      subject.id,
      subject,
    ]),
  );
  const teacherById = new Map(
    (
      teachers as Array<{
        id: string;
        first_name: string | null;
        last_name: string | null;
      }>
    ).map((teacher) => [teacher.id, teacher]),
  );
  const roomById = new Map(
    (rooms as Array<{ id: string; room_name: string }>).map((room) => [
      room.id,
      room,
    ]),
  );
  const leaveRequestsById = new Map(
    (leaveRequests as LeaveRequest[]).map((request) => [request.id, request]),
  );
  const allComplaints = [
    ...(studentComplaints as Complaint[]),
    ...parentComplaintRows,
  ];
  const sessionRows = attendanceSessionRows;

  return students.map((student) => {
    const family = familyByStudentId.get(student.id);
    const parentId = family?.user_id || null;
    const parentProfile = parentId ? profileById.get(parentId) : null;
    const studentAttendanceSessions = sessionRows
      .filter(
        (session) =>
          session.class_id === student.class_id &&
          session.section_id === student.section_id &&
          (!student.enrollment_date ||
            session.attendance_date >= student.enrollment_date),
      )
      .sort((first, second) =>
        first.attendance_date.localeCompare(second.attendance_date),
      );
    const days = studentAttendanceSessions.map((session) => {
      const record = recordBySessionAndStudent.get(
        `${session.id}:${student.id}`,
      );
      return {
        date: session.attendance_date,
        status: record?.attendance_status || "not_marked",
        check_in_time: record?.check_in_time || null,
        check_out_time: record?.check_out_time || null,
      };
    });
    const attendanceSummary = {
      total_days: days.length,
      present: days.filter((day) => day.status === "present").length,
      late: days.filter((day) => day.status === "late").length,
      absent: days.filter((day) => day.status === "absent").length,
      leave: days.filter((day) => day.status === "leave").length,
      not_marked: days.filter((day) => day.status === "not_marked").length,
    };
    const attendedDays = attendanceSummary.present + attendanceSummary.late;
    const attendanceRatio = days.length
      ? (attendedDays / days.length) * 100
      : null;
    const punctualityRatio = attendedDays
      ? (attendanceSummary.present / attendedDays) * 100
      : null;

    const weeklyTrend = Array.from({ length: 5 }, (_, index) => {
      const weekDays = days.filter(
        (day) => Math.floor((Number(day.date.slice(8, 10)) - 1) / 7) === index,
      );
      const present =
        weekDays.filter((day) => day.status === "present").length +
        weekDays.filter((day) => day.status === "late").length;
      return {
        label: `W${index + 1}`,
        total: weekDays.length,
        attended: present,
        ratio: weekDays.length ? (present / weekDays.length) * 100 : 0,
      };
    }).filter((week) => week.total > 0);

    const studentInvoices = invoiceRows
      .filter((invoice) => invoice.student_id === student.id)
      .map((invoice) => {
        const paidInMonth = paymentRows
          .filter((payment) => payment.invoice_id === invoice.id)
          .reduce((sum, payment) => sum + amount(payment.amount_paid), 0);
        return {
          ...invoice,
          category_name: invoice.category_id
            ? categoryById.get(invoice.category_id) || "Fee"
            : "Fee",
          paid_in_month: paidInMonth,
        };
      });
    const studentPayments = paymentRows
      .filter((payment) => payment.student_id === student.id)
      .map((payment) => ({
        ...payment,
        amount_paid: amount(payment.amount_paid),
        invoice_number: payment.invoice_id
          ? invoiceById.get(payment.invoice_id)?.invoice_number || null
          : null,
      }));
    const totalInvoiced = studentInvoices.reduce(
      (sum, invoice) => sum + amount(invoice.total_amount),
      0,
    );
    const paidInMonth = studentPayments.reduce(
      (sum, payment) => sum + amount(payment.amount_paid),
      0,
    );
    const feePaymentRatio = totalInvoiced
      ? Math.min(100, (paidInMonth / totalInvoiced) * 100)
      : null;

    const timetable = timetableRows
      .filter(
        (entry) =>
          entry.class_id === student.class_id &&
          (entry.section_id === null ||
            entry.section_id === student.section_id),
      )
      .map((entry) => {
        const period = periodById.get(entry.period_id);
        const weekday = weekdayById.get(entry.weekday_id);
        const teacher = entry.teacher_id
          ? teacherById.get(entry.teacher_id)
          : null;
        return {
          day_name: weekday?.day_name || "Day",
          day_order: weekday?.day_order ?? 0,
          period_name: period?.period_name || "Period",
          period_number: period?.period_number ?? 0,
          start_time: period?.start_time || "",
          end_time: period?.end_time || "",
          subject_name: entry.subject_id
            ? subjectById.get(entry.subject_id)?.subject_name || "Study"
            : "Study",
          teacher_name: teacher
            ? fullName(teacher.first_name, teacher.last_name)
            : "",
          room_name: entry.room_id
            ? roomById.get(entry.room_id)?.room_name || ""
            : "",
          is_break: period?.is_break || false,
        };
      })
      .sort(
        (first, second) =>
          first.day_order - second.day_order ||
          first.period_number - second.period_number,
      );

    const studentLeaves = leaveLinksRows
      .filter((link) => link.student_id === student.id)
      .map((link) => leaveRequestsById.get(link.leave_request_id))
      .filter((leave): leave is LeaveRequest => Boolean(leave))
      .sort((first, second) =>
        (second.created_at || "").localeCompare(first.created_at || ""),
      );

    const studentComplaintRows = allComplaints
      .filter(
        (complaint) =>
          complaint.student_id === student.id ||
          (!complaint.student_id && complaint.parent_id === parentId),
      )
      .sort((first, second) =>
        second.created_at.localeCompare(first.created_at),
      );

    return {
      student: {
        ...student,
        parent_name:
          family?.father_name || parentProfile?.full_name || "Not recorded",
        parent_phone: family?.father_mobile || parentProfile?.phone || null,
        parent_email: family?.father_email || parentProfile?.email || null,
        parent_photo_url:
          family?.father_photo_url ||
          family?.photo_url ||
          parentProfile?.profile_photo_url ||
          null,
        family_code: family?.family_id || null,
      },
      attendance: {
        days,
        summary: attendanceSummary,
        attendance_ratio: attendanceRatio,
        punctuality_ratio: punctualityRatio,
        weekly_trend: weeklyTrend,
      },
      fees: {
        invoices: studentInvoices,
        payments: studentPayments,
        total_invoiced: totalInvoiced,
        paid_in_month: paidInMonth,
        payment_ratio: feePaymentRatio,
      },
      timetable,
      leaves: studentLeaves,
      complaints: studentComplaintRows,
    };
  });
}

export async function GET(request: NextRequest) {
  await connection();

  const authorization = await authorizeReportsAccess();
  if (authorization.response) return authorization.response;

  try {
    const mode = request.nextUrl.searchParams.get("mode");
    const admin = authorization.actor.admin;
    const { session, students } = await loadRoster(admin);

    if (mode === "students") {
      const classOptions = [
        ...new Map(
          students.map((student) => [
            `${student.class_id}:${student.section_id || ""}`,
            {
              id: `${student.class_id}:${student.section_id || ""}`,
              class_id: student.class_id,
              section_id: student.section_id,
              label: [
                student.class_name,
                student.section_name ? `Section ${student.section_name}` : null,
              ]
                .filter(Boolean)
                .join(" · "),
            },
          ]),
        ).values(),
      ];

      return NextResponse.json(
        {
          academic_session: session,
          students,
          classes: classOptions,
        },
        { headers: noStoreHeaders },
      );
    }

    if (mode !== "reports") {
      return failure("Select a valid student report request.", 400);
    }

    const month = request.nextUrl.searchParams.get("month") || "";
    const rawIds = request.nextUrl.searchParams.get("studentIds") || "";
    const studentIds = [...new Set(rawIds.split(",").map((id) => id.trim()))];

    if (!monthPattern.test(month)) {
      return failure("Select a valid report month.", 400);
    }
    if (
      !studentIds.length ||
      studentIds.length > 25 ||
      !studentIds.every((id) => uuidPattern.test(id))
    ) {
      return failure("Select between 1 and 25 valid students per report request.", 400);
    }
    if (!session) {
      return failure("No active academic session is configured.", 409);
    }
    if (studentIds.some((id) => !students.some((student) => student.id === id))) {
      return failure("One or more selected students are no longer in the active roster.", 404);
    }

    const reports = await loadReports(
      admin,
      students,
      session.id,
      studentIds,
      month,
    );

    return NextResponse.json(
      { month, academic_session: session, reports },
      { headers: noStoreHeaders },
    );
  } catch (error) {
    console.error("Student report data lookup failed:", error);
    return failure("Unable to load student report data.");
  }
}
