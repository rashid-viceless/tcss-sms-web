"use client";

import {
  LayoutDashboard,
  Users,
  GraduationCap,
  CalendarCheck,
  Wallet,
  CircleDollarSign,
  BookOpen,
  ClipboardList,
  BarChart3,
  Settings,
  Bell,
  Search,
  ChevronDown,
  ArrowUpRight,
  Menu,
  X,
  CreditCard,
  FileText,
  CalendarDays,
  CalendarRange,
  ShieldCheck,
  Lock,
  LogOut,
  AlertCircle,
  Clock,
  BookMarked,
  TrendingUp,
  CheckCircle2,
  CircleAlert,
  CalendarClock,
  MessageSquare,
  RefreshCw,
  ArrowRight,
  GraduationCap as GraduationCapIcon,
} from "lucide-react";

import Image from "next/image";
import Link from "next/link";
import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import NotificationBell from "@/app/notifications/NotificationBell";

const SCHOOL_NAME = "The Creative Schooling System";
const SCHOOL_TAGLINE = "Baldia Town Campus";
const SCHOOL_LOGO_URL = ""; // Optional: "/images/school-logo.png"

type UserProfile = {
  id: string;
  full_name: string;
  email: string;
  profile_photo_url: string | null;
  role_code: string;
  role_name: string;
};

type NavigationItem = {
  label: string;
  icon: typeof LayoutDashboard;
  route?: string;
  children?: NavigationItem[];
};

type NavigationGroup = {
  title: string;
  items: NavigationItem[];
};

type AttendanceSummary = {
  scope: "self" | "school";
  today: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    eligible_teachers: number;
    attendance_percentage: number;
  };
  monthly: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
    reporting_days: number;
  };
  selected_range: {
    attendance_percentage: number;
    date_from: string;
    date_to: string;
  };
  trend: {
    date: string;
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  }[];
};

type TeacherAllocation = {
  id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  class_name?: string;
  section_name?: string | null;
  subject_name?: string;
  session_name?: string;
};

type TimetableEntry = {
  id: string;
  weekday?: {
    day_name?: string;
    day_order?: number;
    is_school_day?: boolean;
  } | null;
  period?: {
    period_name?: string;
    period_number?: number;
    start_time?: string;
    end_time?: string;
    is_break?: boolean;
  } | null;
  class_name?: string;
  section_name?: string | null;
  subject?: string | { subject_name?: string; name?: string } | null;
  room?: string | { room_name?: string; name?: string } | null;
};

type HomeworkAssignment = {
  id: string;
  title: string;
  instructions?: string | null;
  assigned_date?: string;
  due_date?: string | null;
  status?: string;
  class?: { class_name?: string; name?: string } | null;
  section?: { section_name?: string; name?: string } | null;
  subject?: { subject_name?: string; name?: string } | null;
  class_name?: string;
  section_name?: string;
  subject_name?: string;
};

type TeacherDashboardData = {
  attendance: AttendanceSummary | null;
  allocations: TeacherAllocation[];
  timetable: TimetableEntry[];
  homework: HomeworkAssignment[];
};

type ClassBreakdownRow = {
  class_id: string;
  class_name: string;
  total_students: number;
  male_count: number;
  female_count: number;
  present_count: number;
  leave_count: number;
  absent_count: number;
  yesterday_collection: number;
};

type DailyTrendPoint = {
  date: string;
  present: number;
  leave: number;
  absent: number;
  attendance_percentage: number;
};

type DashboardSummaryData = {
  session_name: string;
  collection: {
    total_collected: number;
    today_collection: number;
    yesterday_collection: number;
    current_month_collection: number;
    pending_dues: number;
  };
  student_attendance: {
    total: number;
    male: number;
    female: number;
    present: number;
    leave: number;
    absent: number;
  };
  teacher_attendance: {
    total: number;
    male: number;
    female: number;
    present: number;
    leave: number;
    absent: number;
  };
  daily_trend: DailyTrendPoint[];
  class_breakdown: ClassBreakdownRow[];
};

const EMPTY_DATA: DashboardSummaryData = {
  session_name: "",
  collection: {
    total_collected: 0,
    today_collection: 0,
    yesterday_collection: 0,
    current_month_collection: 0,
    pending_dues: 0,
  },
  student_attendance: {
    total: 0,
    male: 0,
    female: 0,
    present: 0,
    leave: 0,
    absent: 0,
  },
  teacher_attendance: {
    total: 0,
    male: 0,
    female: 0,
    present: 0,
    leave: 0,
    absent: 0,
  },
  daily_trend: [],
  class_breakdown: [],
};

const feeManagementMenu: NavigationItem = {
  label: "Fee Management",
  icon: Wallet,
  children: [
    { label: "Categories & Structures", icon: Settings, route: "/fee-management?tab=setup" },
    { label: "Generate Fees", icon: GraduationCap, route: "/fee-management?tab=generate" },
    { label: "Fee Collection", icon: CircleDollarSign, route: "/fee-management?tab=collect" },
    { label: "Defaulters", icon: FileText, route: "/fee-management?tab=defaulters" },
    { label: "Fee Paid List", icon: CreditCard, route: "/fee-management?tab=paid" },
    { label: "Reports", icon: BarChart3, route: "/fee-management?tab=reports" },
    { label: "Deleted Fee Records", icon: FileText, route: "/fee-management?tab=deleted" },
  ],
};

const adminNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" },
      { label: "Students", icon: GraduationCap, route: "/students" },
      { label: "Admissions", icon: ClipboardList, route: "/admissions" },
      { label: "Registration", icon: FileText, route: "/registrations" },
      { label: "Teachers", icon: Users, route: "/teachers" },
      { label: "Families", icon: Users, route: "/families" },
      { label: "Complaint Box", icon: MessageSquare, route: "/complaints" },
      { label: "Email & Password Management", icon: ShieldCheck, route: "/email-password-management" },
      { label: "ID Cards & Certificates", icon: CreditCard, route: "/id-documents" },
      {
        label: "Parent Leave Management",
        icon: CalendarClock,
        route: "/parent-leave-management",
      },
      {
        label: "Teacher Leave Management",
        icon: CalendarClock,
        route: "/teacher-leave",
      },
    ],
  },
  {
    title: "ACADEMICS",
    items: [
      { label: "Academic Sessions", icon: CalendarRange, route: "/academic-sessions" },
      { label: "Classes & Sections", icon: BookOpen, route: "/classes" },
      { label: "Academic Master Setup", icon: BookOpen, route: "/academic-masters" },
      { label: "Class-Subject Allocation", icon: BookOpen, route: "/class-subjects" },
      { label: "Teacher-Subject Allocation", icon: BookOpen, route: "/teacher-subjects" },
      { label: "Attendance", icon: CalendarCheck, route: "/attendance" },
      { label: "Teacher Attendance", icon: CalendarCheck, route: "/teacher-attendance" },
      { label: "Teacher Attendance QR Scanner", icon: ShieldCheck, route: "/teacher-attendance/qr" },
      { label: "Examinations", icon: ClipboardList, route: "/examinations" },
      { label: "Results", icon: GraduationCap, route: "/results" },
      { label: "Homework", icon: BookOpen, route: "/homework" },
      { label: "Daily Diary", icon: ClipboardList, route: "/daily-diary" },
      { label: "Timetable", icon: CalendarDays, route: "/timetable" },
    ],
  },
  {
    title: "FINANCE & OPERATIONS",
    items: [
      feeManagementMenu,
      { label: "Expense Management", icon: CircleDollarSign, route: "/expenses" },
      { label: "Salary Management", icon: CircleDollarSign, route: "/payroll" },
      { label: "Accounts", icon: CreditCard, route: "/accounts" },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      { label: "Notifications", icon: Bell, route: "/notifications" },
      { label: "Reports & Analytics", icon: BarChart3, route: "/reports" },
      { label: "Student Report", icon: FileText, route: "/student-report" },
      { label: "Settings", icon: Settings, route: "/settings" },
    ],
  },
];

const principalNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [{ label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" }],
  },
  {
    title: "ACADEMICS",
    items: [
      { label: "Academic Master Setup", icon: BookOpen, route: "/academic-masters" },
      { label: "Class-Subject Allocation", icon: BookOpen, route: "/class-subjects" },
      { label: "Teacher-Subject Allocation", icon: BookOpen, route: "/teacher-subjects" },
      { label: "Attendance", icon: CalendarCheck, route: "/attendance" },
      { label: "Teacher Attendance", icon: CalendarCheck, route: "/teacher-attendance" },
      { label: "Teacher Attendance QR Scanner", icon: ShieldCheck, route: "/teacher-attendance/qr" },
      {
        label: "Teacher Leave Management",
        icon: CalendarClock,
        route: "/teacher-leave",
      },
      { label: "Examinations", icon: ClipboardList, route: "/examinations" },
      { label: "Results", icon: GraduationCap, route: "/results" },
      { label: "Homework", icon: ClipboardList, route: "/homework" },
      { label: "Daily Diary", icon: ClipboardList, route: "/daily-diary" },
      { label: "Timetable", icon: CalendarDays, route: "/timetable" },
    ],
  },
  {
    title: "FINANCE & OPERATIONS",
    items: [{ label: "Expense Management", icon: CircleDollarSign, route: "/expenses" }],
  },
  {
    title: "SYSTEM",
    items: [
      { label: "Complaint Box", icon: MessageSquare, route: "/complaints" },
      { label: "Notifications", icon: Bell, route: "/notifications" },
      { label: "Reports & Analytics", icon: BarChart3, route: "/reports" },
      { label: "Student Report", icon: FileText, route: "/student-report" },
    ],
  },
];

const teacherNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [{ label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" }],
  },
  {
    title: "MY ACADEMICS",
    items: [
      { label: "My Classes & Subjects", icon: BookOpen, route: "/teacher-subjects" },
      { label: "My Attendance", icon: CalendarCheck, route: "/teacher-attendance" },
      { label: "Homework & Checking", icon: ClipboardList, route: "/homework" },
      { label: "Timetable", icon: CalendarDays, route: "/timetable" },
    ],
  },
  {
    title: "MY ACCOUNT",
    items: [
      {
        label: "Teacher Leave Management",
        icon: CalendarClock,
        route: "/teacher-leave",
      },
      { label: "Notifications", icon: Bell, route: "/notifications" },
    ],
  },
];

const directorNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [{ label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" }],
  },
  {
    title: "ACADEMICS",
    items: [
      { label: "Teacher-Subject Allocation", icon: BookOpen, route: "/teacher-subjects" },
      { label: "Timetable", icon: CalendarDays, route: "/timetable" },
      { label: "Homework", icon: BookOpen, route: "/homework" },
    ],
  },
  {
    title: "FINANCE & OPERATIONS",
    items: [
      { label: "Expense Management", icon: CircleDollarSign, route: "/expenses" },
      { label: "Salary Management", icon: CircleDollarSign, route: "/payroll" },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      {
        label: "Teacher Leave Management",
        icon: CalendarClock,
        route: "/teacher-leave",
      },
      { label: "Notifications", icon: Bell, route: "/notifications" },
      { label: "Reports & Analytics", icon: BarChart3, route: "/reports" },
      { label: "Student Report", icon: FileText, route: "/student-report" },
    ],
  },
];

const accountantNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [{ label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" }],
  },
  {
    title: "FINANCE & OPERATIONS",
    items: [
      feeManagementMenu,
      { label: "Salary Management", icon: CircleDollarSign, route: "/payroll" },
      { label: "Reports & Analytics", icon: BarChart3, route: "/reports" },
      { label: "Student Report", icon: FileText, route: "/student-report" },
    ],
  },
];

const hrManagerNavigation: NavigationGroup[] = [
  {
    title: "MAIN MENU",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" },
      {
        label: "Teacher Leave Management",
        icon: CalendarClock,
        route: "/teacher-leave",
      },
      { label: "Notifications", icon: Bell, route: "/notifications" },
    ],
  },
];

const MANAGEMENT_MODULES = [
  {
    title: "Fee Collection",
    subtitle: "Vouchers & live receipts",
    href: "/fee-management?tab=collect",
    badgeBg: "bg-emerald-100 text-emerald-700 border-emerald-200",
    bar: "from-emerald-500 to-teal-500",
  },
  {
    title: "Student Fees",
    subtitle: "Generate invoices",
    href: "/fee-management?tab=generate",
    badgeBg: "bg-sky-100 text-sky-700 border-sky-200",
    bar: "from-sky-500 to-blue-600",
  },
  {
    title: "Students",
    subtitle: "Admissions & profiles",
    href: "/students",
    badgeBg: "bg-violet-100 text-violet-700 border-violet-200",
    bar: "from-violet-500 to-purple-600",
  },
  {
    title: "Teachers",
    subtitle: "Faculty & staff directory",
    href: "/teachers",
    badgeBg: "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200",
    bar: "from-fuchsia-500 to-pink-600",
  },
  {
    title: "Classes",
    subtitle: "Grades & sections setup",
    href: "/classes",
    badgeBg: "bg-amber-100 text-amber-700 border-amber-200",
    bar: "from-amber-500 to-orange-500",
  },
  {
    title: "Attendance",
    subtitle: "Daily student & QR logs",
    href: "/attendance",
    badgeBg: "bg-cyan-100 text-cyan-700 border-cyan-200",
    bar: "from-cyan-500 to-teal-600",
  },
  {
    title: "Fee Invoices",
    subtitle: "Billing & outstanding balances",
    href: "/fee-management?tab=defaulters",
    badgeBg: "bg-rose-100 text-rose-700 border-rose-200",
    bar: "from-rose-500 to-red-600",
  },
  {
    title: "Reports",
    subtitle: "Financial & audit reports",
    href: "/reports",
    badgeBg: "bg-indigo-100 text-indigo-700 border-indigo-200",
    bar: "from-indigo-500 to-blue-700",
  },
];

function SchoolLogo({ className = "h-12 w-12" }: { className?: string }) {
  if (SCHOOL_LOGO_URL) {
    return (
      <img
        src={SCHOOL_LOGO_URL}
        alt={SCHOOL_NAME}
        className={`${className} rounded-xl object-contain`}
      />
    );
  }
  return (
    <div
      className={`flex ${className} shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white shadow-md`}
    >
      <svg
        className="h-6 w-6"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      >
        <path d="M22 10L12 5 2 10l10 5 10-5z" />
        <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
      </svg>
    </div>
  );
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : fallback;
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 1000) / 10));
}

function classifyGender(rawGender: unknown): "male" | "female" | "other" {
  const g = String(rawGender ?? "").trim().toLowerCase();
  if (g === "male" || g === "m" || g === "boy" || g === "man") return "male";
  if (g === "female" || g === "f" || g === "girl" || g === "woman") return "female";
  return "other";
}

function extractRecords(payload: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object")
    );
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const k of keys) {
      if (Array.isArray(obj[k])) {
        return (obj[k] as unknown[]).filter(
          (item): item is Record<string, unknown> =>
            Boolean(item && typeof item === "object")
        );
      }
    }
  }
  return [];
}

function shiftDateIso(dateIso: string, deltaDays: number): string {
  const m = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateIso;
  const d = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function clampDate(d: string, minD?: string, maxD?: string): string {
  let out = d;
  if (minD && /^\d{4}-\d{2}-\d{2}$/.test(minD) && out < minD) out = minD;
  if (maxD && /^\d{4}-\d{2}-\d{2}$/.test(maxD) && out > maxD) out = maxD;
  return out;
}

function fmtRs(val: number): string {
  return `Rs. ${Math.max(0, Number(val || 0)).toLocaleString("en-PK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getLocalDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value || "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getTodayName() {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: "Asia/Karachi",
  }).format(new Date()).toLowerCase();
}

function getSubjectName(value: TimetableEntry["subject"]) {
  if (typeof value === "string") return value;

  return value?.subject_name || value?.name || "Subject";
}

function getRoomName(value: TimetableEntry["room"]) {
  if (typeof value === "string") return value;

  return value?.room_name || value?.name || "";
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  let data: unknown;

  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : "Unable to load dashboard information.";

    throw new Error(message);
  }

  return data as T;
}

async function requestDashboardSummary(dateStr: string): Promise<{
  nextData: DashboardSummaryData;
  warning: string | null;
}> {
  const yesterdayStr = shiftDateIso(dateStr, -1);
  const monthStr = dateStr.slice(0, 7);

  const safeJson = async (url: string) => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  };

  const sessionsPayload = await safeJson("/api/academic-sessions");
  const sessionsList = extractRecords(sessionsPayload, ["sessions", "data"]);

  const activeSession =
    sessionsList.find((s) => Boolean(s.is_active)) || sessionsList[0] || null;

  const sessionId = activeSession?.id ? String(activeSession.id) : "";
  const sessionName = activeSession?.session_name
    ? String(activeSession.session_name)
    : "Current Session";
  const sessionStart =
    typeof activeSession?.start_date === "string"
      ? activeSession.start_date.slice(0, 10)
      : undefined;
  const sessionEnd =
    typeof activeSession?.end_date === "string"
      ? activeSession.end_date.slice(0, 10)
      : undefined;

  const effectiveToday = clampDate(dateStr, sessionStart, sessionEnd);
  const monthStartRaw = `${effectiveToday.slice(0, 7)}-01`;
  const rangeFrom = clampDate(monthStartRaw, sessionStart, sessionEnd);
  const rangeTo = clampDate(effectiveToday, rangeFrom, sessionEnd);

  const stuSummaryUrl = sessionId
    ? `/api/attendance/summary?academic_session_id=${encodeURIComponent(
        sessionId
      )}&today=${encodeURIComponent(effectiveToday)}&date_from=${encodeURIComponent(
        rangeFrom
      )}&date_to=${encodeURIComponent(rangeTo)}`
    : null;

  const teaSummaryUrl = `/api/teacher-attendance/summary?today=${encodeURIComponent(
    dateStr
  )}&date_from=${encodeURIComponent(
    `${dateStr.slice(0, 7)}-01`
  )}&date_to=${encodeURIComponent(dateStr)}`;

  const [
    feeRep,
    genRep,
    stuSum,
    teaSum,
    studentsPayload,
    teachersMainPayload,
    teachersListPayload,
  ] = await Promise.all([
    safeJson(`/api/fees/summary?date=${encodeURIComponent(dateStr)}`),
    safeJson(`/api/reports?date=${encodeURIComponent(dateStr)}`),
    stuSummaryUrl ? safeJson(stuSummaryUrl) : Promise.resolve(null),
    safeJson(teaSummaryUrl),
    safeJson(`/api/students/list?limit=1000`),
    safeJson(`/api/teachers?limit=1000`),
    safeJson(`/api/teachers/list?limit=1000`),
  ]);

  const studentsList = extractRecords(studentsPayload, ["students", "data"]);

  let totalMale = 0;
  let totalFemale = 0;
  const genderByClass = new Map<string, { male: number; female: number }>();

  for (const row of studentsList) {
    const kind = classifyGender(row.gender ?? row.sex ?? row.student_gender);
    if (kind === "male") totalMale += 1;
    if (kind === "female") totalFemale += 1;

    const cid = String(row.class_id ?? row.current_class_id ?? "");
    if (cid) {
      const cur = genderByClass.get(cid) || { male: 0, female: 0 };
      if (kind === "male") cur.male += 1;
      if (kind === "female") cur.female += 1;
      genderByClass.set(cid, cur);
    }
  }

  const teachersList =
    extractRecords(teachersMainPayload, ["teachers", "staff", "data"]).length > 0
      ? extractRecords(teachersMainPayload, ["teachers", "staff", "data"])
      : extractRecords(teachersListPayload, ["teachers", "staff", "data"]);

  let teacherMale = 0;
  let teacherFemale = 0;
  for (const tRow of teachersList) {
    const kind = classifyGender(
      tRow.gender ?? tRow.sex ?? tRow.teacher_gender ?? tRow.staff_gender
    );
    if (kind === "male") teacherMale += 1;
    if (kind === "female") teacherFemale += 1;
  }

  const feeSrc = (feeRep || genRep || {}) as Record<string, unknown>;
  const stuToday = (stuSum?.today || {}) as Record<string, unknown>;
  const teaToday = (teaSum?.today || {}) as Record<string, unknown>;
  const teaSummaryObj = (teaSum || {}) as Record<string, unknown>;

  const rawTrend = Array.isArray(stuSum?.trend)
    ? (stuSum.trend as unknown[])
    : [];
  const dailyTrend: DailyTrendPoint[] = rawTrend.map((item, idx) => {
    const t = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    const p = toNum(t.present ?? t.present_count, 0);
    const l = toNum(t.leave ?? t.leave_count, 0);
    const a = toNum(t.absent ?? t.absent_count, 0);
    return {
      date: String(t.date ?? `Day ${idx + 1}`),
      present: p,
      leave: l,
      absent: a,
      attendance_percentage: toNum(
        t.attendance_percentage,
        pct(p, p + l + a)
      ),
    };
  });

  const rawClasses = Array.isArray(stuSum?.classes)
    ? (stuSum.classes as unknown[])
    : [];

  const classBreakdown: ClassBreakdownRow[] = rawClasses.map((item, idx) => {
    const c = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    const cid = String(c.class_id ?? c.id ?? idx);
    const gCounts = genderByClass.get(cid) || { male: 0, female: 0 };
    return {
      class_id: cid,
      class_name: String(c.class_name ?? c.name ?? `Class ${idx + 1}`),
      total_students: toNum(c.total_students ?? c.total ?? c.student_count, 0),
      male_count: gCounts.male,
      female_count: gCounts.female,
      present_count: toNum(c.present ?? c.present_count, 0),
      leave_count: toNum(c.leave ?? c.leave_count, 0),
      absent_count: toNum(c.absent ?? c.absent_count, 0),
      yesterday_collection: toNum(
        c.yesterday_collection ?? c.yesterday_amount ?? 0
      ),
    };
  });

  const stuTotal = toNum(
    stuToday.total_enrolled_students ?? stuToday.total,
    studentsList.length
  );

  const teaTotal = toNum(
    teaToday.eligible_teachers ??
      teaToday.total_teachers ??
      teaToday.total ??
      teaToday.expected,
    teachersList.length
  );

  const resolvedTeacherMale =
    teacherMale > 0
      ? teacherMale
      : toNum(teaToday.male ?? teaToday.male_count ?? teaSummaryObj.male_count, 0);

  const resolvedTeacherFemale =
    teacherFemale > 0
      ? teacherFemale
      : toNum(
          teaToday.female ?? teaToday.female_count ?? teaSummaryObj.female_count,
          0
        );

  const nextData: DashboardSummaryData = {
    session_name: sessionName,
    collection: {
      total_collected: toNum(
        feeSrc.total_collected ?? feeSrc.totalCollected ?? feeSrc.collected_total,
        0
      ),
      today_collection: toNum(
        feeSrc.today_collection ??
          feeSrc.date_collection ??
          (feeSrc.by_date as Record<string, unknown> | undefined)?.[dateStr],
        0
      ),
      yesterday_collection: toNum(
        feeSrc.yesterday_collection ??
          feeSrc.yesterdayCollection ??
          (feeSrc.by_date as Record<string, unknown> | undefined)?.[yesterdayStr],
        0
      ),
      current_month_collection: toNum(
        feeSrc.current_month_collection ??
          feeSrc.month_collection ??
          (feeSrc.by_month as Record<string, unknown> | undefined)?.[monthStr],
        0
      ),
      pending_dues: toNum(
        feeSrc.pending_dues ?? feeSrc.total_dues ?? feeSrc.pendingAmount,
        0
      ),
    },
    student_attendance: {
      total: stuTotal,
      male: totalMale,
      female: totalFemale,
      present: toNum(stuToday.present, 0),
      leave: toNum(stuToday.leave, 0),
      absent: toNum(stuToday.absent, 0),
    },
    teacher_attendance: {
      total: teaTotal,
      male: resolvedTeacherMale,
      female: resolvedTeacherFemale,
      present: toNum(teaToday.present, 0),
      leave: toNum(teaToday.leave, 0),
      absent: toNum(teaToday.absent, 0),
    },
    daily_trend: dailyTrend,
    class_breakdown: classBreakdown,
  };

  return {
    nextData,
    warning: !sessionId
      ? "Koi active academic session nahi mila — attendance summary ke liye academic session zaroori hai."
      : null,
  };
}

async function requestTeacherDashboardData(dateStr: string): Promise<{
  nextData: TeacherDashboardData;
  errors: string[];
}> {
  const errors: string[] = [];
  const monthStart = `${dateStr.slice(0, 7)}-01`;

  const requests = await Promise.allSettled([
    getJson<AttendanceSummary>(
      `/api/teacher-attendance/summary?today=${dateStr}&date_from=${monthStart}&date_to=${dateStr}`
    ),
    getJson<{ allocations?: TeacherAllocation[] }>("/api/teacher-subjects"),
    getJson<{ entries?: TimetableEntry[] }>("/api/timetable"),
    getJson<{ assignments?: HomeworkAssignment[] }>("/api/homework"),
  ]);

  const attendance =
    requests[0].status === "fulfilled" ? requests[0].value : null;
  const subjects =
    requests[1].status === "fulfilled" ? requests[1].value : null;
  const timetable =
    requests[2].status === "fulfilled" ? requests[2].value : null;
  const homework =
    requests[3].status === "fulfilled" ? requests[3].value : null;

  requests.forEach((request, index) => {
    if (request.status === "rejected") {
      const names = [
        "Attendance",
        "Classes & Subjects",
        "Timetable",
        "Homework",
      ];
      errors.push(
        `${names[index]}: ${
          request.reason instanceof Error
            ? request.reason.message
            : "Unable to load."
        }`
      );
    }
  });

  return {
    nextData: {
      attendance,
      allocations: subjects?.allocations || [],
      timetable: timetable?.entries || [],
      homework: homework?.assignments || [],
    },
    errors,
  };
}

function DashboardContent() {
  const [data, setData] = useState<DashboardSummaryData>(EMPTY_DATA);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });

  const fetchDashboard = useCallback(async (dateStr: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { nextData, warning } = await requestDashboardSummary(dateStr);
      setData(nextData);
      setErrorMsg(warning);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Dashboard data load nahi ho saka."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    requestDashboardSummary(selectedDate)
      .then(({ nextData, warning }) => {
        if (!active) return;
        setData(nextData);
        setErrorMsg(warning);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Dashboard data load nahi ho saka."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDate]);

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.class_breakdown;
    return data.class_breakdown.filter((row) =>
      row.class_name.toLowerCase().includes(q)
    );
  }, [data.class_breakdown, searchQuery]);

  const classTotals = useMemo(() => {
    return filteredClasses.reduce(
      (acc, row) => {
        acc.total += Number(row.total_students || 0);
        acc.male += Number(row.male_count || 0);
        acc.female += Number(row.female_count || 0);
        acc.present += Number(row.present_count || 0);
        acc.leave += Number(row.leave_count || 0);
        acc.absent += Number(row.absent_count || 0);
        acc.yesterday += Number(row.yesterday_collection || 0);
        return acc;
      },
      { total: 0, male: 0, female: 0, present: 0, leave: 0, absent: 0, yesterday: 0 }
    );
  }, [filteredClasses]);

  const handleExportCsv = useCallback(() => {
    const headers = [
      "Class",
      "Total Students",
      "Male",
      "Female",
      "Present",
      "Leave",
      "Absent",
      "Yesterday Collection (PKR)",
    ];
    const rows = filteredClasses.map((r) => [
      r.class_name,
      r.total_students,
      r.male_count,
      r.female_count,
      r.present_count,
      r.leave_count,
      r.absent_count,
      r.yesterday_collection,
    ]);
    rows.push([
      "Grand Total",
      classTotals.total,
      classTotals.male,
      classTotals.female,
      classTotals.present,
      classTotals.leave,
      classTotals.absent,
      classTotals.yesterday,
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((line) => line.map(escapeCsvCell).join(","))
        .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `class-wise-breakdown-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [classTotals, filteredClasses, selectedDate]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const studentPresentRate = pct(
    data.student_attendance.present,
    data.student_attendance.present +
      data.student_attendance.leave +
      data.student_attendance.absent
  );
  const teacherPresentRate = pct(
    data.teacher_attendance.present,
    data.teacher_attendance.present +
      data.teacher_attendance.leave +
      data.teacher_attendance.absent
  );

  const maxDailyTotal = useMemo(() => {
    return Math.max(
      1,
      ...data.daily_trend.map((d) => d.present + d.leave + d.absent)
    );
  }, [data.daily_trend]);

  const totalGender = Math.max(
    1,
    data.student_attendance.male + data.student_attendance.female
  );
  const malePct = Math.round((data.student_attendance.male / totalGender) * 100);
  const femalePct = 100 - malePct;

  return (
    <div className="dashboard-root min-h-screen bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-sky-100 via-indigo-50/70 to-rose-100/70 text-slate-900">
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-class-breakdown,
          #printable-class-breakdown * {
            visibility: visible;
          }
          #printable-class-breakdown {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 16px !important;
            background: #ffffff !important;
            color: #0f172a !important;
            box-shadow: none !important;
            border: none !important;
            z-index: 99999 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="mx-auto max-w-[1480px] space-y-6 p-4 md:p-7">
        <header className="no-print relative overflow-hidden rounded-3xl border border-white/80 bg-white/90 p-5 shadow-xl shadow-indigo-950/5 backdrop-blur-xl md:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-gradient-to-br from-amber-300/35 via-pink-300/30 to-violet-400/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 left-1/4 h-52 w-52 rounded-full bg-gradient-to-tr from-emerald-300/30 via-cyan-300/25 to-blue-400/25 blur-2xl" />

          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-center gap-3.5">
              <SchoolLogo className="h-12 w-12" />
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  {SCHOOL_NAME} · {data.session_name || "Academic Session"}
                </div>
                <h1 className="bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-800 bg-clip-text text-2xl font-black tracking-tight text-transparent md:text-3xl">
                  School Management Dashboard
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs transition focus-within:border-indigo-500 focus-within:bg-white">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
                  Date
                </span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-extrabold text-slate-900 outline-none"
                />
              </label>

              <button
                type="button"
                onClick={() => void fetchDashboard(selectedDate)}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-4.5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-lg shadow-indigo-600/25 transition hover:scale-[1.02] hover:brightness-105 disabled:opacity-60"
              >
                <svg
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
                {loading ? "Syncing..." : "Refresh"}
              </button>
            </div>
          </div>
        </header>

        {errorMsg && (
          <div className="no-print rounded-2xl border border-amber-300 bg-amber-50/95 px-4 py-3 text-xs font-bold text-amber-900 shadow-sm">
            {errorMsg}
          </div>
        )}

        <section className="no-print grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-white shadow-lg shadow-emerald-950/5 transition hover:-translate-y-0.5 hover:shadow-xl">
            <div className="h-2 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500" />
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-widest text-emerald-700">
                  Fee Collection Report
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  Collections
                </span>
              </div>
              <div className="mt-2.5 text-2xl font-black tracking-tight text-slate-900 md:text-3xl">
                {fmtRs(data.collection.total_collected)}
              </div>
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Selected Date</span>
                  <span className="font-extrabold text-emerald-700">
                    {fmtRs(data.collection.today_collection)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Current Month</span>
                  <span className="font-bold text-slate-800">
                    {fmtRs(data.collection.current_month_collection)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Pending Dues</span>
                  <span className="font-extrabold text-rose-600">
                    {fmtRs(data.collection.pending_dues)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-sky-200/80 bg-white shadow-lg shadow-sky-950/5 transition hover:-translate-y-0.5 hover:shadow-xl">
            <div className="h-2 w-full bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600" />
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-widest text-sky-700">
                  Yesterday Collection
                </span>
                <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-extrabold text-sky-800">
                  {shiftDateIso(selectedDate, -1)}
                </span>
              </div>
              <div className="mt-2.5 text-2xl font-black tracking-tight text-slate-900 md:text-3xl">
                {fmtRs(data.collection.yesterday_collection)}
              </div>
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Filtered Class Sum</span>
                  <span className="font-extrabold text-blue-700">
                    {fmtRs(classTotals.yesterday)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Report Type</span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    Previous Day Ledger
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-violet-200/80 bg-white shadow-lg shadow-violet-950/5 transition hover:-translate-y-0.5 hover:shadow-xl">
            <div className="h-2 w-full bg-gradient-to-r from-violet-500 via-purple-600 to-fuchsia-500" />
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-widest text-violet-700">
                  Students Attendance
                </span>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-black text-violet-900">
                  Total: {data.student_attendance.total}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                <div className="flex items-center gap-3 text-slate-700">
                  <span>
                    Male:{" "}
                    <strong className="text-blue-600">
                      {data.student_attendance.male}
                    </strong>
                  </span>
                  <span>
                    Female:{" "}
                    <strong className="text-pink-600">
                      {data.student_attendance.female}
                    </strong>
                  </span>
                </div>
                <span className="font-extrabold text-emerald-600">
                  {studentPresentRate}% Present
                </span>
              </div>

              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 transition-all duration-500"
                  style={{ width: `${studentPresentRate}%` }}
                />
              </div>

              <div className="mt-3.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50 to-emerald-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-700">
                    Present
                  </div>
                  <div className="mt-0.5 text-base font-black text-emerald-900">
                    {data.student_attendance.present}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-gradient-to-b from-amber-50 to-amber-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-amber-700">
                    Leave
                  </div>
                  <div className="mt-0.5 text-base font-black text-amber-900">
                    {data.student_attendance.leave}
                  </div>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-gradient-to-b from-rose-50 to-rose-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-rose-700">
                    Absent
                  </div>
                  <div className="mt-0.5 text-base font-black text-rose-900">
                    {data.student_attendance.absent}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-amber-200/80 bg-white shadow-lg shadow-amber-950/5 transition hover:-translate-y-0.5 hover:shadow-xl">
            <div className="h-2 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500" />
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-widest text-amber-700">
                  Teachers Attendance
                </span>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900">
                  Total: {data.teacher_attendance.total}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                <div className="flex items-center gap-3 text-slate-700">
                  <span>
                    Male:{" "}
                    <strong className="text-blue-600">
                      {data.teacher_attendance.male}
                    </strong>
                  </span>
                  <span>
                    Female:{" "}
                    <strong className="text-pink-600">
                      {data.teacher_attendance.female}
                    </strong>
                  </span>
                </div>
                <span className="font-extrabold text-emerald-600">
                  {teacherPresentRate}% Present
                </span>
              </div>

              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 transition-all duration-500"
                  style={{ width: `${teacherPresentRate}%` }}
                />
              </div>

              <div className="mt-3.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50 to-emerald-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-700">
                    Present
                  </div>
                  <div className="mt-0.5 text-base font-black text-emerald-900">
                    {data.teacher_attendance.present}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-gradient-to-b from-amber-50 to-amber-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-amber-700">
                    Leave
                  </div>
                  <div className="mt-0.5 text-base font-black text-amber-900">
                    {data.teacher_attendance.leave}
                  </div>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-gradient-to-b from-rose-50 to-rose-100/70 p-2">
                  <div className="text-[10px] font-extrabold uppercase text-rose-700">
                    Absent
                  </div>
                  <div className="mt-0.5 text-base font-black text-rose-900">
                    {data.teacher_attendance.absent}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="no-print grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="flex flex-col justify-between rounded-3xl border border-white/80 bg-white/95 p-5 shadow-xl shadow-indigo-950/5 lg:col-span-2 md:p-6">
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 md:text-base">
                    Daily Attendance Graph
                  </h2>
                  <p className="text-xs text-slate-500">
                    Rozana ki Present, Leave, aur Absent attendance ka graph ({selectedDate})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Present
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    Leave
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                    Absent
                  </span>
                </div>
              </div>

              {data.daily_trend.length === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-400">
                  {loading
                    ? "Daily attendance graph load ho raha hai..."
                    : "Is period mein daily attendance records nahi mile."}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                  <div className="flex h-48 items-end gap-2 overflow-x-auto pb-2 pt-4">
                    {data.daily_trend.map((pt) => {
                      const dayTotal = pt.present + pt.leave + pt.absent;
                      const heightPct = Math.max(
                        6,
                        Math.round((dayTotal / maxDailyTotal) * 100)
                      );
                      const pShare = dayTotal > 0 ? (pt.present / dayTotal) * 100 : 0;
                      const lShare = dayTotal > 0 ? (pt.leave / dayTotal) * 100 : 0;
                      const aShare = dayTotal > 0 ? (pt.absent / dayTotal) * 100 : 0;

                      return (
                        <div
                          key={pt.date}
                          className="group flex min-w-[44px] flex-1 flex-col items-center justify-end gap-1.5"
                          title={`${pt.date} — Present: ${pt.present}, Leave: ${pt.leave}, Absent: ${pt.absent}`}
                        >
                          <span className="text-[10px] font-extrabold text-slate-700">
                            {pt.present}
                          </span>
                          <div
                            className="flex w-7 flex-col-reverse overflow-hidden rounded-t-lg bg-slate-200/70 shadow-2xs transition-all duration-300 group-hover:w-8"
                            style={{ height: `${heightPct}%` }}
                          >
                            <div
                              className="w-full bg-gradient-to-t from-emerald-600 to-emerald-400"
                              style={{ height: `${pShare}%` }}
                            />
                            <div
                              className="w-full bg-amber-400"
                              style={{ height: `${lShare}%` }}
                            />
                            <div
                              className="w-full bg-gradient-to-t from-rose-600 to-rose-400"
                              style={{ height: `${aShare}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-500">
                            {pt.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 via-orange-50/50 to-rose-50/60 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                  Teachers Attendance Summary
                </span>
                <span className="text-[11px] font-extrabold text-emerald-700">
                  {teacherPresentRate}% Present
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border border-indigo-200 bg-white p-2.5 shadow-2xs">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                    Total Teachers
                  </div>
                  <div className="mt-0.5 text-xl font-black text-slate-900">
                    {data.teacher_attendance.total}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-white p-2.5 shadow-2xs">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">
                    Present
                  </div>
                  <div className="mt-0.5 text-xl font-black text-emerald-700">
                    {data.teacher_attendance.present}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-white p-2.5 shadow-2xs">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                    Absent
                  </div>
                  <div className="mt-0.5 text-xl font-black text-rose-700">
                    {data.teacher_attendance.absent}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-white/80 bg-white/95 p-5 shadow-xl shadow-indigo-950/5 md:p-6">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 md:text-base">
                Male vs Female Ratio
              </h2>
              <p className="text-xs text-slate-500">
                Total students gender distribution
              </p>
            </div>

            <div className="my-5 flex items-center justify-center">
              <div
                className="relative flex h-40 w-40 items-center justify-center rounded-full shadow-inner"
                style={{
                  background: `conic-gradient(#3b82f6 0% ${malePct}%, #ec4899 ${malePct}% 100%)`,
                }}
              >
                <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-white shadow-sm">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Students
                  </span>
                  <span className="text-2xl font-black text-slate-900">
                    {data.student_attendance.male + data.student_attendance.female}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-blue-200 bg-blue-50/80 p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                  Male ({malePct}%)
                </div>
                <div className="mt-1 text-lg font-black text-blue-950">
                  {data.student_attendance.male}
                </div>
              </div>
              <div className="rounded-2xl border border-pink-200 bg-pink-50/80 p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-pink-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-pink-500" />
                  Female ({femalePct}%)
                </div>
                <div className="mt-1 text-lg font-black text-pink-950">
                  {data.student_attendance.female}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="printable-class-breakdown"
          className="rounded-3xl border border-white/80 bg-white/95 p-5 shadow-xl shadow-indigo-950/5 md:p-6"
        >
          <div className="mb-4 flex items-center justify-between border-b-2 border-slate-800 pb-3.5">
            <div className="flex items-center gap-3.5">
              <SchoolLogo className="h-12 w-12" />
              <div>
                <div className="text-lg font-black tracking-tight text-slate-900">
                  {SCHOOL_NAME}
                </div>
                <div className="text-xs font-medium text-slate-600">
                  {SCHOOL_TAGLINE}
                </div>
              </div>
            </div>
            <div className="text-right text-xs text-slate-700">
              <div className="font-bold text-slate-900">Date: {selectedDate}</div>
              <div>Session: {data.session_name || "Current Session"}</div>
            </div>
          </div>

          <div className="mb-5 flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-base font-black uppercase tracking-wide text-slate-900 md:text-lg">
                Class-wise Students, Male / Female &amp; Attendance Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Har class mein total bachay, male, female, present, leave, absent, aur yesterday collection ({selectedDate})
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search class..."
                className="w-44 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white sm:w-52"
              />

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-white shadow-md shadow-emerald-600/20 transition hover:brightness-105"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Export CSV
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-white shadow-md shadow-blue-600/20 transition hover:brightness-105"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
                Print Report
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-50 via-sky-50 to-violet-50 text-left text-[11px] font-black uppercase tracking-wider text-slate-700">
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3 text-right">Total Bachay</th>
                  <th className="px-4 py-3 text-right">Male</th>
                  <th className="px-4 py-3 text-right">Female</th>
                  <th className="px-4 py-3 text-right">Present</th>
                  <th className="px-4 py-3 text-right">Leave</th>
                  <th className="px-4 py-3 text-right">Absent</th>
                  <th className="px-4 py-3 text-right">Yesterday Collection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center font-medium text-slate-400"
                    >
                      {loading
                        ? "Class-wise breakdown load ho raha hai..."
                        : "Koi class record nahi mila."}
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((row) => (
                    <tr
                      key={row.class_id}
                      className="transition hover:bg-indigo-50/40"
                    >
                      <td className="px-4 py-3 font-extrabold text-slate-900">
                        {row.class_name}
                      </td>
                      <td className="px-4 py-3 text-right font-black text-slate-900">
                        {row.total_students}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-blue-600">
                        {row.male_count}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-pink-600">
                        {row.female_count}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-emerald-600">
                        {row.present_count}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-amber-600">
                        {row.leave_count}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-rose-600">
                        {row.absent_count}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {fmtRs(row.yesterday_collection)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredClasses.length > 0 && (
                <tfoot>
                  <tr className="bg-gradient-to-r from-indigo-100/80 via-sky-100/70 to-emerald-100/70 font-black text-slate-900">
                    <td className="px-4 py-3.5 uppercase tracking-wider">
                      Grand Total
                    </td>
                    <td className="px-4 py-3.5 text-right">{classTotals.total}</td>
                    <td className="px-4 py-3.5 text-right text-blue-800">
                      {classTotals.male}
                    </td>
                    <td className="px-4 py-3.5 text-right text-pink-800">
                      {classTotals.female}
                    </td>
                    <td className="px-4 py-3.5 text-right text-emerald-800">
                      {classTotals.present}
                    </td>
                    <td className="px-4 py-3.5 text-right text-amber-800">
                      {classTotals.leave}
                    </td>
                    <td className="px-4 py-3.5 text-right text-rose-800">
                      {classTotals.absent}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {fmtRs(classTotals.yesterday)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        <section className="no-print rounded-3xl border border-white/80 bg-white/95 p-5 shadow-xl shadow-indigo-950/5 md:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
              All Management Modules
            </h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
              Quick Access
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {MANAGEMENT_MODULES.map((mod) => (
              <Link
                key={mod.href}
                href={mod.href}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
              >
                <div
                  className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${mod.bar}`}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div>
                    <div className="text-sm font-extrabold text-slate-900 group-hover:text-indigo-700">
                      {mod.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {mod.subtitle}
                    </div>
                  </div>
                  <span
                    className={`rounded-xl border px-2.5 py-1 text-[10px] font-extrabold ${mod.badgeBg}`}
                  >
                    Open
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function TeacherDashboard({
  profile,
  onNavigate,
}: {
  profile: UserProfile;
  onNavigate: (route: string) => void;
}) {
  const [data, setData] = useState<TeacherDashboardData>({
    attendance: null,
    allocations: [],
    timetable: [],
    homework: [],
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  const today = getLocalDate();
  const todayName = getTodayName();

  const loadDashboard = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);

    try {
      const { nextData, errors } = await requestTeacherDashboardData(today);
      setData(nextData);
      setLoadErrors(errors);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [today]);

  useEffect(() => {
    let active = true;

    requestTeacherDashboardData(today)
      .then(({ nextData, errors }) => {
        if (!active) return;
        setData(nextData);
        setLoadErrors(errors);
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [today]);

  const todayTimetable = useMemo(() => {
    return data.timetable
      .filter((entry) => {
        const day = entry.weekday?.day_name?.toLowerCase() || "";
        return day === todayName;
      })
      .sort(
        (a, b) =>
          (a.period?.period_number || 0) -
          (b.period?.period_number || 0)
      );
  }, [data.timetable, todayName]);

  const upcomingHomework = useMemo(() => {
    return data.homework
      .filter((item) => {
        if (item.status !== "published" || !item.due_date) return false;

        return item.due_date.slice(0, 10) >= today;
      })
      .sort((a, b) =>
        (a.due_date || "").localeCompare(b.due_date || "")
      )
      .slice(0, 5);
  }, [data.homework, today]);

  const publishedCount = data.homework.filter(
    (item) => item.status === "published"
  ).length;

  const draftCount = data.homework.filter(
    (item) => item.status === "draft"
  ).length;

  const attendance = data.attendance;
  const monthly = attendance?.monthly;

  const firstName =
    profile.full_name.trim().split(/\s+/)[0] || "Teacher";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#061D42] via-[#0B2C58] to-[#174675] p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[35px] border-white/[0.06]" />
        <div className="pointer-events-none absolute -bottom-32 right-40 h-64 w-64 rounded-full border-[28px] border-[#FFA928]/10" />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200">
              <GraduationCapIcon size={14} />
              Teacher Workspace
            </div>

            <h1 className="mt-5 text-2xl font-extrabold tracking-tight sm:text-4xl">
              Good day, {firstName}!
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100">
              Your teaching day, classes, attendance and homework are all in
              one place. Stay organized and keep your academic activities on
              track.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={() => onNavigate("/teacher-attendance")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFA928] px-4 py-3 text-xs font-extrabold text-[#061D42] shadow-lg transition hover:bg-orange-300"
              >
                <CalendarCheck size={16} />
                My Attendance
              </button>

              <button
                onClick={() => onNavigate("/timetable")}
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/20"
              >
                <CalendarDays size={16} />
                View Timetable
              </button>
            </div>
          </div>

          <div className="relative min-w-[190px] rounded-2xl border border-white/15 bg-white/[0.09] p-5 backdrop-blur-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-200">
              Today
            </p>

            <p className="mt-2 text-2xl font-extrabold">
              {new Date(`${today}T12:00:00`).toLocaleDateString("en-US", {
                day: "2-digit",
                month: "short",
              })}
            </p>

            <p className="mt-1 text-sm font-semibold text-orange-200">
              {new Date(`${today}T12:00:00`).toLocaleDateString("en-US", {
                weekday: "long",
              })}
            </p>

            <div className="mt-4 flex items-center gap-2 border-t border-white/15 pt-4 text-xs text-blue-100">
              <Clock size={14} />
              <span>Asia / Karachi</span>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#061D42]">
            Your Overview
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Live information from your assigned school records
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadDashboard(true)}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 shadow-sm hover:border-orange-300 disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={refreshing ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>

      {loadErrors.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <CircleAlert size={17} />
            Some dashboard information could not be loaded
          </div>

          <ul className="mt-2 space-y-1 text-xs text-amber-800">
            {loadErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TeacherStat
          title="My Classes & Subjects"
          value={loading ? "—" : data.allocations.length}
          subtitle="Assigned allocations"
          icon={BookOpen}
          tone="blue"
          onClick={() => onNavigate("/teacher-subjects")}
        />

        <TeacherStat
          title="Monthly Attendance"
          value={
            loading
              ? "—"
              : `${(monthly?.attendance_percentage || 0).toFixed(1)}%`
          }
          subtitle={`${monthly?.reporting_days || 0} reporting days`}
          icon={TrendingUp}
          tone="green"
          onClick={() => onNavigate("/teacher-attendance")}
        />

        <TeacherStat
          title="Published Homework"
          value={loading ? "—" : publishedCount}
          subtitle="Published assignments"
          icon={ClipboardList}
          tone="orange"
          onClick={() => onNavigate("/homework")}
        />

        <TeacherStat
          title="Draft Homework"
          value={loading ? "—" : draftCount}
          subtitle="Assignments in draft"
          icon={FileText}
          tone="purple"
          onClick={() => onNavigate("/homework")}
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
                  <CalendarCheck size={19} />
                </div>

                <div>
                  <h3 className="font-extrabold text-[#061D42]">
                    My Attendance
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Personal attendance record
                  </p>
                </div>
              </div>
            </div>

            <button
              onClick={() => onNavigate("/teacher-attendance")}
              className="text-xs font-bold text-blue-700 hover:text-orange-600"
            >
              View details <ArrowRight size={13} className="inline" />
            </button>
          </div>

          {loading ? (
            <PanelLoading />
          ) : !attendance || attendance.scope !== "self" ? (
            <PanelEmpty message="Personal attendance information is currently unavailable." />
          ) : (
            <>
              <div className="mt-6 rounded-2xl bg-gradient-to-r from-[#F0F8F4] to-[#F7FBF8] p-5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      This month
                    </p>

                    <p className="mt-1 text-4xl font-extrabold tracking-tight text-[#061D42]">
                      {(monthly?.attendance_percentage || 0).toFixed(1)}%
                    </p>
                  </div>

                  <div className="rounded-xl bg-white p-3 text-emerald-700 shadow-sm">
                    <TrendingUp size={23} />
                  </div>
                </div>

                <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        monthly?.attendance_percentage || 0
                      )}%`,
                    }}
                  />
                </div>

                <p className="mt-2 text-[10px] text-slate-500">
                  Based on {monthly?.reporting_days || 0} saved attendance
                  session(s)
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <AttendanceMini
                  label="Present"
                  value={monthly?.present || 0}
                  tone="green"
                />
                <AttendanceMini
                  label="Absent"
                  value={monthly?.absent || 0}
                  tone="red"
                />
                <AttendanceMini
                  label="Late"
                  value={monthly?.late || 0}
                  tone="orange"
                />
                <AttendanceMini
                  label="Leave"
                  value={monthly?.leave || 0}
                  tone="blue"
                />
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
                <CalendarDays size={19} />
              </div>

              <div>
                <h3 className="font-extrabold text-[#061D42]">
                  Today&apos;s Timetable
                </h3>
                <p className="text-[11px] text-slate-400">
                  Your scheduled teaching periods
                </p>
              </div>
            </div>

            <button
              onClick={() => onNavigate("/timetable")}
              className="text-xs font-bold text-blue-700 hover:text-orange-600"
            >
              Full timetable <ArrowRight size={13} className="inline" />
            </button>
          </div>

          {loading ? (
            <PanelLoading />
          ) : todayTimetable.length === 0 ? (
            <PanelEmpty message="No timetable periods were found for today." />
          ) : (
            <div className="mt-5 space-y-3">
              {todayTimetable.slice(0, 6).map((entry, index) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-blue-200 hover:bg-blue-50/40"
                >
                  <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-[#061D42] text-white">
                    <span className="text-[9px] text-blue-200">
                      PERIOD
                    </span>
                    <span className="text-sm font-extrabold">
                      {entry.period?.period_number || index + 1}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[#061D42]">
                      {getSubjectName(entry.subject)}
                    </p>

                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {entry.class_name || "Class"}
                      {entry.section_name ? ` · ${entry.section_name}` : ""}
                      {getRoomName(entry.room)
                        ? ` · ${getRoomName(entry.room)}`
                        : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-bold text-slate-700">
                      {entry.period?.start_time || "—"}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {entry.period?.end_time || ""}
                    </p>
                  </div>
                </div>
              ))}

              {todayTimetable.length > 6 && (
                <p className="text-center text-[11px] font-semibold text-slate-500">
                  + {todayTimetable.length - 6} more periods
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700">
                <BookMarked size={19} />
              </div>

              <div>
                <h3 className="font-extrabold text-[#061D42]">
                  My Classes & Subjects
                </h3>
                <p className="text-[11px] text-slate-400">
                  Your assigned teaching responsibilities
                </p>
              </div>
            </div>

            <button
              onClick={() => onNavigate("/teacher-subjects")}
              className="text-xs font-bold text-blue-700"
            >
              View all <ArrowRight size={13} className="inline" />
            </button>
          </div>

          {loading ? (
            <PanelLoading />
          ) : data.allocations.length === 0 ? (
            <PanelEmpty message="No class or subject allocations were found." />
          ) : (
            <div className="mt-5 space-y-3">
              {data.allocations.slice(0, 6).map((item, index) => (
                <div
                  key={
                    item.id ||
                    `${item.class_id}-${item.subject_id}-${index}`
                  }
                  className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                    <BookOpen size={18} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[#061D42]">
                      {item.subject_name || "Subject"}
                    </p>

                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {item.class_name || "Class"}
                      {item.section_name ? ` · ${item.section_name}` : ""}
                    </p>
                  </div>

                  <CheckCircle2
                    size={17}
                    className="shrink-0 text-emerald-600"
                  />
                </div>
              ))}

              {data.allocations.length > 6 && (
                <p className="text-center text-[11px] text-slate-500">
                  + {data.allocations.length - 6} more allocations
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-orange-50 p-2.5 text-orange-700">
                <ClipboardList size={19} />
              </div>

              <div>
                <h3 className="font-extrabold text-[#061D42]">
                  Upcoming Homework
                </h3>
                <p className="text-[11px] text-slate-400">
                  Published assignments and deadlines
                </p>
              </div>
            </div>

            <button
              onClick={() => onNavigate("/homework")}
              className="text-xs font-bold text-blue-700"
            >
              Manage <ArrowRight size={13} className="inline" />
            </button>
          </div>

          {loading ? (
            <PanelLoading />
          ) : upcomingHomework.length === 0 ? (
            <PanelEmpty message="No upcoming published homework deadlines." />
          ) : (
            <div className="mt-5 space-y-3">
              {upcomingHomework.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-100 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#061D42]">
                        {item.title}
                      </p>

                      <p className="mt-1 truncate text-[11px] text-slate-500">
                        {item.subject?.subject_name ||
                          item.subject?.name ||
                          item.subject_name ||
                          "Subject"}
                        {" · "}
                        {item.class?.class_name ||
                          item.class?.name ||
                          item.class_name ||
                          "Class"}
                      </p>
                    </div>

                    <span className="shrink-0 rounded-lg bg-orange-50 px-2.5 py-1.5 text-[10px] font-bold text-orange-800">
                      {formatDate(item.due_date)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-[#061D42]">
              Monthly Attendance Trend
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Your attendance percentage on saved reporting dates
            </p>
          </div>

          <button
            onClick={() => onNavigate("/teacher-attendance")}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] hover:border-orange-300"
          >
            Attendance History
          </button>
        </div>

        {loading ? (
          <PanelLoading />
        ) : !attendance ||
          attendance.scope !== "self" ||
          attendance.trend.length === 0 ? (
          <PanelEmpty message="No monthly attendance trend is available yet." />
        ) : (
          <div className="mt-5 space-y-3">
            {attendance.trend.slice(-8).map((point) => (
              <div
                key={point.date}
                className="grid grid-cols-[82px_1fr_48px] items-center gap-3"
              >
                <span className="text-[10px] font-semibold text-slate-500">
                  {formatDate(point.date)}
                </span>

                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, point.attendance_percentage)
                      )}%`,
                    }}
                  />
                </div>

                <span className="text-right text-xs font-extrabold text-[#061D42]">
                  {point.attendance_percentage.toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-4">
          <h3 className="font-extrabold text-[#061D42]">Quick Actions</h3>
          <p className="mt-1 text-xs text-slate-400">
            Direct access to your daily tools
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <QuickAction
            icon={CalendarCheck}
            label="Attendance"
            onClick={() => onNavigate("/teacher-attendance")}
          />
          <QuickAction
            icon={BookOpen}
            label="My Subjects"
            onClick={() => onNavigate("/teacher-subjects")}
          />
          <QuickAction
            icon={ClipboardList}
            label="Homework"
            onClick={() => onNavigate("/homework")}
          />
          <QuickAction
            icon={Bell}
            label="Notifications"
            onClick={() => onNavigate("/notifications")}
          />
        </div>
      </section>
    </div>
  );
}

function TeacherStat({
  title,
  value,
  subtitle,
  icon: Icon,
  tone,
  onClick,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: typeof LayoutDashboard;
  tone: "blue" | "green" | "orange" | "purple";
  onClick: () => void;
}) {
  const tones = {
    blue: "bg-blue-50 text-blue-700",
    green: "bg-emerald-50 text-emerald-700",
    orange: "bg-orange-50 text-orange-700",
    purple: "bg-violet-50 text-violet-700",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-slate-100 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-200 hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500">{title}</p>

        <span className={`rounded-xl p-2.5 ${tones[tone]}`}>
          <Icon size={19} />
        </span>
      </div>

      <p className="mt-4 text-3xl font-extrabold tracking-tight text-[#061D42]">
        {value}
      </p>

      <p className="mt-1 text-[11px] text-slate-400">{subtitle}</p>
    </button>
  );
}

function AttendanceMini({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "green" | "red" | "orange" | "blue";
}) {
  const tones = {
    green: "text-emerald-700 bg-emerald-50",
    red: "text-rose-700 bg-rose-50",
    orange: "text-orange-700 bg-orange-50",
    blue: "text-blue-700 bg-blue-50",
  };

  return (
    <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-3">
      <span className="text-xs text-slate-600">{label}</span>

      <span
        className={`rounded-lg px-2.5 py-1 text-sm font-extrabold ${tones[tone]}`}
      >
        {value}
      </span>
    </div>
  );
}

function QuickAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof LayoutDashboard;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-4 text-left shadow-sm transition hover:border-orange-200 hover:shadow-md"
    >
      <span className="rounded-lg bg-orange-50 p-2 text-orange-700">
        <Icon size={18} />
      </span>

      <span className="text-xs font-bold text-[#061D42]">{label}</span>

      <ArrowUpRight size={13} className="ml-auto text-slate-400" />
    </button>
  );
}

function PanelLoading() {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 text-xs text-slate-400">
      <RefreshCw size={15} className="animate-spin" />
      Loading information...
    </div>
  );
}

function PanelEmpty({ message }: { message: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center px-4 text-center text-xs text-slate-400">
      {message}
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [active, setActive] = useState("Dashboard");
  const [feeMenuOpen, setFeeMenuOpen] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadUser() {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (!isMounted) return;

        if (sessionError || !session) {
          router.replace("/login");
          return;
        }

        const response = await fetch("/api/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });

        const result = await response.json();

        if (!isMounted) return;

        if (!response.ok || !result.user) {
          setPageError(
            result.error || "Unable to verify your account."
          );
          setAuthChecking(false);
          return;
        }

        const user = result.user as UserProfile;

        const allowedRoles = [
          "SUPER_ADMIN",
          "ADMIN",
          "ACCOUNTANT",
          "PRINCIPAL",
          "DIRECTOR",
          "HR_MANAGER",
          "TEACHER",
          "PARENT",
        ];

        if (!allowedRoles.includes(user.role_code)) {
          setPageError(
            "Your assigned role does not have Dashboard access."
          );
          setAuthChecking(false);
          return;
        }

        if (user.role_code === "PARENT") {
          router.replace("/parent");
          return;
        }

        setProfile(user);
        setAuthChecking(false);
      } catch (error) {
        console.error("Dashboard authentication error:", error);

        if (isMounted) {
          setPageError(
            "Unable to connect to the authentication service. Please refresh the page."
          );
          setAuthChecking(false);
        }
      }
    }

    void loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        router.replace("/login");
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Logout error:", error);
      alert("Logout failed: " + error.message);
      setLoggingOut(false);
      return;
    }

    router.replace("/login");
    router.refresh();
  };

  const isSuperAdmin = profile?.role_code === "SUPER_ADMIN";
  const isAdmin = profile?.role_code === "ADMIN";
  const isAccountant = profile?.role_code === "ACCOUNTANT";
  const isPrincipal = profile?.role_code === "PRINCIPAL";
  const isDirector = profile?.role_code === "DIRECTOR";
  const isHRManager = profile?.role_code === "HR_MANAGER";
  const isTeacher = profile?.role_code === "TEACHER";

  const navigationSource = isSuperAdmin || isAdmin
    ? adminNavigation
    : isAccountant
      ? accountantNavigation
      : isPrincipal
        ? principalNavigation
        : isDirector
          ? directorNavigation
          : isHRManager
            ? hrManagerNavigation
            : teacherNavigation;

  const navigation = navigationSource.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => !(isAdmin && item.label === "Student Report"))
      .map((item) =>
        item.label === "Fee Management" ? feeManagementMenu : item
      ),
  }));

  const fullName = profile?.full_name || "User";

  const initials = fullName
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleName = profile?.role_name || "User";

  const handleNavigation = (item: NavigationItem) => {
    setMobileOpen(false);
    setNotice("");

    if (item.children) {
      setFeeMenuOpen((isOpen) => !isOpen);
      return;
    }

    if (item.label === "Dashboard") {
      setActive("Dashboard");
      if (item.route) {
        router.push(item.route);
      }
      return;
    }

    if (item.route) {
      router.push(item.route);
      return;
    }

    setActive(item.label);

    setNotice(
      `${item.label} module is not available yet. It will be enabled when its development is completed.`
    );
  };

  const Sidebar = (
    <aside className="flex h-full flex-col bg-[#061D42] text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <Image
          src="/logo.png"
          alt="TCSS Logo"
          width={48}
          height={48}
          className="h-12 w-12 rounded-lg bg-white object-contain p-1"
        />

        <div className="min-w-0">
          <h1 className="text-sm font-extrabold tracking-wide">TCSS</h1>
          <p className="text-[10px] text-orange-300">
            SCHOOL MANAGEMENT
          </p>
          <p className="text-[9px] text-blue-200">RHB GROUP</p>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {navigation.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 text-[10px] font-bold tracking-[2px] text-blue-300/60">
              {group.title}
            </p>

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const hasChildren = Boolean(item.children?.length);
                const isActive =
                  active === item.label &&
                  (!item.route || item.label === "Dashboard");

                return (
                  <div key={item.label}>
                    <button
                      onClick={() => handleNavigation(item)}
                      aria-expanded={
                        hasChildren ? feeMenuOpen : undefined
                      }
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] transition ${
                        isActive
                          ? "bg-[#FFA928] font-bold text-[#061D42] shadow-lg"
                          : "text-blue-100 hover:bg-white/10"
                      }`}
                    >
                      <Icon size={17} />

                      <span>{item.label}</span>

                      {hasChildren ? (
                        <ChevronDown
                          size={15}
                          className={`ml-auto transition-transform ${
                            feeMenuOpen ? "rotate-180" : ""
                          }`}
                        />
                      ) : item.route ? (
                        <ArrowUpRight
                          size={13}
                          className="ml-auto"
                        />
                      ) : null}
                    </button>

                    {item.children && feeMenuOpen && (
                      <div className="ml-3 mt-1 space-y-1 border-l border-white/15 pl-2">
                        {item.children.map((child) => {
                          const ChildIcon = child.icon;

                          return (
                            <button
                              key={child.label}
                              onClick={() => handleNavigation(child)}
                              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] leading-4 text-blue-100 transition hover:bg-white/10 hover:text-white"
                            >
                              <ChildIcon
                                size={14}
                                className="shrink-0 text-orange-300"
                              />

                              <span>{child.label}</span>

                              <ArrowUpRight
                                size={11}
                                className="ml-auto shrink-0 opacity-60"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={19} className="text-orange-400" />
            <span className="text-xs font-semibold">
              {isTeacher
                ? "Teacher Workspace"
                : "Secure Administration"}
            </span>
          </div>

          <p className="mt-1 text-[10px] text-blue-200">
            The Creative Schooling System
          </p>
        </div>

        <p className="mt-3 text-center text-[9px] text-blue-300/60">
          VERSION 1.0 • RHB GROUP
        </p>
      </div>
    </aside>
  );

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#061D42]">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-[#FFA928]" />

          <p className="font-semibold text-white">
            Verifying Account...
          </p>

          <p className="mt-2 text-xs text-blue-200">
            Please wait
          </p>
        </div>
      </div>
    );
  }

  if (pageError || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6FA] p-5">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50">
            <AlertCircle size={28} className="text-red-600" />
          </div>

          <h2 className="mt-5 text-xl font-extrabold text-[#061D42]">
            Account Verification Failed
          </h2>

          <p className="mt-3 text-sm text-slate-500">
            {pageError || "Unable to load your account information."}
          </p>

          <button
            onClick={() => window.location.reload()}
            className="mt-6 rounded-lg bg-[#061D42] px-5 py-3 text-sm font-bold text-white hover:bg-blue-900"
          >
            Try Again
          </button>

          <button
            onClick={handleLogout}
            className="ml-2 rounded-lg bg-red-50 px-5 py-3 text-sm font-bold text-red-600 hover:bg-red-100"
          >
            Logout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-800">
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />

          <div className="relative h-full w-72">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-10 text-white"
            >
              <X size={22} />
            </button>

            {Sidebar}
          </div>
        </div>
      )}

      <div className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-64">
        {Sidebar}
      </div>

      <main className="lg:pl-64">
        <header className="sticky top-0 z-30 flex min-h-[76px] items-center justify-between border-b border-slate-200 bg-white px-4 shadow-sm sm:px-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            >
              <Menu size={22} />
            </button>

            <div>
              <p className="text-xs text-slate-400">
                School Management / {active}
              </p>

              <h2 className="text-lg font-extrabold text-[#061D42]">
                {isTeacher && active === "Dashboard"
                  ? "Teacher Dashboard"
                  : active}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="hidden items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 md:flex">
              <Search size={16} className="text-slate-400" />

              <input
                placeholder="Search anything..."
                className="w-36 bg-transparent text-xs outline-none"
              />
            </div>

            <NotificationBell />

            <div className="flex items-center gap-2 border-l border-slate-200 pl-3 sm:pl-5">
              {profile.profile_photo_url ? (
                <Image
                  src={profile.profile_photo_url}
                  alt={fullName}
                  width={36}
                  height={36}
                  unoptimized
                  className="h-9 w-9 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#061D42] text-sm font-bold text-white">
                  {initials}
                </div>
              )}

              <div className="hidden sm:block">
                <p className="max-w-[150px] truncate text-xs font-bold text-[#061D42]">
                  {fullName}
                </p>

                <p className="text-[10px] text-slate-400">
                  {roleName}
                </p>
              </div>

              <ChevronDown size={14} className="text-slate-400" />

              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="ml-2 flex items-center gap-1 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
              >
                <LogOut size={14} />

                <span>{loggingOut ? "..." : "Logout"}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="space-y-6 p-4 sm:p-7">
          {active === "Dashboard" && isTeacher && (
            <TeacherDashboard
              profile={profile}
              onNavigate={(route) => router.push(route)}
            />
          )}

          {active === "Dashboard" && !isTeacher && (
            <Suspense
              fallback={
                <div className="flex min-h-[50vh] items-center justify-center p-6 text-xs font-bold text-slate-600">
                  Loading dashboard...
                </div>
              }
            >
              <DashboardContent />
            </Suspense>
          )}

          {active !== "Dashboard" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
              <div className="mx-auto max-w-lg text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50">
                  <Lock size={30} className="text-orange-500" />
                </div>

                <span className="mt-5 inline-block rounded-full bg-orange-50 px-3 py-1 text-[10px] font-bold tracking-wider text-orange-600">
                  DEVELOPMENT IN PROGRESS
                </span>

                <h2 className="mt-4 text-2xl font-extrabold text-[#061D42]">
                  {active}
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-500">
                  This module has not been implemented yet. It will be
                  available after its development and testing are completed.
                </p>

                {notice && (
                  <p className="mt-4 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                    {notice}
                  </p>
                )}

                <button
                  onClick={() => {
                    setActive("Dashboard");
                    setNotice("");
                  }}
                  className="mt-7 rounded-lg bg-[#061D42] px-6 py-3 text-xs font-bold text-white hover:bg-blue-900"
                >
                  Back to Dashboard
                </button>
              </div>
            </section>
          )}

          <footer className="border-t border-slate-200 py-5 text-center">
            <p className="text-[11px] font-semibold text-[#061D42]">
              THE CREATIVE SCHOOLING SYSTEM™
            </p>

            <p className="mt-1 text-[10px] text-slate-400">
              A Project of RHB Group
            </p>

            <p className="mt-1 text-[10px] text-slate-400">
              All Rights Reserved.
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}