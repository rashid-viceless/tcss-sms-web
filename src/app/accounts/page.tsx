"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

type ReportPeriod = "daily" | "monthly" | "yearly" | "custom";
type DefaulterMode = "class" | "student" | "family";

interface InvoiceRow {
  id: string;
  invoice_number: string;
  student_id: string;
  issue_date: string;
  due_date: string;
  billing_month: string | null;
  subtotal: number | string;
  discount_amount: number | string;
  total_amount: number | string;
  paid_amount: number | string;
  balance_due: number | string;
  status: string;
}

interface PaymentRow {
  id: string;
  student_id: string;
  invoice_id: string;
  receipt_number: string;
  payment_date: string;
  amount_paid: number | string;
  payment_method: string | null;
  transaction_reference: string | null;
}

interface StudentRow {
  id: string;
  family_id: string | null;
  admission_number: string | null;
  first_name: string | null;
  last_name: string | null;
  student_status: string | null;
}

interface EnrollmentRow {
  student_id: string;
  academic_session_id: string;
  class_id: string;
  enrollment_status: string;
  classes?: { class_name?: string | null } | { class_name?: string | null }[] | null;
}

interface SessionRow {
  id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

function getBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  return createBrowserClient(url, anonKey);
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const parsed = Number(String(v ?? "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(v: number): string {
  return `Rs. ${Math.round(v).toLocaleString("en-PK")}`;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]} ${new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)))} ${match[1]}` : iso;
}

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function monthStartISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

function currentYearStr(): string {
  return String(new Date().getFullYear());
}

function AccountsReportsContent() {
  const supabase = useMemo(() => getBrowserSupabase(), []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  const [period, setPeriod] = useState<ReportPeriod>("monthly");
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());
  const [fromDate, setFromDate] = useState<string>(monthStartISO());
  const [toDate, setToDate] = useState<string>(todayISO());
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthISO());
  const [selectedYear, setSelectedYear] = useState<string>(currentYearStr());
  const [selectedSessionId, setSelectedSessionId] = useState<string>("all");
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [defaulterMode, setDefaulterMode] = useState<DefaulterMode>("class");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);

  useEffect(() => {
    let active = true;

    async function loadAll() {
      setLoading(true);
      setError(null);

      try {
        const [
          sessionsRes,
          invoicesRes,
          paymentsRes,
          studentsRes,
          enrollmentsRes,
        ] = await Promise.all([
          supabase
            .from("academic_sessions")
            .select("id, session_name, start_date, end_date, is_active")
            .order("start_date", { ascending: false }),
          supabase
            .from("fee_invoices")
            .select(
              "id, invoice_number, student_id, issue_date, due_date, billing_month, subtotal, discount_amount, total_amount, paid_amount, balance_due, status"
            )
            .order("issue_date", { ascending: false }),
          supabase
            .from("fee_payments")
            .select(
              "id, student_id, invoice_id, receipt_number, payment_date, amount_paid, payment_method, transaction_reference"
            )
            .order("payment_date", { ascending: false }),
          supabase
            .from("students")
            .select("id, family_id, admission_number, first_name, last_name, student_status"),
          supabase
            .from("student_enrollments")
            .select("student_id, academic_session_id, class_id, enrollment_status, classes(class_name)")
            .in("enrollment_status", ["enrolled", "promoted"]),
        ]);

        const firstErr =
          sessionsRes.error ||
          invoicesRes.error ||
          paymentsRes.error ||
          studentsRes.error ||
          enrollmentsRes.error;

        if (firstErr) {
          throw new Error(firstErr.message || "Failed to load fee report data.");
        }

        if (!active) return;

        const loadedSessions = (sessionsRes.data ?? []) as SessionRow[];
        setSessions(loadedSessions);
        setInvoices((invoicesRes.data ?? []) as InvoiceRow[]);
        setPayments((paymentsRes.data ?? []) as PaymentRow[]);
        setStudents((studentsRes.data ?? []) as StudentRow[]);
        setEnrollments((enrollmentsRes.data ?? []) as EnrollmentRow[]);

        const activeSession = loadedSessions.find((s) => s.is_active);
        if (activeSession) {
          setSelectedSessionId(activeSession.id);
        }
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unexpected error loading reports.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAll();
    return () => {
      active = false;
    };
  }, [supabase]);

  const studentMap = useMemo(() => {
    const map = new Map<string, StudentRow>();
    for (const st of students) map.set(st.id, st);
    return map;
  }, [students]);

  const classInfoByStudentSession = useMemo(() => {
    const map = new Map<string, { classId: string; className: string }>();
    for (const en of enrollments) {
      const clsRaw = en.classes;
      const clsObj = Array.isArray(clsRaw) ? clsRaw[0] : clsRaw;
      const className = clsObj?.class_name?.trim() || "Unassigned Class";
      map.set(`${en.student_id}:${en.academic_session_id}`, {
        classId: en.class_id,
        className,
      });
    }
    return map;
  }, [enrollments]);

  const classOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const en of enrollments) {
      if (selectedSessionId !== "all" && en.academic_session_id !== selectedSessionId) {
        continue;
      }
      const clsRaw = en.classes;
      const clsObj = Array.isArray(clsRaw) ? clsRaw[0] : clsRaw;
      const name = clsObj?.class_name?.trim() || "Unassigned Class";
      if (!seen.has(en.class_id)) {
        seen.set(en.class_id, name);
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [enrollments, selectedSessionId]);

  const validInvoices = invoices;

  const paidByInvoiceId = useMemo(() => {
    const map = new Map<string, number>();
    for (const invoice of validInvoices) {
      map.set(invoice.id, toNum(invoice.paid_amount));
    }
    return map;
  }, [validInvoices]);

  const effectiveRange = useMemo(() => {
    if (!fromDate && !toDate) return { start: "", end: "" };
    if (fromDate && toDate && fromDate > toDate) {
      return { start: toDate, end: fromDate };
    }
    return { start: fromDate, end: toDate };
  }, [fromDate, toDate]);

  function matchesDateString(dateStr?: string | null): boolean {
    const d = (dateStr || "").slice(0, 10);
    if (!d) return false;
    if (effectiveRange.start && d < effectiveRange.start) return false;
    if (effectiveRange.end && d > effectiveRange.end) return false;
    return true;
  }

  function matchesPeriod(dateStr?: string | null, billingMonth?: string | null): boolean {
    const targetDate = (dateStr || "").slice(0, 10);
    const targetMonth = (billingMonth || targetDate).slice(0, 7);
    const targetYear = targetDate.slice(0, 4) || targetMonth.slice(0, 4);

    if (period === "daily") {
      return targetDate === selectedDate;
    }
    if (period === "monthly") {
      return targetMonth === selectedMonth;
    }
    if (period === "yearly") {
      return targetYear === selectedYear;
    }
    return matchesDateString(targetDate);
  }

  const periodInvoices = useMemo(() => {
    const reportSessionId = selectedSessionId === "all"
      ? sessions.find((session) => session.is_active)?.id
      : selectedSessionId;
    return validInvoices.filter((inv) => {
      const clsInfo = reportSessionId
        ? classInfoByStudentSession.get(`${inv.student_id}:${reportSessionId}`)
        : undefined;
      if (selectedSessionId !== "all" && !clsInfo) {
        return false;
      }
      if (selectedClassId !== "all" && clsInfo?.classId !== selectedClassId) {
        return false;
      }
      return matchesPeriod(inv.issue_date, inv.billing_month);
    });
  }, [
    validInvoices,
    sessions,
    selectedSessionId,
    selectedClassId,
    classInfoByStudentSession,
    period,
    selectedDate,
    selectedMonth,
    selectedYear,
    effectiveRange,
  ]);

  const periodPayments = useMemo(() => {
    return payments.filter((pay) => {
      const pDate = (pay.payment_date || "").slice(0, 10);
      if (period === "daily") return pDate === selectedDate;
      if (period === "monthly") return (pay.payment_date || "").slice(0, 7) === selectedMonth;
      if (period === "yearly") return (pay.payment_date || "").slice(0, 4) === selectedYear;
      return matchesDateString(pDate);
    });
  }, [payments, period, selectedDate, selectedMonth, selectedYear, effectiveRange]);

  const periodSummary = useMemo(() => {
    let billed = 0;
    let discount = 0;
    let collectedFromInvoices = 0;

    for (const inv of periodInvoices) {
      const total = toNum(inv.total_amount);
      const disc = toNum(inv.discount_amount);
      const paid = Math.min(total, paidByInvoiceId.get(inv.id) ?? 0);
      billed += total;
      discount += disc;
      collectedFromInvoices += paid;
    }

    const totalReceivedInPeriod = periodPayments.reduce((acc, p) => acc + toNum(p.amount_paid), 0);
    const dues = Math.max(0, billed - collectedFromInvoices);

    return {
      invoiceCount: periodInvoices.length,
      billed,
      discount,
      collectedFromInvoices,
      totalReceivedInPeriod,
      dues,
    };
  }, [periodInvoices, paidByInvoiceId, periodPayments]);

  interface StudentDefaulterItem {
    studentId: string;
    studentName: string;
    admissionNumber: string;
    familyId: string;
    classId: string;
    className: string;
    invoiceCount: number;
    totalPayable: number;
    totalPaid: number;
    outstanding: number;
  }

  const studentDefaulters = useMemo<StudentDefaulterItem[]>(() => {
    const grouped = new Map<string, StudentDefaulterItem>();
    const reportSessionId = selectedSessionId === "all"
      ? sessions.find((session) => session.is_active)?.id
      : selectedSessionId;

    for (const inv of validInvoices) {
      const clsInfo = reportSessionId
        ? classInfoByStudentSession.get(`${inv.student_id}:${reportSessionId}`)
        : undefined;
      if (selectedSessionId !== "all" && !clsInfo) continue;
      const classId = clsInfo?.classId || "unassigned";
      const className = clsInfo?.className || "Unassigned Class";

      if (selectedClassId !== "all" && classId !== selectedClassId) {
        continue;
      }

      const payable = toNum(inv.total_amount);
      const paid = Math.min(payable, paidByInvoiceId.get(inv.id) ?? 0);
      const due = toNum(inv.balance_due);
      if (due <= 0) continue;

      const st = studentMap.get(inv.student_id);
      const fullName =
        [st?.first_name, st?.last_name].filter(Boolean).join(" ").trim() || "Unknown Student";

      const existing = grouped.get(inv.student_id) ?? {
        studentId: inv.student_id,
        studentName: fullName,
        admissionNumber: st?.admission_number || "—",
        familyId: st?.family_id || "No Family",
        classId,
        className,
        invoiceCount: 0,
        totalPayable: 0,
        totalPaid: 0,
        outstanding: 0,
      };

      existing.invoiceCount += 1;
      existing.totalPayable += payable;
      existing.totalPaid += paid;
      existing.outstanding += due;
      grouped.set(inv.student_id, existing);
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(grouped.values())
      .filter((item) => {
        if (!q) return true;
        return (
          item.studentName.toLowerCase().includes(q) ||
          item.admissionNumber.toLowerCase().includes(q) ||
          item.className.toLowerCase().includes(q) ||
          item.familyId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.outstanding - a.outstanding);
  }, [
    validInvoices,
    sessions,
    selectedSessionId,
    selectedClassId,
    classInfoByStudentSession,
    paidByInvoiceId,
    studentMap,
    searchQuery,
  ]);

  const classDefaulters = useMemo(() => {
    const map = new Map<
      string,
      {
        classId: string;
        className: string;
        defaulterStudents: number;
        invoiceCount: number;
        totalPayable: number;
        totalPaid: number;
        outstanding: number;
      }
    >();

    for (const item of studentDefaulters) {
      const cur = map.get(item.classId) ?? {
        classId: item.classId,
        className: item.className,
        defaulterStudents: 0,
        invoiceCount: 0,
        totalPayable: 0,
        totalPaid: 0,
        outstanding: 0,
      };
      cur.defaulterStudents += 1;
      cur.invoiceCount += item.invoiceCount;
      cur.totalPayable += item.totalPayable;
      cur.totalPaid += item.totalPaid;
      cur.outstanding += item.outstanding;
      map.set(item.classId, cur);
    }

    return Array.from(map.values()).sort((a, b) => b.outstanding - a.outstanding);
  }, [studentDefaulters]);

  const familyDefaulters = useMemo(() => {
    const map = new Map<
      string,
      {
        familyId: string;
        students: string[];
        classes: string[];
        invoiceCount: number;
        totalPayable: number;
        totalPaid: number;
        outstanding: number;
      }
    >();

    for (const item of studentDefaulters) {
      const key = item.familyId;
      const cur = map.get(key) ?? {
        familyId: key,
        students: [],
        classes: [],
        invoiceCount: 0,
        totalPayable: 0,
        totalPaid: 0,
        outstanding: 0,
      };
      if (!cur.students.includes(item.studentName)) {
        cur.students.push(item.studentName);
      }
      if (!cur.classes.includes(item.className)) {
        cur.classes.push(item.className);
      }
      cur.invoiceCount += item.invoiceCount;
      cur.totalPayable += item.totalPayable;
      cur.totalPaid += item.totalPaid;
      cur.outstanding += item.outstanding;
      map.set(key, cur);
    }

    return Array.from(map.values()).sort((a, b) => b.outstanding - a.outstanding);
  }, [studentDefaulters]);

  const totalDefaulterAmount = useMemo(
    () => studentDefaulters.reduce((acc, s) => acc + s.outstanding, 0),
    [studentDefaulters]
  );

  const selectedSessionName = useMemo(() => {
    if (selectedSessionId === "all") return "All Sessions";
    return sessions.find((s) => s.id === selectedSessionId)?.session_name || "Selected Session";
  }, [sessions, selectedSessionId]);

  const periodTitle = useMemo(() => {
    if (period === "daily") return "Daily Report";
    if (period === "monthly") return "Monthly Report";
    if (period === "yearly") return "Yearly Report";
    return "Date Range Report";
  }, [period]);

  const periodDetail = useMemo(() => {
    if (period === "daily") return fmtDate(selectedDate);
    if (period === "monthly") return selectedMonth;
    if (period === "yearly") return selectedYear;
    const s = effectiveRange.start ? fmtDate(effectiveRange.start) : "Start";
    const e = effectiveRange.end ? fmtDate(effectiveRange.end) : "End";
    return `${s} to ${e}`;
  }, [period, selectedDate, selectedMonth, selectedYear, effectiveRange]);

  const defaulterTitle = useMemo(() => {
    if (defaulterMode === "class") return "Class Wise Defaulter List";
    if (defaulterMode === "student") return "Student Wise Defaulter List";
    return "Family Wise Defaulter List";
  }, [defaulterMode]);

  function handlePrint() {
    window.print();
  }

  return (
    <div className="min-h-screen bg-[#F4F7FC] p-4 md:p-7 text-[#102B59] print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
          body {
            background: #ffffff !important;
            color: #0f172a !important;
          }
          .no-print,
          .no-print-defaulters {
            display: none !important;
          }
          .print-only {
            display: block !important;
          }
          table {
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        }
        .print-only {
          display: none;
        }
      `}</style>

      <div className="mx-auto max-w-7xl space-y-6">
        {/* Official School Print Header */}
        <div className="print-only border-b-2 border-[#102B59] pb-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {!logoError ? (
                <img
                  src="/logo.png"
                  alt="THE CREATIVE SCHOOLING SYSTEM Logo"
                  onError={() => setLogoError(true)}
                  className="h-14 w-14 rounded-lg border border-slate-300 object-contain p-1"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-[#102B59] bg-[#F4F7FC] text-base font-black text-[#102B59]">
                  TCSS
                </div>
              )}
              <div>
                <h1 className="text-xl font-black tracking-wide text-[#102B59]">
                  THE CREATIVE SCHOOLING SYSTEM
                </h1>
                <p className="text-xs font-semibold text-slate-600">
                  A Project of RHB Group • Session: {selectedSessionName}
                </p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-base font-black uppercase text-[#102B59]">{periodTitle}</p>
              <p className="text-xs font-bold text-slate-700">Period: {periodDetail}</p>
              <p className="text-[11px] text-slate-500">
                Printed On: {fmtDate(todayISO())}
              </p>
            </div>
          </div>
        </div>

        {/* Screen Header */}
        <div className="no-print flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3.5">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="THE CREATIVE SCHOOLING SYSTEM Logo"
                onError={() => setLogoError(true)}
                className="h-12 w-12 rounded-xl border border-slate-200 object-contain p-1"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#102B59] text-sm font-black text-white">
                TCSS
              </div>
            )}
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#2864D8]">
                THE CREATIVE SCHOOLING SYSTEM • A Project of RHB Group
              </p>
              <h1 className="mt-0.5 text-2xl font-black text-[#102B59]">
                Accounts — {periodTitle} &amp; Defaulter List
              </h1>
              <p className="mt-0.5 text-sm text-slate-600">
                Active Report: <span className="font-bold text-[#102B59]">{periodTitle}</span> ({periodDetail}) •{" "}
                <span className="font-bold text-[#2864D8]">{defaulterTitle}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-xl bg-[#102B59] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1B3F7A]"
            >
              <span>Print {periodTitle}</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="no-print grid grid-cols-1 gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Report Type</label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
            >
              <option value="daily">Daily Report</option>
              <option value="monthly">Monthly Report</option>
              <option value="yearly">Yearly Report</option>
              <option value="custom">Date Range (From – To)</option>
            </select>
          </div>

          {period === "daily" && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Select Date</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
              />
            </div>
          )}

          {period === "monthly" && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Select Month</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
              />
            </div>
          )}

          {period === "yearly" && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Select Year</label>
              <input
                type="number"
                min="2020"
                max="2099"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
              />
            </div>
          )}

          {period === "custom" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Academic Session</label>
            <select
              value={selectedSessionId}
              onChange={(e) => {
                setSelectedSessionId(e.target.value);
                setSelectedClassId("all");
              }}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
            >
              <option value="all">All Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.session_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Class Filter</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
            >
              <option value="all">All Classes</option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Defaulter Wise</label>
            <select
              value={defaulterMode}
              onChange={(e) => setDefaulterMode(e.target.value as DefaulterMode)}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
            >
              <option value="class">Class Wise</option>
              <option value="student">Student Wise</option>
              <option value="family">Family Wise</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Search</label>
            <input
              type="text"
              placeholder="Name, Adm #, Family..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#102B59]"
            />
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm font-semibold text-slate-600">
            Loading fee reports and defaulter records...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-semibold text-red-700">
            {error}
          </div>
        ) : (
          <>
            {/* Selected Period Summary */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm print:rounded-lg print:border-slate-300 print:p-3 print:shadow-none">
                <p className="text-xs font-bold text-slate-500">{periodTitle} Billed</p>
                <p className="mt-2 text-2xl font-black text-[#102B59] print:text-lg">
                  {money(periodSummary.billed)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {periodSummary.invoiceCount} active invoices ({periodDetail})
                </p>
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm print:rounded-lg print:border-slate-300 print:p-3 print:shadow-none">
                <p className="text-xs font-bold text-slate-500">{periodTitle} Collected</p>
                <p className="mt-2 text-2xl font-black text-[#119B75] print:text-lg">
                  {money(periodSummary.totalReceivedInPeriod)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {periodPayments.length} payment entries
                </p>
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm print:rounded-lg print:border-slate-300 print:p-3 print:shadow-none">
                <p className="text-xs font-bold text-slate-500">{periodTitle} Dues</p>
                <p className="mt-2 text-2xl font-black text-[#D97706] print:text-lg">
                  {money(periodSummary.dues)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Unpaid in {periodDetail}</p>
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm print:rounded-lg print:border-slate-300 print:p-3 print:shadow-none">
                <p className="text-xs font-bold text-slate-500">Total Defaulter Dues</p>
                <p className="mt-2 text-2xl font-black text-[#DC2626] print:text-lg">
                  {money(totalDefaulterAmount)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {studentDefaulters.length} defaulter students
                </p>
              </div>
            </div>

            {/* Selected Period Invoices Table */}
            <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm print:rounded-lg print:border-slate-300 print:shadow-none">
              <div className="border-b border-[#E2E8F0] px-5 py-4 print:px-3 print:py-2.5">
                <h2 className="text-lg font-black text-[#102B59] print:text-base">
                  {periodTitle} ({periodDetail}) — Invoices Statement
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm print:text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-extrabold uppercase text-slate-600">
                      <th className="px-4 py-3 print:px-2.5 print:py-2">Invoice #</th>
                      <th className="px-4 py-3 print:px-2.5 print:py-2">Student</th>
                      <th className="px-4 py-3 print:px-2.5 print:py-2">Class</th>
                      <th className="px-4 py-3 print:px-2.5 print:py-2">Issue Date</th>
                      <th className="px-4 py-3 text-right print:px-2.5 print:py-2">Total</th>
                      <th className="px-4 py-3 text-right print:px-2.5 print:py-2">Paid</th>
                      <th className="px-4 py-3 text-right print:px-2.5 print:py-2">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                          No active invoices found for {periodTitle} ({periodDetail}).
                        </td>
                      </tr>
                    ) : (
                      periodInvoices.map((inv) => {
                        const st = studentMap.get(inv.student_id);
                        const stName =
                          [st?.first_name, st?.last_name].filter(Boolean).join(" ").trim() ||
                          "Student";
                        const reportSessionId = selectedSessionId === "all"
                          ? sessions.find((session) => session.is_active)?.id
                          : selectedSessionId;
                        const clsName = reportSessionId
                          ? classInfoByStudentSession.get(`${inv.student_id}:${reportSessionId}`)?.className || "—"
                          : "—";
                        const total = toNum(inv.total_amount);
                        const paid = Math.min(total, paidByInvoiceId.get(inv.id) ?? 0);
                        const bal = toNum(inv.balance_due);

                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-bold text-[#102B59] print:px-2.5 print:py-1.5">
                              {inv.invoice_number}
                            </td>
                            <td className="px-4 py-3 print:px-2.5 print:py-1.5">{stName}</td>
                            <td className="px-4 py-3 print:px-2.5 print:py-1.5">{clsName}</td>
                            <td className="px-4 py-3 print:px-2.5 print:py-1.5">
                              {fmtDate(inv.issue_date)}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold print:px-2.5 print:py-1.5">
                              {money(total)}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-[#119B75] print:px-2.5 print:py-1.5">
                              {money(paid)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-[#DC2626] print:px-2.5 print:py-1.5">
                              {money(bal)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Defaulter List (Hidden during Print) */}
            <div className="no-print-defaulters overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-black text-[#102B59]">{defaulterTitle}</h2>
                  <p className="text-xs text-slate-500">
                    Cancelled invoices excluded • Total Outstanding: {money(totalDefaulterAmount)}
                  </p>
                </div>

                <div className="no-print flex gap-1.5 rounded-xl bg-[#F4F7FC] p-1">
                  {(["class", "student", "family"] as DefaulterMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setDefaulterMode(mode)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                        defaulterMode === mode
                          ? "bg-[#2864D8] text-white"
                          : "text-slate-600 hover:text-[#102B59]"
                      }`}
                    >
                      {mode} Wise
                    </button>
                  ))}
                </div>
              </div>

              {defaulterMode === "class" && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-extrabold uppercase text-slate-600">
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Class</th>
                        <th className="px-4 py-3 text-right">Defaulter Students</th>
                        <th className="px-4 py-3 text-right">Unpaid Invoices</th>
                        <th className="px-4 py-3 text-right">Total Payable</th>
                        <th className="px-4 py-3 text-right">Total Paid</th>
                        <th className="px-4 py-3 text-right">Outstanding Dues</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classDefaulters.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                            No defaulters found for the selected filter.
                          </td>
                        </tr>
                      ) : (
                        classDefaulters.map((row, idx) => (
                          <tr key={row.classId} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3 font-bold text-[#102B59]">{row.className}</td>
                            <td className="px-4 py-3 text-right">{row.defaulterStudents}</td>
                            <td className="px-4 py-3 text-right">{row.invoiceCount}</td>
                            <td className="px-4 py-3 text-right">{money(row.totalPayable)}</td>
                            <td className="px-4 py-3 text-right text-[#119B75]">
                              {money(row.totalPaid)}
                            </td>
                            <td className="px-4 py-3 text-right font-black text-[#DC2626]">
                              {money(row.outstanding)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {defaulterMode === "student" && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-extrabold uppercase text-slate-600">
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Adm #</th>
                        <th className="px-4 py-3">Student Name</th>
                        <th className="px-4 py-3">Class</th>
                        <th className="px-4 py-3 text-right">Invoices</th>
                        <th className="px-4 py-3 text-right">Payable</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {studentDefaulters.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                            No student defaulters found.
                          </td>
                        </tr>
                      ) : (
                        studentDefaulters.map((row, idx) => (
                          <tr key={row.studentId} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3 font-mono text-xs">{row.admissionNumber}</td>
                            <td className="px-4 py-3 font-bold text-[#102B59]">
                              {row.studentName}
                            </td>
                            <td className="px-4 py-3">{row.className}</td>
                            <td className="px-4 py-3 text-right">{row.invoiceCount}</td>
                            <td className="px-4 py-3 text-right">{money(row.totalPayable)}</td>
                            <td className="px-4 py-3 text-right text-[#119B75]">
                              {money(row.totalPaid)}
                            </td>
                            <td className="px-4 py-3 text-right font-black text-[#DC2626]">
                              {money(row.outstanding)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {defaulterMode === "family" && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-extrabold uppercase text-slate-600">
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Family ID</th>
                        <th className="px-4 py-3">Children</th>
                        <th className="px-4 py-3">Classes</th>
                        <th className="px-4 py-3 text-right">Invoices</th>
                        <th className="px-4 py-3 text-right">Payable</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Family Dues</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {familyDefaulters.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                            No family defaulters found.
                          </td>
                        </tr>
                      ) : (
                        familyDefaulters.map((row, idx) => (
                          <tr key={row.familyId} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3 font-mono text-xs font-bold">
                              {row.familyId}
                            </td>
                            <td className="px-4 py-3 font-semibold text-[#102B59]">
                              {row.students.join(", ")}
                            </td>
                            <td className="px-4 py-3">{row.classes.join(", ")}</td>
                            <td className="px-4 py-3 text-right">{row.invoiceCount}</td>
                            <td className="px-4 py-3 text-right">{money(row.totalPayable)}</td>
                            <td className="px-4 py-3 text-right text-[#119B75]">
                              {money(row.totalPaid)}
                            </td>
                            <td className="px-4 py-3 text-right font-black text-[#DC2626]">
                              {money(row.outstanding)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Bottom Signatures Section (Accountant & Director) */}
            <div className="mt-10 grid grid-cols-2 gap-12 rounded-2xl border border-[#E2E8F0] bg-white px-8 py-7 shadow-sm print:mt-14 print:grid-cols-2 print:gap-16 print:rounded-none print:border-0 print:bg-transparent print:px-2 print:py-4 print:shadow-none">
              <div className="pt-8">
                <div className="w-56 border-t-2 border-slate-700 pt-2">
                  <p className="text-sm font-black text-[#102B59]">Accountant Signature</p>
                  <p className="text-xs text-slate-500">Accounts Department — TCSS</p>
                </div>
              </div>

              <div className="flex justify-end pt-8">
                <div className="w-56 border-t-2 border-slate-700 pt-2 text-right">
                  <p className="text-sm font-black text-[#102B59]">Director Signature</p>
                  <p className="text-xs text-slate-500">THE CREATIVE SCHOOLING SYSTEM</p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function AccountsReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F4F7FC] p-6 text-sm font-semibold text-slate-600">
          Loading accounts reports...
        </div>
      }
    >
      <AccountsReportsContent />
    </Suspense>
  );
}