"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

const SCHOOL_NAME = "The Creative Schooling System";
const SCHOOL_TAGLINE = "Baldia Town Campus";
const SCHOOL_LOGO_URL = ""; // Optional: "/images/school-logo.png"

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

      setData({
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
      });

      if (!sessionId) {
        setErrorMsg(
          "Koi active academic session nahi mila — attendance summary ke liye academic session zaroori hai."
        );
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Dashboard data load nahi ho saka."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard(selectedDate);
  }, [fetchDashboard, selectedDate]);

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
        {/* Screen Header */}
        <header className="no-print relative overflow-hidden rounded-3xl border border-white/80 bg-white/90 p-5 shadow-xl shadow-indigo-950/5 backdrop-blur-xl md:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-gradient-to-br from-amber-300/35 via-pink-300/30 to-violet-400/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 left-1/4 h-52 w-52 rounded-full bg-gradient-to-tr from-emerald-300/30 via-cyan-300/25 to-blue-400/25 blur-2xl" />

          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-center gap-3.5">
              <SchoolLogo className="h-12 w-12" />
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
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
                onClick={() => fetchDashboard(selectedDate)}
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

        {/* 4 Colourful KPI Cards */}
        <section className="no-print grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {/* Card 1: Fee Collection */}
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

          {/* Card 2: Yesterday Collection */}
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

          {/* Card 3: Students Attendance */}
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

          {/* Card 4: Teachers Attendance */}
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

        {/* Visual Analytics Graphs Section */}
        <section className="no-print grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Daily Attendance Graph + Total Teachers / Present / Absent right beneath it */}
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

            {/* Directly Beneath Graph: Total Teachers, Present, Absent */}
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

          {/* Male vs Female Donut Ring Card */}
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

        {/* Class-wise Students, Male / Female & Attendance Breakdown Table */}
        <section
          id="printable-class-breakdown"
          className="rounded-3xl border border-white/80 bg-white/95 p-5 shadow-xl shadow-indigo-950/5 md:p-6"
        >
          {/* School Name + Logo Header */}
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

        {/* Colourful Management Modules */}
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

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-xs font-bold text-slate-600">
          Loading dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}