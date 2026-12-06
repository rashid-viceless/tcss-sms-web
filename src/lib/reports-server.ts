import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  ChartDataPoint,
  CustomReportConfig,
  DashboardAnalyticsData,
  FilterOptions,
  GlobalFilters,
  ReportColumn,
  ReportResultPayload,
  ReportTab,
} from "./reports-types";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

function dateOnlyDaysBetween(from: string, to: string) {
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  return Math.floor(
    (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) /
      86_400_000
  );
}

function localDateOnly() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export type ReportsActor = {
  userId: string;
  email: string | null;
  fullName: string | null;
  roleCode: string;
  isSuperAdmin: boolean;
  supabase: SupabaseClient;
  admin: ReturnType<typeof createAdminClient>;
};

export type ReportsAuthResult =
  | { actor: ReportsActor; response: null }
  | { actor: null; response: NextResponse };

const ALLOWED_REPORTS_ROLES = ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR", "ACCOUNTANT"] as const;

export async function authorizeReportsAccess(
  requiredTab?: ReportTab
): Promise<ReportsAuthResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      actor: null,
      response: NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, email, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || !profile.is_active) {
    return {
      actor: null,
      response: NextResponse.json(
        { error: "Active user profile required." },
        { status: 403 }
      ),
    };
  }

  const { data: userRoles, error: rolesError } = await supabase
    .from("user_roles")
    .select("role_id, roles(role_code)")
    .eq("user_id", user.id);

  if (rolesError || !userRoles || userRoles.length === 0) {
    return {
      actor: null,
      response: NextResponse.json(
        { error: "No role assigned to user." },
        { status: 403 }
      ),
    };
  }

  const roleCodes = userRoles
    .map((ur) => {
      const r = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
      return (r as { role_code?: string })?.role_code;
    })
    .filter(Boolean) as string[];

  const isSuperAdmin = roleCodes.includes("SUPER_ADMIN");
  const isAuthorizedRole = roleCodes.some((code) =>
    (ALLOWED_REPORTS_ROLES as readonly string[]).includes(code)
  );

  if (!isSuperAdmin && !isAuthorizedRole) {
    return {
      actor: null,
      response: NextResponse.json(
        { error: "Reports access is restricted to authorized administrative roles." },
        { status: 403 }
      ),
    };
  }

  // Role-specific tab permissions
  if (requiredTab && !isSuperAdmin) {
    if ((requiredTab === "fees" || requiredTab === "expenses") && !roleCodes.includes("ACCOUNTANT")) {
      return {
        actor: null,
        response: NextResponse.json(
          { error: "Financial reports require Accountant or Super Admin privileges." },
          { status: 403 }
        ),
      };
    }
    if (requiredTab === "audit" && !isSuperAdmin) {
      return {
        actor: null,
        response: NextResponse.json(
          { error: "Audit reports are restricted to Super Admin." },
          { status: 403 }
        ),
      };
    }
  }

  let adminClient: ReturnType<typeof createAdminClient>;
  try {
    adminClient = createAdminClient();
  } catch {
    adminClient = supabase as unknown as ReturnType<typeof createAdminClient>;
  }

  return {
    actor: {
      userId: user.id,
      email: profile.email,
      fullName: profile.full_name,
      roleCode: roleCodes[0] || "SUPER_ADMIN",
      isSuperAdmin,
      supabase,
      admin: adminClient,
    },
    response: null,
  };
}

export async function fetchReportFilterOptions(actor: ReportsActor): Promise<FilterOptions> {
  const [sessionsRes, classesRes, sectionsRes, deptRes, desigRes] = await Promise.all([
    actor.supabase
      .from("academic_sessions")
      .select("id, session_name, is_active")
      .order("start_date", { ascending: false }),
    actor.supabase
      .from("classes")
      .select("id, class_name, academic_session_id")
      .order("class_order", { ascending: true }),
    actor.supabase
      .from("sections")
      .select("id, section_name, class_id")
      .order("section_name", { ascending: true }),
    actor.supabase
      .from("departments")
      .select("id, department_name")
      .order("department_name", { ascending: true }),
    actor.supabase
      .from("designations")
      .select("id, designation_name")
      .order("designation_name", { ascending: true }),
  ]);

  const sessions = sessionsRes.data || [];
  const activeSession = sessions.find((s) => s.is_active);

  return {
    academicSessions: sessions,
    classes: classesRes.data || [],
    sections: sectionsRes.data || [],
    departments: deptRes.data || [],
    designations: desigRes.data || [],
    activeSessionId: activeSession?.id,
  };
}

function formatPKR(val: number): string {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(val);
}

// -------------------------------------------------------------
// DASHBOARD ANALYTICS ENGINE
// -------------------------------------------------------------
export async function fetchReportsDashboardData(
  actor: ReportsActor
): Promise<DashboardAnalyticsData> {
  const today = localDateOnly();

  const [
    studentsRes,
    teachersRes,
    staffRes,
    familiesRes,
    classesRes,
    sectionsRes,
    todayStudentAttRes,
    todayStaffAttRes,
    feePaymentsRes,
    feeInvoicesRes,
    expensesRes,
    examsRes,
    certsRes,
    monthlyPaymentsRes,
    monthlyExpensesRes,
    genderRes,
  ] = await Promise.all([
    actor.supabase.from("students").select("id, student_status, admission_date, gender, created_at"),
    actor.supabase.from("user_roles").select("user_id, roles!inner(role_code)").eq("roles.role_code", "TEACHER"),
    actor.supabase.from("staff").select("id, employment_status, department_id, designation_id"),
    actor.supabase.from("families").select("id, family_id, admission_date"),
    actor.supabase.from("classes").select("id, class_name, class_order"),
    actor.supabase.from("sections").select("id, class_id"),
    actor.supabase.from("attendance_sessions").select("id, attendance_date, attendance_records(id, attendance_status)").eq("attendance_date", today),
    actor.supabase.from("teacher_attendance_sessions").select("id, attendance_date, teacher_attendance_records(id, attendance_status)").eq("attendance_date", today),
    actor.supabase.from("fee_payments").select("amount_paid, payment_date"),
    actor.supabase.from("fee_invoices").select("total_amount, paid_amount, balance_due, status, due_date"),
    actor.supabase.from("expenses").select("amount, expense_date, category_id"),
    actor.supabase.from("examinations").select("id, exam_name, exam_status, start_date, class_id"),
    actor.supabase.from("issued_certificates").select("id, certificate_number, issue_date"),
    actor.supabase.from("fee_payments").select("amount_paid, payment_date").order("payment_date", { ascending: true }),
    actor.supabase.from("expenses").select("amount, expense_date").order("expense_date", { ascending: true }),
    actor.supabase.from("students").select("gender"),
  ]);

  const students = studentsRes.data || [];
  const totalStudents = students.length;
  const activeStudents = students.filter((s) => s.student_status === "active").length;

  const totalTeachers = (teachersRes.data || []).length;
  const totalStaff = (staffRes.data || []).length;
  const totalFamilies = (familiesRes.data || []).length;
  const totalClasses = (classesRes.data || []).length;
  const totalSections = (sectionsRes.data || []).length;

  // Today's student attendance
  let todayStudentPresent = 0;
  let todayStudentTotal = 0;
  if (todayStudentAttRes.data && todayStudentAttRes.data.length > 0) {
    for (const session of todayStudentAttRes.data) {
      const records = (session.attendance_records || []) as Array<{ attendance_status: string }>;
      for (const rec of records) {
        todayStudentTotal++;
        if (rec.attendance_status === "present") todayStudentPresent++;
      }
    }
  }
  const todayStudentRate = todayStudentTotal > 0 ? Math.round((todayStudentPresent / todayStudentTotal) * 100) : 0;

  // Today's staff attendance
  let todayStaffPresent = 0;
  let todayStaffTotal = 0;
  if (todayStaffAttRes.data && todayStaffAttRes.data.length > 0) {
    for (const session of todayStaffAttRes.data) {
      const records = (session.teacher_attendance_records || []) as Array<{ attendance_status: string }>;
      for (const rec of records) {
        todayStaffTotal++;
        if (rec.attendance_status === "present") todayStaffPresent++;
      }
    }
  }
  const todayStaffRate = todayStaffTotal > 0 ? Math.round((todayStaffPresent / todayStaffTotal) * 100) : 0;

  // Financials
  const totalFeeCollection = (feePaymentsRes.data || []).reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
  const outstandingFees = (feeInvoicesRes.data || []).reduce((sum, inv) => {
    return sum + Number(inv.balance_due || 0);
  }, 0);
  const totalExpenses = (expensesRes.data || []).reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalExaminations = (examsRes.data || []).length;
  const totalIssuedCertificates = (certsRes.data || []).length;

  // Chart 1: Student Enrollment Growth (by year/month of admission)
  const growthMap = new Map<string, number>();
  for (const s of students) {
    const d = s.admission_date || s.created_at;
    const yearMonth = d ? d.slice(0, 7) : "Unknown";
    growthMap.set(yearMonth, (growthMap.get(yearMonth) || 0) + 1);
  }
  const sortedMonths = Array.from(growthMap.keys()).filter((k) => k !== "Unknown").sort();
  let cumulative = 0;
  const studentEnrollmentGrowth: ChartDataPoint[] = sortedMonths.slice(-12).map((ym) => {
    cumulative += growthMap.get(ym) || 0;
    return { label: ym, value: cumulative };
  });

  // Chart 2: Monthly Admissions
  const monthlyAdmissions: ChartDataPoint[] = sortedMonths.slice(-6).map((ym) => ({
    label: ym,
    value: growthMap.get(ym) || 0,
  }));

  // Chart 3: Class Distribution
  const classDistMap = new Map<string, number>();
  const classNames = new Map<string, string>();
  for (const c of classesRes.data || []) {
    classNames.set(c.id, c.class_name);
    classDistMap.set(c.id, 0);
  }
  // Count students per class via enrollments
  const { data: enrollments } = await actor.supabase
    .from("student_enrollments")
    .select("class_id, enrollment_status");
  for (const enr of enrollments || []) {
    if (enr.enrollment_status === "enrolled" || enr.enrollment_status === "promoted") {
      classDistMap.set(enr.class_id, (classDistMap.get(enr.class_id) || 0) + 1);
    }
  }
  const classDistribution: ChartDataPoint[] = Array.from(classDistMap.entries()).map(([cid, count]) => ({
    label: classNames.get(cid) || "Class",
    value: count,
  }));

  // Chart 4: Gender Distribution
  let male = 0;
  let female = 0;
  let other = 0;
  for (const s of genderRes.data || []) {
    const g = (s.gender || "").toLowerCase();
    if (g === "male" || g === "m") male++;
    else if (g === "female" || g === "f") female++;
    else other++;
  }
  const genderDistribution: ChartDataPoint[] = [
    { label: "Male", value: male, color: "#061D42" },
    { label: "Female", value: female, color: "#FFA928" },
    ...(other > 0 ? [{ label: "Other", value: other, color: "#94A3B8" }] : []),
  ];

  // Chart 5: Student Attendance Trends (last 7 recorded dates)
  const { data: recentAttSessions } = await actor.supabase
    .from("attendance_sessions")
    .select("attendance_date, attendance_records(attendance_status)")
    .order("attendance_date", { ascending: false })
    .limit(7);
  const studentAttendanceTrends: ChartDataPoint[] = (recentAttSessions || [])
    .reverse()
    .map((sess) => {
      const records = (sess.attendance_records || []) as Array<{ attendance_status: string }>;
      const total = records.length;
      const pres = records.filter((r) => r.attendance_status === "present").length;
      const rate = total > 0 ? Math.round((pres / total) * 100) : 0;
      return { label: sess.attendance_date, value: rate, secondaryValue: total };
    });

  // Chart 6: Staff Attendance Trends
  const { data: recentStaffAtt } = await actor.supabase
    .from("teacher_attendance_sessions")
    .select("attendance_date, teacher_attendance_records(attendance_status)")
    .order("attendance_date", { ascending: false })
    .limit(7);
  const staffAttendanceTrends: ChartDataPoint[] = (recentStaffAtt || [])
    .reverse()
    .map((sess) => {
      const records = (sess.teacher_attendance_records || []) as Array<{ attendance_status: string }>;
      const total = records.length;
      const pres = records.filter((r) => r.attendance_status === "present").length;
      const rate = total > 0 ? Math.round((pres / total) * 100) : 0;
      return { label: sess.attendance_date, value: rate, secondaryValue: total };
    });

  // Chart 7: Monthly Fee Collection
  const feeMonthMap = new Map<string, number>();
  for (const p of monthlyPaymentsRes.data || []) {
    const m = (p.payment_date || "").slice(0, 7);
    if (m) feeMonthMap.set(m, (feeMonthMap.get(m) || 0) + Number(p.amount_paid || 0));
  }
  const monthlyFeeCollection: ChartDataPoint[] = Array.from(feeMonthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([m, amt]) => ({ label: m, value: amt }));

  // Chart 8: Outstanding Fee Analysis (by status)
  const statusMap = new Map<string, number>();
  for (const inv of feeInvoicesRes.data || []) {
    const s = inv.status || "unpaid";
    const out = Number(inv.balance_due || 0);
    statusMap.set(s, (statusMap.get(s) || 0) + out);
  }
  const outstandingFeeAnalysis: ChartDataPoint[] = Array.from(statusMap.entries()).map(([st, amt]) => ({
    label: st.toUpperCase(),
    value: amt,
  }));

  // Chart 9: Income vs Expense (compare matching months)
  const expMonthMap = new Map<string, number>();
  for (const e of monthlyExpensesRes.data || []) {
    const m = (e.expense_date || "").slice(0, 7);
    if (m) expMonthMap.set(m, (expMonthMap.get(m) || 0) + Number(e.amount || 0));
  }
  const allMonths = Array.from(new Set([...feeMonthMap.keys(), ...expMonthMap.keys()])).sort().slice(-6);
  const incomeVsExpense: ChartDataPoint[] = allMonths.map((m) => ({
    label: m,
    value: feeMonthMap.get(m) || 0,
    secondaryValue: expMonthMap.get(m) || 0,
  }));

  // Chart 10: Examination Performance
  const { data: examData } = await actor.supabase
    .from("examinations")
    .select("id, exam_name, class_id")
    .order("start_date", { ascending: false })
    .limit(5);
  const examinationPerformance: ChartDataPoint[] = [];
  if (examData && examData.length > 0) {
    for (const ex of examData) {
      const { data: subjs } = await actor.supabase
        .from("exam_subjects")
        .select("id")
        .eq("examination_id", ex.id);
      const subjIds = (subjs || []).map((s) => s.id);
      if (subjIds.length > 0) {
        const { data: res } = await actor.supabase
          .from("exam_results")
          .select("obtained_marks, is_absent")
          .in("exam_subject_id", subjIds);
        const marks = (res || []).filter((r) => !r.is_absent).map((r) => Number(r.obtained_marks || 0));
        const avg = marks.length > 0 ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : 0;
        examinationPerformance.push({
          label: ex.exam_name,
          value: avg,
          secondaryValue: marks.length,
        });
      } else {
        examinationPerformance.push({
          label: ex.exam_name,
          value: 0,
          secondaryValue: 0,
        });
      }
    }
  }

  return {
    summaryCards: {
      totalStudents,
      activeStudents,
      totalTeachers,
      totalStaff,
      totalFamilies,
      totalClasses,
      totalSections,
      todayStudentAttendance: {
        rate: todayStudentRate,
        present: todayStudentPresent,
        absent: Math.max(0, todayStudentTotal - todayStudentPresent),
        total: todayStudentTotal,
        hasRecords: todayStudentTotal > 0,
      },
      todayStaffAttendance: {
        rate: todayStaffRate,
        present: todayStaffPresent,
        absent: Math.max(0, todayStaffTotal - todayStaffPresent),
        total: todayStaffTotal,
        hasRecords: todayStaffTotal > 0,
      },
      totalFeeCollection,
      outstandingFees,
      totalExpenses,
      totalExaminations,
      totalIssuedCertificates,
    },
    charts: {
      studentEnrollmentGrowth,
      monthlyAdmissions,
      classDistribution,
      genderDistribution,
      studentAttendanceTrends,
      staffAttendanceTrends,
      monthlyFeeCollection,
      outstandingFeeAnalysis,
      incomeVsExpense,
      examinationPerformance,
    },
    generatedAt: new Date().toISOString(),
  };
}

// -------------------------------------------------------------
// CATEGORY 1: STUDENT REPORTS (11 sub-reports)
// -------------------------------------------------------------
export async function fetchStudentReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  // Load lookup metadata
  const [classesRes, sectionsRes, sessionsRes, familiesRes] = await Promise.all([
    actor.supabase.from("classes").select("id, class_name"),
    actor.supabase.from("sections").select("id, section_name"),
    actor.supabase.from("academic_sessions").select("id, session_name, is_active"),
    actor.supabase.from("families").select("id, family_id, father_name"),
  ]);

  const classMap = new Map((classesRes.data || []).map((c) => [c.id, c.class_name]));
  const sectionMap = new Map((sectionsRes.data || []).map((s) => [s.id, s.section_name]));
  const sessionMap = new Map((sessionsRes.data || []).map((s) => [s.id, s.session_name]));
  const familyMap = new Map((familiesRes.data || []).map((f) => [f.id, f]));

  // Base student query
  let query = actor.supabase
    .from("students")
    .select(`
      id,
      admission_number,
      first_name,
      last_name,
      gender,
      date_of_birth,
      admission_date,
      student_status,
      family_id,
      student_enrollments(
        id,
        academic_session_id,
        class_id,
        section_id,
        roll_number,
        enrollment_status
      )
    `);

  if (filters.status) query = query.eq("student_status", filters.status);
  if (filters.startDate) query = query.gte("admission_date", filters.startDate);
  if (filters.endDate) query = query.lte("admission_date", filters.endDate);

  const { data: students, error } = await query;
  if (error) {
    return makeErrorPayload("students", subReport, "Unable to query student records: " + error.message);
  }

  let rows = (students || []).map((s) => {
    const enr = Array.isArray(s.student_enrollments) ? s.student_enrollments[0] : s.student_enrollments;
    const fam = s.family_id ? familyMap.get(s.family_id) : null;
    const age = calculateAge(s.date_of_birth);
    return {
      id: s.id,
      admission_number: s.admission_number || "-",
      roll_number: enr?.roll_number || "-",
      name: `${s.first_name || ""} ${s.last_name || ""}`.trim() || "-",
      gender: s.gender ? s.gender.toUpperCase() : "-",
      date_of_birth: s.date_of_birth || "-",
      age: age !== null ? `${age} yrs` : "-",
      admission_date: s.admission_date || "-",
      class_name: enr?.class_id ? classMap.get(enr.class_id) || "-" : "-",
      class_id: enr?.class_id || "",
      section_name: enr?.section_id ? sectionMap.get(enr.section_id) || "-" : "-",
      section_id: enr?.section_id || "",
      academic_session: enr?.academic_session_id ? sessionMap.get(enr.academic_session_id) || "-" : "-",
      academic_session_id: enr?.academic_session_id || "",
      family_id: fam?.family_id || "-",
      father_name: fam?.father_name || "-",
      status: s.student_status || "unknown",
      birth_month: s.date_of_birth ? new Date(s.date_of_birth).toLocaleString("default", { month: "long" }) : "-",
    };
  });

  // Apply filters
  if (filters.academicSessionId) {
    rows = rows.filter((r) => r.academic_session_id === filters.academicSessionId);
  }
  if (filters.classId) {
    rows = rows.filter((r) => r.class_id === filters.classId);
  }
  if (filters.sectionId) {
    rows = rows.filter((r) => r.section_id === filters.sectionId);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.admission_number.toLowerCase().includes(q) ||
        r.roll_number.toLowerCase().includes(q) ||
        r.family_id.toLowerCase().includes(q)
    );
  }

  // Sub-report specific filters
  let title = "Student Directory";
  let description = "Complete list of enrolled and active school students.";
  if (subReport === "admissions") {
    title = "Student Admission Report";
    description = "New admissions grouped by registration date and academic class.";
    rows.sort((a, b) => b.admission_date.localeCompare(a.admission_date));
  } else if (subReport === "class-wise") {
    title = "Class-wise Student Report";
    description = "Student enrollment breakdown organized by academic class.";
    rows.sort((a, b) => a.class_name.localeCompare(b.class_name));
  } else if (subReport === "section-wise") {
    title = "Section-wise Student Report";
    description = "Roster of students distributed across respective sections.";
    rows.sort((a, b) => `${a.class_name} ${a.section_name}`.localeCompare(`${b.class_name} ${b.section_name}`));
  } else if (subReport === "gender-wise") {
    title = "Gender-wise Student Report";
    description = "Demographic breakdown of student body by gender.";
    rows.sort((a, b) => a.gender.localeCompare(b.gender));
  } else if (subReport === "active-inactive") {
    title = "Active / Inactive Students";
    description = "Verification report contrasting active versus inactive enrollments.";
    rows.sort((a, b) => a.status.localeCompare(b.status));
  } else if (subReport === "session-wise") {
    title = "Academic Session-wise Students";
    description = "Enrollments filtered by assigned academic session tenure.";
    rows.sort((a, b) => a.academic_session.localeCompare(b.academic_session));
  } else if (subReport === "birthdays") {
    title = "Student Birthday Report";
    description = "Student birthdays sorted by calendar month for celebration planning.";
    rows = rows.filter((r) => r.date_of_birth !== "-");
    rows.sort((a, b) => (a.date_of_birth.slice(5) || "").localeCompare(b.date_of_birth.slice(5) || ""));
  } else if (subReport === "family-wise") {
    title = "Family-wise Student Report";
    description = "Enrolled siblings and students linked under common family IDs.";
    rows.sort((a, b) => a.family_id.localeCompare(b.family_id));
  } else if (subReport === "transfers") {
    title = "Student Transfer Report";
    description = "Tracks students transferred between classes, campuses, or sections.";
    rows = rows.filter((r) => r.status === "transferred");
  } else if (subReport === "withdrawals") {
    title = "Student Withdrawal Report";
    description = "Records of withdrawn, discontinued, or graduated students.";
    rows = rows.filter((r) => r.status === "withdrawn" || r.status === "inactive");
  }

  const columns: ReportColumn[] = [
    { key: "admission_number", label: "Admission #" },
    { key: "roll_number", label: "Roll #" },
    { key: "name", label: "Student Name" },
    { key: "gender", label: "Gender" },
    { key: "date_of_birth", label: "Date of Birth", format: "date" },
    { key: "age", label: "Age" },
    { key: "admission_date", label: "Admission Date", format: "date" },
    { key: "class_name", label: "Class" },
    { key: "section_name", label: "Section" },
    { key: "academic_session", label: "Session" },
    { key: "family_id", label: "Family ID" },
    { key: "status", label: "Status", format: "badge" },
  ];

  return paginatePayload("students", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 2: TEACHER & STAFF REPORTS (9 sub-reports)
// -------------------------------------------------------------
export async function fetchStaffReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [deptRes, desigRes, teacherRolesRes] = await Promise.all([
    actor.supabase.from("departments").select("id, department_name"),
    actor.supabase.from("designations").select("id, designation_name"),
    actor.supabase.from("user_roles").select("user_id, roles!inner(role_code)").eq("roles.role_code", "TEACHER"),
  ]);

  const deptMap = new Map((deptRes.data || []).map((d) => [d.id, d.department_name]));
  const desigMap = new Map((desigRes.data || []).map((d) => [d.id, d.designation_name]));
  const teacherUserIds = new Set((teacherRolesRes.data || []).map((tr) => tr.user_id));

  let query = actor.supabase
    .from("staff")
    .select(`
      id,
      user_id,
      employee_number,
      first_name,
      last_name,
      gender,
      phone,
      email,
      department_id,
      designation_id,
      joining_date,
      employment_type,
      employment_status,
      base_salary,
      education
    `);

  if (filters.status) query = query.eq("employment_status", filters.status);
  if (filters.departmentId) query = query.eq("department_id", filters.departmentId);
  if (filters.designationId) query = query.eq("designation_id", filters.designationId);
  if (filters.startDate) query = query.gte("joining_date", filters.startDate);
  if (filters.endDate) query = query.lte("joining_date", filters.endDate);

  const { data: staff, error } = await query;
  if (error) {
    return makeErrorPayload("staff", subReport, "Unable to query staff records: " + error.message);
  }

  let rows = (staff || []).map((st) => {
    const isTeacher = st.user_id ? teacherUserIds.has(st.user_id) : false;
    return {
      id: st.id,
      employee_number: st.employee_number || "-",
      name: `${st.first_name || ""} ${st.last_name || ""}`.trim() || "-",
      gender: st.gender ? st.gender.toUpperCase() : "-",
      phone: st.phone || "-",
      email: st.email || "-",
      department: st.department_id ? deptMap.get(st.department_id) || "-" : "-",
      department_id: st.department_id || "",
      designation: st.designation_id ? desigMap.get(st.designation_id) || "-" : "-",
      designation_id: st.designation_id || "",
      joining_date: st.joining_date || "-",
      employment_type: st.employment_type ? st.employment_type.toUpperCase() : "-",
      status: st.employment_status || "unknown",
      // Only include salary if Super Admin
      base_salary: actor.isSuperAdmin ? (st.base_salary ? formatPKR(Number(st.base_salary)) : "PKR 0") : "Confidential",
      is_teacher: isTeacher,
      education: st.education || "-",
    };
  });

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.employee_number.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.email.toLowerCase().includes(q)
    );
  }

  let title = "Staff Directory";
  let description = "Directory of all administrative, academic, and support staff members.";
  if (subReport === "teacher-directory") {
    title = "Teacher Directory";
    description = "Directory of instructional teaching staff and subject specialists.";
    rows = rows.filter((r) => r.is_teacher);
  } else if (subReport === "department-wise") {
    title = "Department-wise Staff Report";
    description = "Workforce distribution organized by operational departments.";
    rows.sort((a, b) => a.department.localeCompare(b.department));
  } else if (subReport === "designation-wise") {
    title = "Designation-wise Staff Report";
    description = "Hierarchical staffing profile categorized by job designations.";
    rows.sort((a, b) => a.designation.localeCompare(b.designation));
  } else if (subReport === "active-inactive") {
    title = "Active / Inactive Staff";
    description = "Employment status verification of active, on-leave, and departed personnel.";
    rows.sort((a, b) => a.status.localeCompare(b.status));
  } else if (subReport === "joining-date") {
    title = "Staff Joining Date Report";
    description = "Staff tenure and onboarding chronology sorted by appointment date.";
    rows.sort((a, b) => b.joining_date.localeCompare(a.joining_date));
  } else if (subReport === "employment-type") {
    title = "Employment Type Report";
    description = "Staffing composition by contract, permanent, visiting, or probation terms.";
    rows.sort((a, b) => a.employment_type.localeCompare(b.employment_type));
  } else if (subReport === "staff-attendance") {
    title = "Staff Attendance Summary";
    description = "Aggregated attendance summary across staff and faculty.";
  } else if (subReport === "teacher-profile") {
    title = "Teacher Profile & Qualification Report";
    description = "Detailed educational qualifications and profiles of academic teachers.";
    rows = rows.filter((r) => r.is_teacher);
  }

  const columns: ReportColumn[] = [
    { key: "employee_number", label: "Employee #" },
    { key: "name", label: "Staff Name" },
    { key: "gender", label: "Gender" },
    { key: "department", label: "Department" },
    { key: "designation", label: "Designation" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email" },
    { key: "joining_date", label: "Joining Date", format: "date" },
    { key: "employment_type", label: "Employment Type" },
    { key: "status", label: "Status", format: "badge" },
    ...(actor.isSuperAdmin ? [{ key: "base_salary", label: "Base Salary", align: "right" as const }] : []),
    ...(subReport === "teacher-profile" ? [{ key: "education", label: "Education / Degree" }] : []),
  ];

  return paginatePayload("staff", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 3: PARENT & FAMILY REPORTS (9 sub-reports)
// -------------------------------------------------------------
export async function fetchFamilyReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [familiesRes, studentsRes] = await Promise.all([
    actor.supabase.from("families").select(`
      id,
      family_id,
      admission_date,
      father_name,
      father_cnic,
      father_mobile,
      father_whatsapp,
      father_email,
      father_address,
      father_occupation,
      mother_name,
      mother_cnic,
      mother_mobile,
      mother_whatsapp,
      mother_address,
      mother_occupation
    `),
    actor.supabase.from("students").select("id, family_id, first_name, last_name, admission_number, student_status"),
  ]);

  if (familiesRes.error) {
    return makeErrorPayload("families", subReport, "Unable to query families: " + familiesRes.error.message);
  }

  const studentsByFamily = new Map<string, Array<{ name: string; number: string; status: string }>>();
  for (const s of studentsRes.data || []) {
    if (s.family_id) {
      const arr = studentsByFamily.get(s.family_id) || [];
      arr.push({
        name: `${s.first_name || ""} ${s.last_name || ""}`.trim(),
        number: s.admission_number,
        status: s.student_status,
      });
      studentsByFamily.set(s.family_id, arr);
    }
  }

  let rows = (familiesRes.data || []).map((fam) => {
    const linked = studentsByFamily.get(fam.id) || [];
    return {
      id: fam.id,
      family_id: fam.family_id || "-",
      admission_date: fam.admission_date || "-",
      father_name: fam.father_name || "-",
      father_cnic: fam.father_cnic || "-",
      father_mobile: fam.father_mobile || "-",
      father_whatsapp: fam.father_whatsapp || "-",
      father_email: fam.father_email || "-", // Only father email!
      father_address: fam.father_address || "-",
      father_occupation: fam.father_occupation || "-",
      mother_name: fam.mother_name || "-",
      mother_cnic: fam.mother_cnic || "-",
      mother_mobile: fam.mother_mobile || "-",
      mother_whatsapp: fam.mother_whatsapp || "-",
      mother_address: fam.mother_address || "-",
      mother_occupation: fam.mother_occupation || "-",
      linked_students_count: linked.length,
      linked_students_summary: linked.map((s) => `${s.name} (${s.number})`).join(", ") || "No linked students",
      is_linked: linked.length > 0,
    };
  });

  if (filters.startDate) rows = rows.filter((r) => r.admission_date >= filters.startDate!);
  if (filters.endDate) rows = rows.filter((r) => r.admission_date <= filters.endDate!);
  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.family_id.toLowerCase().includes(q) ||
        r.father_name.toLowerCase().includes(q) ||
        r.mother_name.toLowerCase().includes(q) ||
        r.father_mobile.includes(q) ||
        r.father_cnic.includes(q) ||
        r.father_email.toLowerCase().includes(q)
    );
  }

  let title = "Family Directory";
  let description = "Comprehensive registry of student households and verified guardian profiles.";
  if (subReport === "father-info") {
    title = "Father Information Report";
    description = "Paternal guardian details including CNIC, occupation, and residential address.";
  } else if (subReport === "mother-info") {
    title = "Mother Information Report";
    description = "Maternal guardian profiles, contact numbers, and registered occupations.";
  } else if (subReport === "father-contact") {
    title = "Father Contact Report";
    description = "Communication directory of father phone numbers, WhatsApp, and email addresses.";
  } else if (subReport === "mother-contact") {
    title = "Mother Contact Report";
    description = "Communication directory of mother phone numbers and WhatsApp contacts.";
  } else if (subReport === "registration") {
    title = "Family Registration Report";
    description = "Chronological log of family enrollments sorted by admission date.";
    rows.sort((a, b) => b.admission_date.localeCompare(a.admission_date));
  } else if (subReport === "linked") {
    title = "Linked Families Report";
    description = "Families actively linked with enrolled students at the campus.";
    rows = rows.filter((r) => r.is_linked);
  } else if (subReport === "unlinked") {
    title = "Unlinked Families Report";
    description = "Registered family accounts with no active student enrollments.";
    rows = rows.filter((r) => !r.is_linked);
  } else if (subReport === "family-students") {
    title = "Family-wise Students Roster";
    description = "Listing of family units showing all registered children and students.";
    rows = rows.filter((r) => r.is_linked);
  }

  let columns: ReportColumn[] = [];
  if (subReport === "father-info" || subReport === "father-contact") {
    columns = [
      { key: "family_id", label: "Family ID" },
      { key: "father_name", label: "Father Name" },
      { key: "father_cnic", label: "CNIC" },
      { key: "father_mobile", label: "Mobile" },
      { key: "father_whatsapp", label: "WhatsApp" },
      { key: "father_email", label: "Father Email" },
      { key: "father_occupation", label: "Occupation" },
      { key: "linked_students_count", label: "Students", align: "center" },
    ];
  } else if (subReport === "mother-info" || subReport === "mother-contact") {
    columns = [
      { key: "family_id", label: "Family ID" },
      { key: "mother_name", label: "Mother Name" },
      { key: "mother_cnic", label: "CNIC" },
      { key: "mother_mobile", label: "Mobile" },
      { key: "mother_whatsapp", label: "WhatsApp" },
      { key: "mother_occupation", label: "Occupation" },
      { key: "linked_students_count", label: "Students", align: "center" },
    ];
  } else {
    columns = [
      { key: "family_id", label: "Family ID" },
      { key: "father_name", label: "Father Name" },
      { key: "father_mobile", label: "Father Phone" },
      { key: "father_email", label: "Father Email" },
      { key: "mother_name", label: "Mother Name" },
      { key: "mother_mobile", label: "Mother Phone" },
      { key: "admission_date", label: "Registration Date", format: "date" },
      { key: "linked_students_count", label: "Children Enrolled", align: "center" },
      { key: "linked_students_summary", label: "Enrolled Students" },
    ];
  }

  return paginatePayload("families", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 4: STUDENT ATTENDANCE REPORTS (11 sub-reports)
// -------------------------------------------------------------
export async function fetchStudentAttendanceReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [sessionsRes, classesRes, sectionsRes, studentsRes] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id, session_name"),
    actor.supabase.from("classes").select("id, class_name"),
    actor.supabase.from("sections").select("id, section_name"),
    actor.supabase.from("students").select("id, admission_number, first_name, last_name"),
  ]);

  const classMap = new Map((classesRes.data || []).map((c) => [c.id, c.class_name]));
  const sectionMap = new Map((sectionsRes.data || []).map((s) => [s.id, s.section_name]));
  const sessionMap = new Map((sessionsRes.data || []).map((s) => [s.id, s.session_name]));
  const studentMap = new Map((studentsRes.data || []).map((st) => [
    st.id,
    { name: `${st.first_name || ""} ${st.last_name || ""}`.trim(), number: st.admission_number },
  ]));

  let sessionQuery = actor.supabase
    .from("attendance_sessions")
    .select(`
      id,
      academic_session_id,
      class_id,
      section_id,
      attendance_date,
      marking_method,
      attendance_records(
        id,
        student_id,
        attendance_status,
        remarks
      )
    `);

  if (filters.academicSessionId) sessionQuery = sessionQuery.eq("academic_session_id", filters.academicSessionId);
  if (filters.classId) sessionQuery = sessionQuery.eq("class_id", filters.classId);
  if (filters.sectionId) sessionQuery = sessionQuery.eq("section_id", filters.sectionId);
  if (filters.startDate) sessionQuery = sessionQuery.gte("attendance_date", filters.startDate);
  if (filters.endDate) sessionQuery = sessionQuery.lte("attendance_date", filters.endDate);

  const { data: attSessions, error } = await sessionQuery;
  if (error) {
    return makeErrorPayload("student-attendance", subReport, "Unable to query attendance: " + error.message);
  }

  const rawSessions = attSessions || [];

  let rows: Record<string, unknown>[] = [];
  let title = "Daily Attendance Report";
  let description = "Day-to-day student attendance logs with present, absent, late, and leave counts.";

  if (subReport === "student-wise" || subReport === "percentage" || subReport === "low-attendance") {
    // Aggregate by student
    const studentAgg = new Map<string, { present: number; absent: number; late: number; leave: number; total: number; class_id: string; section_id: string }>();
    for (const sess of rawSessions) {
      for (const rec of (sess.attendance_records || []) as Array<{ student_id: string; attendance_status: string }>) {
        const cur = studentAgg.get(rec.student_id) || {
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
          total: 0,
          class_id: sess.class_id,
          section_id: sess.section_id,
        };
        cur.total++;
        if (rec.attendance_status === "present") cur.present++;
        else if (rec.attendance_status === "absent") cur.absent++;
        else if (rec.attendance_status === "late") cur.late++;
        else if (rec.attendance_status === "leave") cur.leave++;
        studentAgg.set(rec.student_id, cur);
      }
    }

    rows = Array.from(studentAgg.entries()).map(([sid, data]) => {
      const st = studentMap.get(sid);
      const pct = data.total > 0 ? Math.round(((data.present + data.late) / data.total) * 100) : 0;
      return {
        id: sid,
        admission_number: st?.number || "-",
        name: st?.name || "-",
        class_name: classMap.get(data.class_id) || "-",
        section_name: sectionMap.get(data.section_id) || "-",
        total_days: data.total,
        present: data.present,
        absent: data.absent,
        late: data.late,
        leave: data.leave,
        percentage: `${pct}%`,
        pct_value: pct,
        status: pct >= 75 ? "Satisfactory" : "Defaulter",
      };
    });

    if (subReport === "low-attendance") {
      title = "Low Attendance Students (<75%)";
      description = "Identifies students failing to meet mandatory 75% attendance threshold.";
      rows = rows.filter((r) => (r.pct_value as number) < 75);
    } else {
      title = "Student-wise Attendance Summary";
      description = "Cumulative attendance metrics and percentages calculated per student.";
    }
  } else if (subReport === "class-wise") {
    title = "Class-wise Attendance Report";
    description = "Aggregated attendance performance summarized across classes.";
    const classAgg = new Map<string, { present: number; absent: number; late: number; leave: number; total: number }>();
    for (const sess of rawSessions) {
      const cur = classAgg.get(sess.class_id) || { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
      for (const rec of (sess.attendance_records || []) as Array<{ attendance_status: string }>) {
        cur.total++;
        if (rec.attendance_status === "present") cur.present++;
        else if (rec.attendance_status === "absent") cur.absent++;
        else if (rec.attendance_status === "late") cur.late++;
        else if (rec.attendance_status === "leave") cur.leave++;
      }
      classAgg.set(sess.class_id, cur);
    }
    rows = Array.from(classAgg.entries()).map(([cid, data]) => {
      const pct = data.total > 0 ? Math.round(((data.present + data.late) / data.total) * 100) : 0;
      return {
        id: cid,
        class_name: classMap.get(cid) || "-",
        total_records: data.total,
        present: data.present,
        absent: data.absent,
        late: data.late,
        leave: data.leave,
        attendance_percentage: `${pct}%`,
      };
    });
  } else if (subReport === "marking-method") {
    title = "Manual vs QR Attendance Summary";
    description = "Audit of attendance recording methods used across sessions.";
    const methodAgg = new Map<string, number>();
    for (const sess of rawSessions) {
      const m = sess.marking_method || "manual";
      methodAgg.set(m, (methodAgg.get(m) || 0) + 1);
    }
    rows = Array.from(methodAgg.entries()).map(([m, cnt]) => ({
      id: m,
      method: m.toUpperCase(),
      session_count: cnt,
    }));
  } else {
    // Daily / Register / Status Breakdown
    rows = rawSessions.map((sess) => {
      const recs = (sess.attendance_records || []) as Array<{ attendance_status: string }>;
      const total = recs.length;
      const pres = recs.filter((r) => r.attendance_status === "present").length;
      const abs = recs.filter((r) => r.attendance_status === "absent").length;
      const late = recs.filter((r) => r.attendance_status === "late").length;
      const leave = recs.filter((r) => r.attendance_status === "leave").length;
      const pct = total > 0 ? Math.round(((pres + late) / total) * 100) : 0;
      return {
        id: sess.id,
        attendance_date: sess.attendance_date,
        class_name: classMap.get(sess.class_id) || "-",
        section_name: sectionMap.get(sess.section_id) || "-",
        session_name: sessionMap.get(sess.academic_session_id) || "-",
        total_enrolled: total,
        present: pres,
        absent: abs,
        late: late,
        leave: leave,
        attendance_percentage: `${pct}%`,
        marking_method: (sess.marking_method || "manual").toUpperCase(),
      };
    });
    rows.sort((a, b) => (b.attendance_date as string).localeCompare(a.attendance_date as string));
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  let columns: ReportColumn[] = [];
  if (subReport === "student-wise" || subReport === "percentage" || subReport === "low-attendance") {
    columns = [
      { key: "admission_number", label: "Admission #" },
      { key: "name", label: "Student Name" },
      { key: "class_name", label: "Class" },
      { key: "section_name", label: "Section" },
      { key: "total_days", label: "Total Sessions", align: "center" },
      { key: "present", label: "Present", align: "center" },
      { key: "absent", label: "Absent", align: "center" },
      { key: "late", label: "Late", align: "center" },
      { key: "leave", label: "Leave", align: "center" },
      { key: "percentage", label: "Attendance %", align: "right" },
      { key: "status", label: "Status", format: "badge" },
    ];
  } else if (subReport === "class-wise") {
    columns = [
      { key: "class_name", label: "Class" },
      { key: "total_records", label: "Total Records", align: "center" },
      { key: "present", label: "Present", align: "center" },
      { key: "absent", label: "Absent", align: "center" },
      { key: "late", label: "Late", align: "center" },
      { key: "leave", label: "Leave", align: "center" },
      { key: "attendance_percentage", label: "Attendance %", align: "right" },
    ];
  } else {
    columns = [
      { key: "attendance_date", label: "Date", format: "date" },
      { key: "class_name", label: "Class" },
      { key: "section_name", label: "Section" },
      { key: "total_enrolled", label: "Total Roster", align: "center" },
      { key: "present", label: "Present", align: "center" },
      { key: "absent", label: "Absent", align: "center" },
      { key: "late", label: "Late", align: "center" },
      { key: "leave", label: "Leave", align: "center" },
      { key: "attendance_percentage", label: "Attendance %", align: "right" },
      { key: "marking_method", label: "Method" },
    ];
  }

  return paginatePayload("student-attendance", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 5: STAFF ATTENDANCE REPORTS (7 sub-reports)
// -------------------------------------------------------------
export async function fetchStaffAttendanceReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [staffRes, deptRes] = await Promise.all([
    actor.supabase.from("staff").select("id, employee_number, first_name, last_name, department_id"),
    actor.supabase.from("departments").select("id, department_name"),
  ]);

  const deptMap = new Map((deptRes.data || []).map((d) => [d.id, d.department_name]));
  const staffMap = new Map((staffRes.data || []).map((st) => [
    st.id,
    {
      name: `${st.first_name || ""} ${st.last_name || ""}`.trim(),
      number: st.employee_number,
      dept: st.department_id ? deptMap.get(st.department_id) || "-" : "-",
    },
  ]));

  let query = actor.supabase
    .from("teacher_attendance_sessions")
    .select(`
      id,
      attendance_date,
      teacher_attendance_records(
        id,
        staff_id,
        attendance_status,
        remarks
      )
    `);

  if (filters.startDate) query = query.gte("attendance_date", filters.startDate);
  if (filters.endDate) query = query.lte("attendance_date", filters.endDate);

  const { data: sessions, error } = await query;
  if (error) {
    return makeErrorPayload("staff-attendance", subReport, "Unable to query staff attendance: " + error.message);
  }

  const rawSessions = sessions || [];
  let rows: Record<string, unknown>[] = [];
  let title = "Daily Staff Attendance";
  let description = "Daily teacher and staff clock-in records and statuses.";

  if (subReport === "teacher-wise" || subReport === "percentage") {
    title = "Teacher-wise Attendance Report";
    description = "Cumulative attendance metrics and percentages calculated per faculty member.";
    const agg = new Map<string, { present: number; absent: number; late: number; leave: number; total: number }>();
    for (const s of rawSessions) {
      for (const rec of (s.teacher_attendance_records || []) as Array<{ staff_id: string; attendance_status: string }>) {
        const cur = agg.get(rec.staff_id) || { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
        cur.total++;
        if (rec.attendance_status === "present") cur.present++;
        else if (rec.attendance_status === "absent") cur.absent++;
        else if (rec.attendance_status === "late") cur.late++;
        else if (rec.attendance_status === "leave") cur.leave++;
        agg.set(rec.staff_id, cur);
      }
    }
    rows = Array.from(agg.entries()).map(([sid, data]) => {
      const st = staffMap.get(sid);
      const pct = data.total > 0 ? Math.round(((data.present + data.late) / data.total) * 100) : 0;
      return {
        id: sid,
        employee_number: st?.number || "-",
        name: st?.name || "-",
        department: st?.dept || "-",
        total_sessions: data.total,
        present: data.present,
        absent: data.absent,
        late: data.late,
        leave: data.leave,
        percentage: `${pct}%`,
      };
    });
  } else {
    rows = rawSessions.map((sess) => {
      const recs = (sess.teacher_attendance_records || []) as Array<{ attendance_status: string }>;
      const total = recs.length;
      const pres = recs.filter((r) => r.attendance_status === "present").length;
      const abs = recs.filter((r) => r.attendance_status === "absent").length;
      const late = recs.filter((r) => r.attendance_status === "late").length;
      const leave = recs.filter((r) => r.attendance_status === "leave").length;
      const pct = total > 0 ? Math.round(((pres + late) / total) * 100) : 0;
      return {
        id: sess.id,
        attendance_date: sess.attendance_date,
        total_staff: total,
        present: pres,
        absent: abs,
        late: late,
        leave: leave,
        percentage: `${pct}%`,
      };
    });
    rows.sort((a, b) => (b.attendance_date as string).localeCompare(a.attendance_date as string));
  }

  const columns: ReportColumn[] = [
    ...(subReport === "teacher-wise"
      ? [
          { key: "employee_number", label: "Employee #" },
          { key: "name", label: "Teacher / Staff Name" },
          { key: "department", label: "Department" },
          { key: "total_sessions", label: "Total Sessions", align: "center" as const },
        ]
      : [
          { key: "attendance_date", label: "Date", format: "date" as const },
          { key: "total_staff", label: "Total Staff", align: "center" as const },
        ]),
    { key: "present", label: "Present", align: "center" },
    { key: "absent", label: "Absent", align: "center" },
    { key: "late", label: "Late", align: "center" },
    { key: "leave", label: "Leave", align: "center" },
    { key: "percentage", label: "Attendance %", align: "right" },
  ];

  return paginatePayload("staff-attendance", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 6: FEE REPORTS (16 sub-reports)
// -------------------------------------------------------------
export async function fetchFeeReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [studentsRes] = await Promise.all([
    actor.supabase.from("students").select("id, admission_number, first_name, last_name, family_id"),
  ]);

  const studentMap = new Map((studentsRes.data || []).map((s) => [
    s.id,
    { name: `${s.first_name || ""} ${s.last_name || ""}`.trim(), number: s.admission_number, familyId: s.family_id },
  ]));
  // Route between payment-centric reports and invoice/outstanding reports
  const isPaymentCentric = [
    "daily-collection",
    "monthly-collection",
    "annual-collection",
    "student-collection",
    "payment-methods",
    "receipt-register",
  ].includes(subReport);

  let title = "Fee Collection Report";
  let description = "Real financial records of fee collections received by the school.";
  let rows: Record<string, unknown>[] = [];
  let columns: ReportColumn[] = [];

  if (isPaymentCentric) {
    let pQuery = actor.supabase.from("fee_payments").select(`
      id,
      receipt_number,
      payment_date,
      student_id,
      amount_paid,
      payment_method,
      transaction_reference
    `);
    if (filters.paymentMethod) pQuery = pQuery.eq("payment_method", filters.paymentMethod.toLowerCase());
    if (filters.startDate) pQuery = pQuery.gte("payment_date", filters.startDate);
    if (filters.endDate) pQuery = pQuery.lte("payment_date", filters.endDate);

    const { data: payments, error } = await pQuery;
    if (error) {
      return makeErrorPayload("fees", subReport, "Unable to query fee payments: " + error.message);
    }

    rows = (payments || []).map((p) => {
      const st = studentMap.get(p.student_id);
      return {
        id: p.id,
        payment_number: p.receipt_number,
        receipt_number: p.receipt_number,
        payment_date: p.payment_date,
        student_name: st?.name || "-",
        admission_number: st?.number || "-",
        payment_method: (p.payment_method || "cash").toUpperCase(),
        reference: p.transaction_reference || "-",
        amount: Number(p.amount_paid || 0),
        amount_formatted: formatPKR(Number(p.amount_paid || 0)),
      };
    });

    if (subReport === "daily-collection") {
      title = "Daily Fee Collection";
      description = "Day-to-day fee collection records and transactions.";
      rows.sort((a, b) => (b.payment_date as string).localeCompare(a.payment_date as string));
    } else if (subReport === "monthly-collection") {
      title = "Monthly Fee Collection";
      description = "Aggregated monthly financial intake across all payment modes.";
    } else if (subReport === "payment-methods") {
      title = "Payment Method Breakdown";
      description = "Collections grouped by Cash, Bank Transfer, Cheque, or Online.";
      rows.sort((a, b) => (a.payment_method as string).localeCompare(b.payment_method as string));
    } else if (subReport === "receipt-register") {
      title = "Receipt Register";
      description = "Audit trail of issued receipt numbers (e.g., TCSS-Receipt-10000).";
      rows.sort((a, b) => (b.payment_number as string).localeCompare(a.payment_number as string));
    }

    columns = [
      { key: "payment_number", label: "Payment #" },
      { key: "receipt_number", label: "Receipt #" },
      { key: "payment_date", label: "Date", format: "date" },
      { key: "student_name", label: "Student Name" },
      { key: "admission_number", label: "Admission #" },
      { key: "payment_method", label: "Payment Method" },
      { key: "reference", label: "Reference #" },
      { key: "amount_formatted", label: "Amount (PKR)", align: "right" },
    ];
  } else {
    // Invoice-centric: unpaid, paid, overdue, fee defaulters, aging
    let invQuery = actor.supabase.from("fee_invoices").select(`
      id,
      invoice_number,
      student_id,
      issue_date,
      due_date,
      total_amount,
      paid_amount,
      balance_due,
      status
    `);

    if (filters.status) invQuery = invQuery.eq("status", filters.status);
    if (filters.startDate) invQuery = invQuery.gte("issue_date", filters.startDate);
    if (filters.endDate) invQuery = invQuery.lte("issue_date", filters.endDate);

    const { data: invoices, error } = await invQuery;
    if (error) {
      return makeErrorPayload("fees", subReport, "Unable to query fee invoices: " + error.message);
    }

    const todayStr = localDateOnly();

    rows = (invoices || []).map((inv) => {
      const st = studentMap.get(inv.student_id);
      const total = Number(inv.total_amount || 0);
      const paid = Number(inv.paid_amount || 0);
      const balance = Number(inv.balance_due || 0);
      const isOverdue = balance > 0 && inv.due_date < todayStr;
      const daysOverdue = isOverdue
        ? dateOnlyDaysBetween(inv.due_date, todayStr)
        : 0;

      let agingBucket = "Current";
      if (daysOverdue > 90) agingBucket = "90+ Days";
      else if (daysOverdue > 60) agingBucket = "60-90 Days";
      else if (daysOverdue > 30) agingBucket = "30-60 Days";
      else if (daysOverdue > 0) agingBucket = "1-30 Days";

      return {
        id: inv.id,
        invoice_number: inv.invoice_number,
        student_name: st?.name || "-",
        admission_number: st?.number || "-",
        class_name: "-",
        session_name: "-",
        issue_date: inv.issue_date,
        due_date: inv.due_date,
        total_amount: total,
        total_amount_formatted: formatPKR(total),
        paid_amount: paid,
        paid_amount_formatted: formatPKR(paid),
        balance: balance,
        balance_formatted: formatPKR(balance),
        status: inv.status,
        days_overdue: daysOverdue,
        aging_bucket: agingBucket,
      };
    });

    if (subReport === "unpaid-invoices") {
      title = "Unpaid Invoices Register";
      description = "All issued invoices with zero collected payment.";
      rows = rows.filter((r) => (r.balance as number) > 0 && (r.paid_amount as number) === 0);
    } else if (subReport === "paid-invoices") {
      title = "Fully Paid Invoices Register";
      description = "Invoices where dues have been completely cleared.";
      rows = rows.filter((r) => (r.status as string) === "paid" || (r.balance as number) === 0);
    } else if (subReport === "partial-payments") {
      title = "Partial Payments Report";
      description = "Invoices with partial payments and remaining outstanding balances.";
      rows = rows.filter((r) => (r.paid_amount as number) > 0 && (r.balance as number) > 0);
    } else if (subReport === "overdue-fees" || subReport === "fee-defaulters") {
      title = "Fee Defaulters & Overdue Invoices";
      description = "Overdue tuition and fee accounts beyond the statutory due date.";
      rows = rows.filter((r) => (r.days_overdue as number) > 0);
      rows.sort((a, b) => (b.days_overdue as number) - (a.days_overdue as number));
    } else if (subReport === "fee-aging") {
      title = "Fee Aging Analysis (30 / 60 / 90+ Days)";
      description = "Aged accounts receivable categorized into 30, 60, and 90+ day aging bands.";
      rows = rows.filter((r) => (r.balance as number) > 0);
      rows.sort((a, b) => (b.days_overdue as number) - (a.days_overdue as number));
    } else if (subReport === "cancelled-voided") {
      title = "Cancelled / Voided Financial Records";
      description = "Preserved audit record of voided invoices and historical adjustments.";
      rows = rows.filter((r) => r.status === "cancelled" || r.status === "voided");
    } else {
      title = "Fee Invoice Register";
      description = "Complete audit register of all generated invoices and vouchers.";
    }

    columns = [
      { key: "invoice_number", label: "Invoice #" },
      { key: "student_name", label: "Student Name" },
      { key: "admission_number", label: "Admission #" },
      { key: "class_name", label: "Class" },
      { key: "issue_date", label: "Issue Date", format: "date" },
      { key: "due_date", label: "Due Date", format: "date" },
      { key: "total_amount_formatted", label: "Total Amount", align: "right" },
      { key: "paid_amount_formatted", label: "Paid", align: "right" },
      { key: "balance_formatted", label: "Outstanding", align: "right" },
      { key: "status", label: "Status", format: "badge" },
      ...(subReport === "fee-aging" ? [{ key: "aging_bucket", label: "Aging Band", align: "center" as const }] : []),
    ];
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  const totalSum = rows.reduce((acc, r) => acc + Number(r.amount || r.total_amount || 0), 0);
  const summary = {
    "Total Records": rows.length,
    "Aggregated Financial Amount": formatPKR(totalSum),
  };

  return paginatePayload("fees", subReport, title, description, columns, rows, page, pageSize, filters, summary);
}

// -------------------------------------------------------------
// CATEGORY 7: EXPENSE REPORTS (7 sub-reports - Standalone)
// -------------------------------------------------------------
export async function fetchExpenseReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const { data: categories } = await actor.supabase.from("expense_categories").select("id, category_name");
  const catMap = new Map((categories || []).map((c) => [c.id, c.category_name]));

  let query = actor.supabase.from("expenses").select(`
    id,
    expense_number,
    expense_date,
    category_id,
    expense_title,
    description,
    amount,
    paid_to,
    payment_method,
    reference_number,
    remarks
  `);

  if (filters.startDate) query = query.gte("expense_date", filters.startDate);
  if (filters.endDate) query = query.lte("expense_date", filters.endDate);
  if (filters.paymentMethod) query = query.eq("payment_method", filters.paymentMethod.toUpperCase());

  const { data: expenses, error } = await query;
  if (error) {
    return makeErrorPayload("expenses", subReport, "Unable to query expenses: " + error.message);
  }

  let rows = (expenses || []).map((e) => ({
    id: e.id,
    expense_number: e.expense_number,
    expense_date: e.expense_date,
    category_name: e.category_id ? catMap.get(e.category_id) || "-" : "-",
    category_id: e.category_id || "",
    expense_title: e.expense_title,
    paid_to: e.paid_to || "-",
    payment_method: e.payment_method ? e.payment_method.toUpperCase() : "CASH",
    reference_number: e.reference_number || "-",
    amount: Number(e.amount || 0),
    amount_formatted: formatPKR(Number(e.amount || 0)),
    remarks: e.remarks || "-",
  }));

  let title = "Expense Register";
  let description = "Real financial disbursements recorded under the Expense Management module.";

  if (subReport === "daily") {
    title = "Daily Expense Report";
    description = "Daily operational expenditures and payments.";
    rows.sort((a, b) => (b.expense_date as string).localeCompare(a.expense_date as string));
  } else if (subReport === "monthly") {
    title = "Monthly Expense Report";
    description = "Monthly aggregated expenses organized by date.";
  } else if (subReport === "annual") {
    title = "Annual Expense Report";
    description = "Fiscal year expense totals and disbursements.";
  } else if (subReport === "category-wise") {
    title = "Category-wise Expense Report";
    description = "Expenditures grouped by utility, maintenance, stationery, or operational category.";
    rows.sort((a, b) => (a.category_name as string).localeCompare(b.category_name as string));
  } else if (subReport === "payment-method") {
    title = "Payment Method Expense Report";
    description = "Disbursements analyzed across Cash, Cheque, and Bank Transfer modes.";
    rows.sort((a, b) => (a.payment_method as string).localeCompare(b.payment_method as string));
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  const totalExpenseSum = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const summary = {
    "Total Expenses": rows.length,
    "Total Amount Disbursed": formatPKR(totalExpenseSum),
  };

  const columns: ReportColumn[] = [
    { key: "expense_number", label: "Expense #" },
    { key: "expense_date", label: "Date", format: "date" },
    { key: "category_name", label: "Category" },
    { key: "expense_title", label: "Title / Description" },
    { key: "paid_to", label: "Paid To" },
    { key: "payment_method", label: "Payment Method" },
    { key: "reference_number", label: "Reference #" },
    { key: "amount_formatted", label: "Amount (PKR)", align: "right" },
  ];

  return paginatePayload("expenses", subReport, title, description, columns, rows, page, pageSize, filters, summary);
}

// -------------------------------------------------------------
// CATEGORY 8: EXAMINATION & RESULTS REPORTS (11 sub-reports)
// -------------------------------------------------------------
export async function fetchExamReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  const [classesRes, sessionsRes] = await Promise.all([
    actor.supabase.from("classes").select("id, class_name"),
    actor.supabase.from("academic_sessions").select("id, session_name"),
  ]);

  const classMap = new Map((classesRes.data || []).map((c) => [c.id, c.class_name]));
  const sessionMap = new Map((sessionsRes.data || []).map((s) => [s.id, s.session_name]));

  let query = actor.supabase.from("examinations").select(`
    id,
    exam_name,
    academic_session_id,
    class_id,
    start_date,
    end_date,
    result_date,
    exam_status,
    exam_subjects(
      id,
      subject_id,
      total_marks,
      passing_marks,
      exam_results(
        id,
        student_id,
        obtained_marks,
        is_absent
      )
    )
  `);

  if (filters.academicSessionId) query = query.eq("academic_session_id", filters.academicSessionId);
  if (filters.classId) query = query.eq("class_id", filters.classId);
  if (filters.status) query = query.eq("exam_status", filters.status);

  const { data: exams, error } = await query;
  if (error) {
    return makeErrorPayload("examinations", subReport, "Unable to query examinations: " + error.message);
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  let rows: Record<string, unknown>[] = [];
  let title = "Examination Schedule";
  let description = "Academic evaluation calendar and scheduled examinations.";

  rows = (exams || []).map((ex) => {
    const subjects = (ex.exam_subjects || []) as Array<{
      id: string;
      total_marks: number;
      passing_marks: number;
      exam_results?: Array<{ obtained_marks: number; is_absent: boolean }>;
    }>;

    let totalStudents = 0;
    let totalMarksSum = 0;
    let obtainedMarksSum = 0;
    let passCount = 0;
    let failCount = 0;

    for (const subj of subjects) {
      totalMarksSum += Number(subj.total_marks || 0);
      const res = subj.exam_results || [];
      for (const r of res) {
        totalStudents++;
        if (!r.is_absent) {
          obtainedMarksSum += Number(r.obtained_marks || 0);
          if (Number(r.obtained_marks || 0) >= Number(subj.passing_marks || 0)) {
            passCount++;
          } else {
            failCount++;
          }
        } else {
          failCount++;
        }
      }
    }

    const avgPct = totalMarksSum > 0 && totalStudents > 0
      ? Math.round((obtainedMarksSum / (totalMarksSum * (totalStudents / subjects.length || 1))) * 100)
      : 0;

    return {
      id: ex.id,
      exam_name: ex.exam_name,
      class_name: ex.class_id ? classMap.get(ex.class_id) || "-" : "-",
      session_name: ex.academic_session_id ? sessionMap.get(ex.academic_session_id) || "-" : "-",
      start_date: ex.start_date,
      end_date: ex.end_date,
      result_date: ex.result_date || "-",
      status: ex.exam_status,
      subject_count: subjects.length,
      average_marks: `${avgPct}%`,
      pass_count: passCount,
      fail_count: failCount,
      is_upcoming: ex.start_date > todayStr,
      is_completed: ex.exam_status === "completed" || ex.end_date < todayStr,
    };
  });

  if (subReport === "upcoming") {
    title = "Upcoming Examinations";
    description = "Examinations scheduled for upcoming dates.";
    rows = rows.filter((r) => r.is_upcoming);
  } else if (subReport === "completed") {
    title = "Completed Examinations";
    description = "Examinations that have successfully concluded.";
    rows = rows.filter((r) => r.is_completed);
  } else if (subReport === "pass-fail") {
    title = "Pass / Fail Analysis";
    description = "Evaluation of passing rates and academic deficiencies.";
  } else if (subReport === "statistics") {
    title = "Examination Statistics";
    description = "Statistical summary of candidate performance.";
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  const columns: ReportColumn[] = [
    { key: "exam_name", label: "Examination" },
    { key: "class_name", label: "Class" },
    { key: "session_name", label: "Academic Session" },
    { key: "start_date", label: "Start Date", format: "date" },
    { key: "end_date", label: "End Date", format: "date" },
    { key: "result_date", label: "Result Date", format: "date" },
    { key: "subject_count", label: "Subjects", align: "center" },
    { key: "average_marks", label: "Average Performance", align: "right" },
    { key: "status", label: "Status", format: "badge" },
  ];

  return paginatePayload("examinations", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 9: ID CARD & CERTIFICATE REPORTS (7 sub-reports)
// -------------------------------------------------------------
export async function fetchIdCertReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  let title = "ID Cards & Certificates Issued";
  let description = "Real issuance and print records of student/staff ID documents and certificates.";
  let rows: Record<string, unknown>[] = [];
  let columns: ReportColumn[] = [];

  if (subReport === "certificates" || subReport === "certificates-issued") {
    title = "Certificates Issued Register";
    description = "Official certificates generated from the system with certificate numbers.";

    const { data: certs, error } = await actor.supabase
      .from("issued_certificates")
      .select("id, certificate_number, certificate_type, issue_date, purpose, student_id, academic_session_id");

    if (error && error.code !== "PGRST205") {
      return makeErrorPayload("id-documents", subReport, "Unable to query issued certificates: " + error.message);
    }

    if (!certs || certs.length === 0) {
      return makeEmptyPayload(
        "id-documents",
        subReport,
        title,
        description,
        [
          { key: "certificate_number", label: "Certificate #" },
          { key: "certificate_type", label: "Certificate Type" },
          { key: "issue_date", label: "Issue Date", format: "date" },
          { key: "purpose", label: "Purpose" },
        ],
        "No certificates have been issued yet in the database."
      );
    }

    rows = certs.map((c) => ({
      id: c.id,
      certificate_number: c.certificate_number,
      certificate_type: c.certificate_type,
      issue_date: c.issue_date,
      purpose: c.purpose || "-",
    }));

    columns = [
      { key: "certificate_number", label: "Certificate #" },
      { key: "certificate_type", label: "Certificate Type" },
      { key: "issue_date", label: "Issue Date", format: "date" },
      { key: "purpose", label: "Purpose" },
    ];
  } else {
    // ID Document generation jobs
    const { data: jobs, error } = await actor.supabase
      .from("id_document_jobs")
      .select("id, category, status, selected_count, generated_count, failed_count, created_at");

    if (error) {
      return makeErrorPayload("id-documents", subReport, "Unable to query ID document jobs: " + error.message);
    }

    rows = (jobs || []).map((j) => ({
      id: j.id,
      category: (j.category || "student").toUpperCase(),
      status: j.status,
      selected_count: j.selected_count,
      generated_count: j.generated_count,
      failed_count: j.failed_count,
      created_at: j.created_at,
    }));

    if (subReport === "student-cards") {
      title = "Student ID Card Print History";
      rows = rows.filter((r) => r.category === "STUDENT");
    } else if (subReport === "teacher-cards") {
      title = "Teacher ID Card Print History";
      rows = rows.filter((r) => r.category === "TEACHER");
    } else if (subReport === "parent-cards") {
      title = "Parent ID Card Print History";
      rows = rows.filter((r) => r.category === "PARENT");
    } else if (subReport === "admit-cards") {
      title = "Admit Card Generation History";
      rows = rows.filter((r) => r.category === "ADMIT");
    }

    columns = [
      { key: "category", label: "Document Category" },
      { key: "status", label: "Status", format: "badge" },
      { key: "selected_count", label: "Records Selected", align: "center" },
      { key: "generated_count", label: "Successfully Generated", align: "center" },
      { key: "failed_count", label: "Failed", align: "center" },
      { key: "created_at", label: "Generation Date", format: "datetime" },
    ];
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  return paginatePayload("id-documents", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 10: NOTIFICATIONS REPORTS (7 sub-reports)
// -------------------------------------------------------------
export async function fetchNotificationReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  let query = actor.supabase.from("notifications").select(`
    id,
    notification_type,
    title,
    message,
    recipient_type,
    delivery_status,
    sent_at,
    read_at,
    created_at
  `);

  if (filters.startDate) query = query.gte("created_at", filters.startDate);
  if (filters.endDate) query = query.lte("created_at", filters.endDate);
  if (filters.status) query = query.eq("delivery_status", filters.status);

  const { data: notifications, error } = await query;
  if (error) {
    return makeErrorPayload("notifications", subReport, "Unable to query notifications: " + error.message);
  }

  let rows = (notifications || []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    recipient_type: (n.recipient_type || "all").toUpperCase(),
    notification_type: (n.notification_type || "in_app").toUpperCase(),
    delivery_status: n.delivery_status || "sent",
    read_status: n.read_at ? "Read" : "Unread",
    sent_at: n.sent_at || n.created_at,
    created_at: n.created_at,
  }));

  let title = "Notifications Register";
  const description = "Audit log of all SMS, in-app, and broadcast alerts sent from the system.";

  if (subReport === "sent") {
    title = "Sent Notifications";
    rows = rows.filter((r) => r.delivery_status === "sent" || r.delivery_status === "delivered");
  } else if (subReport === "pending") {
    title = "Pending Notifications";
    rows = rows.filter((r) => r.delivery_status === "pending" || r.delivery_status === "queued");
  } else if (subReport === "failed") {
    title = "Failed Notifications";
    rows = rows.filter((r) => r.delivery_status === "failed");
  } else if (subReport === "role-wise") {
    title = "Role-wise Notification Broadcasts";
    rows.sort((a, b) => (a.recipient_type as string).localeCompare(b.recipient_type as string));
  } else if (subReport === "read-unread") {
    title = "Read / Unread Notification Status";
    rows.sort((a, b) => (a.read_status as string).localeCompare(b.read_status as string));
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  const columns: ReportColumn[] = [
    { key: "title", label: "Subject / Title" },
    { key: "message", label: "Message Body" },
    { key: "recipient_type", label: "Audience Role" },
    { key: "delivery_status", label: "Delivery", format: "badge" },
    { key: "read_status", label: "Read Status", format: "badge" },
    { key: "created_at", label: "Timestamp", format: "datetime" },
  ];

  return paginatePayload("notifications", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 11: SYSTEM & AUDIT REPORTS (8 sub-reports)
// -------------------------------------------------------------
export async function fetchAuditReports(
  actor: ReportsActor,
  subReport: string,
  filters: GlobalFilters
): Promise<ReportResultPayload> {
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));

  let title = "System & Audit Reports";
  let description = "Security and system audit logs tracking actions, logins, and configurations.";
  let rows: Record<string, unknown>[] = [];
  let columns: ReportColumn[] = [];

  if (subReport === "audit-logs" || subReport === "module-activity") {
    title = "Financial & System Audit Logs";
    description = "Audit trail recording sensitive adjustments, financial postings, and system actions.";

    const { data: auditLogs, error } = await actor.supabase
      .from("deleted_fee_records")
      .select("id, original_invoice_id, invoice_number, deletion_reason, deleted_by, deleted_at")
      .order("deleted_at", { ascending: false });

    if (error) {
      return makeErrorPayload("audit", subReport, "Unable to query deleted fee records: " + error.message);
    }

    const logs = auditLogs || [];
    rows = logs.map((l) => ({
      id: l.id,
      action_type: "INVOICE_DELETED",
      entity_type: "fee_invoice",
      entity_id: l.original_invoice_id || "-",
      actor_id: l.deleted_by || "-",
      details: `${l.invoice_number}${l.deletion_reason ? `: ${l.deletion_reason}` : ""}`,
      created_at: l.deleted_at,
    }));

    columns = [
      { key: "action_type", label: "Action", format: "badge" },
      { key: "entity_type", label: "Target Module" },
      { key: "entity_id", label: "Entity ID" },
      { key: "details", label: "Audit Details" },
      { key: "created_at", label: "Timestamp", format: "datetime" },
    ];
  } else {
    // User directory & roles
    title = "User Directory & Access Roles";
    description = "Audit listing of registered administrative and user profiles. Credentials and hashes are strictly protected.";

    const { data: profiles, error } = await actor.supabase
      .from("user_profiles")
      .select("id, full_name, email, is_active, created_at, updated_at");

    if (error) {
      return makeErrorPayload("audit", subReport, "Unable to query user profiles: " + error.message);
    }

    const { data: roles } = await actor.supabase
      .from("user_roles")
      .select("user_id, roles(role_code, role_name)");

    const roleMap = new Map<string, string>();
    for (const r of roles || []) {
      const rd = Array.isArray(r.roles) ? r.roles[0] : r.roles;
      if (rd) roleMap.set(r.user_id, (rd as { role_name?: string }).role_name || (rd as { role_code?: string }).role_code || "-");
    }

    rows = (profiles || []).map((p) => ({
      id: p.id,
      name: p.full_name || "-",
      email: p.email || "-",
      role: roleMap.get(p.id) || "Standard User",
      status: p.is_active ? "Active" : "Inactive",
      created_at: p.created_at || "-",
      last_updated: p.updated_at || "-",
    }));

    if (subReport === "role-users") {
      title = "Role-wise User Directory";
      rows.sort((a, b) => (a.role as string).localeCompare(b.role as string));
    } else if (subReport === "active-inactive-users") {
      title = "Active vs Inactive System Accounts";
      rows.sort((a, b) => (a.status as string).localeCompare(b.status as string));
    }

    columns = [
      { key: "name", label: "User Name" },
      { key: "email", label: "Email" },
      { key: "role", label: "Assigned Role", format: "badge" },
      { key: "status", label: "Account Status", format: "badge" },
      { key: "created_at", label: "Account Created", format: "datetime" },
      { key: "last_updated", label: "Last Profile Update", format: "datetime" },
    ];
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(q))
    );
  }

  return paginatePayload("audit", subReport, title, description, columns, rows, page, pageSize, filters);
}

// -------------------------------------------------------------
// CATEGORY 12: CUSTOM REPORT BUILDER (Safe Predefined Engine)
// -------------------------------------------------------------
export async function executeCustomReport(
  actor: ReportsActor,
  config: CustomReportConfig
): Promise<ReportResultPayload> {
  const category = config.category;
  let basePayload: ReportResultPayload;

  switch (category) {
    case "students":
      basePayload = await fetchStudentReports(actor, "directory", config.filters);
      break;
    case "staff":
      basePayload = await fetchStaffReports(actor, "staff-directory", config.filters);
      break;
    case "families":
      basePayload = await fetchFamilyReports(actor, "directory", config.filters);
      break;
    case "student-attendance":
      basePayload = await fetchStudentAttendanceReports(actor, "daily", config.filters);
      break;
    case "staff-attendance":
      basePayload = await fetchStaffAttendanceReports(actor, "daily", config.filters);
      break;
    case "fees":
      basePayload = await fetchFeeReports(actor, "invoice-register", config.filters);
      break;
    case "expenses":
      basePayload = await fetchExpenseReports(actor, "register", config.filters);
      break;
    case "examinations":
      basePayload = await fetchExamReports(actor, "schedule", config.filters);
      break;
    case "id-documents":
      basePayload = await fetchIdCertReports(actor, "certificates", config.filters);
      break;
    case "notifications":
      basePayload = await fetchNotificationReports(actor, "total", config.filters);
      break;
    case "audit":
      basePayload = await fetchAuditReports(actor, "user-directory", config.filters);
      break;
    default:
      basePayload = await fetchStudentReports(actor, "directory", config.filters);
  }

  // Filter columns based on user selection
  if (config.selectedFields && config.selectedFields.length > 0) {
    basePayload.columns = basePayload.columns.filter((c) =>
      config.selectedFields.includes(c.key)
    );
  }

  // Apply custom sorting
  if (config.sortBy) {
    const dir = config.sortDirection === "desc" ? -1 : 1;
    basePayload.rows.sort((a, b) => {
      const va = a[config.sortBy!];
      const vb = b[config.sortBy!];
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va || "").localeCompare(String(vb || "")) * dir;
    });
  }

  basePayload.title = `Custom Report: ${config.name}`;
  basePayload.description = `Generated customized query report across ${config.category.toUpperCase()} module.`;
  return basePayload;
}

// -------------------------------------------------------------
// HELPER UTILITIES
// -------------------------------------------------------------
function calculateAge(dobStr: string | null | undefined): number | null {
  if (!dobStr) return null;
  const birth = new Date(dobStr);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? age : null;
}

function paginatePayload(
  tab: ReportTab,
  subReport: string,
  title: string,
  description: string,
  columns: ReportColumn[],
  allRows: Record<string, unknown>[],
  page: number,
  pageSize: number,
  filters: GlobalFilters,
  summary?: Record<string, string | number>
): ReportResultPayload {
  const totalRecords = allRows.length;
  const totalPages = Math.ceil(totalRecords / pageSize) || 1;
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pagedRows = allRows.slice(start, start + pageSize);

  return {
    tab,
    subReport,
    title,
    description,
    columns,
    rows: pagedRows,
    totalRecords,
    page: safePage,
    pageSize,
    totalPages,
    summary,
    generatedAt: new Date().toISOString(),
    filtersApplied: filters,
    isDataAvailable: true,
  };
}

function makeEmptyPayload(
  tab: ReportTab,
  subReport: string,
  title: string,
  description: string,
  columns: ReportColumn[],
  reason: string
): ReportResultPayload {
  return {
    tab,
    subReport,
    title,
    description,
    columns,
    rows: [],
    totalRecords: 0,
    page: 1,
    pageSize: 25,
    totalPages: 1,
    generatedAt: new Date().toISOString(),
    filtersApplied: {},
    isDataAvailable: false,
    emptyReason: reason,
  };
}

function makeErrorPayload(
  tab: ReportTab,
  subReport: string,
  errorText: string
): ReportResultPayload {
  return {
    tab,
    subReport,
    title: "Report Query Error",
    description: errorText,
    columns: [],
    rows: [],
    totalRecords: 0,
    page: 1,
    pageSize: 25,
    totalPages: 1,
    generatedAt: new Date().toISOString(),
    filtersApplied: {},
    isDataAvailable: false,
    emptyReason: errorText,
  };
}
