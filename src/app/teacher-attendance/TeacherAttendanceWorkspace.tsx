"use client";

import {
  BarChart3,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  LoaderCircle,
  Printer,
  RefreshCw,
  Save,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

type AttendanceStatus = "present" | "absent" | "late" | "leave";
type AttendanceTab = "daily" | "history" | "reports" | "summary";
type Teacher = {
  staff_id: string;
  employee_number: string | null;
  first_name: string;
  last_name: string | null;
};
type Draft = { attendance_status: AttendanceStatus | ""; remarks: string };
type AttendanceRecord = {
  id: string;
  attendance_session_id: string;
  staff_id: string;
  attendance_status: AttendanceStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
};
type HistoryRecord = AttendanceRecord & {
  employee_number_snapshot: string | null;
  teacher_name_snapshot: string;
  session: { attendance_date: string } | null;
};
type Report = {
  report_type: "daily" | "monthly";
  scope: "school" | "self";
  attendance_date?: string;
  month?: string;
  attendance_session_exists?: boolean;
  reporting_days?: number;
  total_eligible_teachers: number;
  counts?: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  };
  teachers?: {
    staff_id: string;
    employee_number: string | null;
    first_name?: string;
    last_name?: string | null;
    teacher_name?: string;
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  }[];
  totals?: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  };
};
type SummaryPeriod = {
  present: number;
  absent: number;
  late: number;
  leave: number;
  not_marked: number;
  attendance_percentage: number;
  reporting_days: number;
};
type Summary = {
  scope: "school" | "self";
  today: {
    eligible_teachers: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  };
  monthly: SummaryPeriod;
  selected_range: SummaryPeriod & { date_from: string; date_to: string };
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

const STATUSES: {
  value: AttendanceStatus;
  label: string;
  selected: string;
  dot: string;
}[] = [
  {
    value: "present",
    label: "Present",
    selected: "border-emerald-600 bg-emerald-600 text-white",
    dot: "bg-emerald-500",
  },
  {
    value: "absent",
    label: "Absent",
    selected: "border-red-600 bg-red-600 text-white",
    dot: "bg-rose-500",
  },
  {
    value: "late",
    label: "Late",
    selected: "border-orange-500 bg-orange-500 text-white",
    dot: "bg-amber-500",
  },
  {
    value: "leave",
    label: "Leave",
    selected: "border-blue-600 bg-blue-600 text-white",
    dot: "bg-sky-600",
  },
];

const INPUT_CLASS =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10";
const PAGE_SIZE = 25;

function localDateValue() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localMonthValue() {
  return localDateValue().slice(0, 7);
}

function displayName(
  teacher: Pick<Teacher, "first_name" | "last_name"> | null | undefined
) {
  if (!teacher) return "Former Teacher";
  return [teacher.first_name, teacher.last_name].filter(Boolean).join(" ") || "Teacher";
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("The attendance service returned an invalid response.");
  }
  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : "The attendance request failed.";
    throw new Error(message);
  }
  return data as T;
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadCsv(filename: string, rows: unknown[][]) {
  const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function emptyDraft(): Draft {
  return { attendance_status: "", remarks: "" };
}

export default function TeacherAttendanceWorkspace({
  canManageAttendance,
}: {
  canManageAttendance: boolean;
}) {
  const [tab, setTab] = useState<AttendanceTab>(
    canManageAttendance ? "daily" : "history"
  );
  const [attendanceDate, setAttendanceDate] = useState(localDateValue);
  const [month, setMonth] = useState(localMonthValue);
  const [roster, setRoster] = useState<Teacher[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saved, setSaved] = useState<Record<string, Draft>>({});
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<Teacher[]>([]);
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyStaffId, setHistoryStaffId] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [editingRecordId, setEditingRecordId] = useState("");
  const [editingStatus, setEditingStatus] = useState<AttendanceStatus>("present");
  const [editingRemarks, setEditingRemarks] = useState("");
  const [dailyReport, setDailyReport] = useState<Report | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<Report | null>(null);
  const [reportType, setReportType] = useState<"daily" | "monthly">("daily");
  const [summaryFrom, setSummaryFrom] = useState(`${localMonthValue()}-01`);
  const [summaryTo, setSummaryTo] = useState(localDateValue);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const changedIds = useMemo(
    () =>
      roster
        .map((teacher) => teacher.staff_id)
        .filter((id) => {
          const current = drafts[id] || emptyDraft();
          const baseline = saved[id] || emptyDraft();
          return (
            current.attendance_status !== baseline.attendance_status ||
            current.remarks !== baseline.remarks
          );
        }),
    [drafts, roster, saved]
  );

  const counters = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, leave: 0, not_marked: 0 };
    for (const teacher of roster) {
      const status = drafts[teacher.staff_id]?.attendance_status;
      if (status) counts[status] += 1;
      else counts.not_marked += 1;
    }
    return counts;
  }, [drafts, roster]);

  const loadDaily = useCallback(async () => {
    if (!canManageAttendance) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await fetchJson<{
        roster: Teacher[];
        records: AttendanceRecord[];
      }>(`/api/teacher-attendance?date=${encodeURIComponent(attendanceDate)}`);
      const savedByStaff: Record<string, Draft> = {};
      for (const teacher of data.roster) savedByStaff[teacher.staff_id] = emptyDraft();
      for (const record of data.records) {
        savedByStaff[record.staff_id] = {
          attendance_status: record.attendance_status,
          remarks: record.remarks || "",
        };
      }
      setRoster(data.roster);
      setRecords(data.records);
      setSaved(savedByStaff);
      setDrafts(savedByStaff);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load attendance.");
    } finally {
      setBusy(false);
    }
  }, [attendanceDate, canManageAttendance]);

  const loadHistory = useCallback(async () => {
    setHistoryBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(historyPage),
        page_size: String(PAGE_SIZE),
      });
      if (historyFrom) params.set("date_from", historyFrom);
      if (historyTo) params.set("date_to", historyTo);
      if (canManageAttendance && historyStaffId) params.set("staff_id", historyStaffId);
      const data = await fetchJson<{
        history: HistoryRecord[];
        teacher_options: Teacher[];
        total_pages: number;
      }>(`/api/teacher-attendance/history?${params}`);
      setHistory(data.history);
      setTeacherOptions(data.teacher_options);
      setHistoryTotalPages(Math.max(1, data.total_pages));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load history.");
    } finally {
      setHistoryBusy(false);
    }
  }, [canManageAttendance, historyFrom, historyPage, historyStaffId, historyTo]);

  const loadReport = useCallback(async () => {
    setReportBusy(true);
    setError("");
    try {
      if (reportType === "daily") {
        const data = await fetchJson<Report>(
          `/api/teacher-attendance/reports?type=daily&date=${encodeURIComponent(attendanceDate)}`
        );
        setDailyReport(data);
      } else {
        const data = await fetchJson<Report>(
          `/api/teacher-attendance/reports?type=monthly&month=${encodeURIComponent(month)}`
        );
        setMonthlyReport(data);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load report.");
    } finally {
      setReportBusy(false);
    }
  }, [attendanceDate, month, reportType]);

  const loadSummary = useCallback(async () => {
    setSummaryBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        today: localDateValue(),
        date_from: summaryFrom,
        date_to: summaryTo,
      });
      setSummary(
        await fetchJson<Summary>(`/api/teacher-attendance/summary?${params}`)
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load summary.");
    } finally {
      setSummaryBusy(false);
    }
  }, [summaryFrom, summaryTo]);

  useEffect(() => {
    if (!canManageAttendance || tab !== "daily") return;
    const timer = window.setTimeout(() => void loadDaily(), 0);
    return () => window.clearTimeout(timer);
  }, [canManageAttendance, loadDaily, tab]);
  useEffect(() => {
    if (tab !== "history") return;
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory, tab]);
  useEffect(() => {
    if (tab !== "reports") return;
    const timer = window.setTimeout(() => void loadReport(), 0);
    return () => window.clearTimeout(timer);
  }, [loadReport, tab]);
  useEffect(() => {
    if (tab !== "summary") return;
    const timer = window.setTimeout(() => void loadSummary(), 0);
    return () => window.clearTimeout(timer);
  }, [loadSummary, tab]);

  function updateDraft(staffId: string, updates: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [staffId]: { ...(current[staffId] || emptyDraft()), ...updates },
    }));
  }

  function markAllPresent() {
    setDrafts((current) => {
      const next = { ...current };
      for (const teacher of roster) {
        next[teacher.staff_id] = {
          ...(next[teacher.staff_id] || emptyDraft()),
          attendance_status: "present",
        };
      }
      return next;
    });
  }

  async function saveAttendance() {
    if (!changedIds.length || busy) return;
    const changedRecords = changedIds
      .filter((staffId) => drafts[staffId]?.attendance_status)
      .map((staffId) => ({
        staff_id: staffId,
        attendance_status: drafts[staffId].attendance_status,
        remarks: drafts[staffId].remarks.trim() || null,
      }));

    if (!changedRecords.length) {
      setError("Choose a status before saving the changed attendance.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fetchJson("/api/teacher-attendance", {
        method: "POST",
        body: JSON.stringify({
          attendance_date: attendanceDate,
          records: changedRecords,
        }),
      });
      setNotice("Teacher attendance saved successfully.");
      await loadDaily();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save attendance.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCorrection(recordId: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fetchJson(`/api/teacher-attendance/records/${recordId}`, {
        method: "PATCH",
        body: JSON.stringify({
          attendance_status: editingStatus,
          remarks: editingRemarks.trim() || null,
        }),
      });
      setEditingRecordId("");
      setNotice("Attendance correction saved and audited.");
      await loadHistory();
    } catch (correctionError) {
      setError(
        correctionError instanceof Error
          ? correctionError.message
          : "Unable to correct attendance."
      );
    } finally {
      setBusy(false);
    }
  }

  function exportReport() {
    const report = reportType === "daily" ? dailyReport : monthlyReport;
    if (!report) return;
    const rows: unknown[][] = [
      reportType === "daily"
        ? ["Employee Number", "Teacher Name", "Status", "Remarks"]
        : [
            "Employee Number",
            "Teacher Name",
            "Present",
            "Absent",
            "Late",
            "Leave",
            "Not Marked",
            "Attendance %",
          ],
    ];

    if (reportType === "daily") {
      for (const teacher of report.teachers || []) {
        const status = (["present", "absent", "late", "leave"] as const).find(
          (item) => teacher[item] > 0
        );
        rows.push([
          teacher.employee_number,
          teacher.teacher_name ||
            displayName({
              first_name: teacher.first_name || "",
              last_name: teacher.last_name || null,
            }),
          status || "Not Marked",
          "",
        ]);
      }
    } else {
      for (const teacher of report.teachers || []) {
        rows.push([
          teacher.employee_number,
          teacher.teacher_name,
          teacher.present,
          teacher.absent,
          teacher.late,
          teacher.leave,
          teacher.not_marked,
          teacher.attendance_percentage.toFixed(1),
        ]);
      }
    }
    downloadCsv(
      `teacher-attendance-${reportType}-${report.attendance_date || report.month}.csv`,
      rows
    );
  }

  const visibleTabs: { id: AttendanceTab; label: string; icon: typeof CalendarCheck }[] = [
    ...(canManageAttendance
      ? [{ id: "daily" as const, label: "Daily Register", icon: CalendarCheck }]
      : []),
    { id: "history", label: "History", icon: CalendarDays },
    { id: "reports", label: "Reports", icon: BarChart3 },
    { id: "summary", label: "Summary", icon: Users },
  ];

  const activeReport = reportType === "daily" ? dailyReport : monthlyReport;
  const reportCounts =
    reportType === "daily" ? dailyReport?.counts : monthlyReport?.totals;

  return (
    <main className="mx-auto max-w-7xl px-3 pb-10 sm:px-6">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #teacher-attendance-print, #teacher-attendance-print * { visibility: visible !important; }
          #teacher-attendance-print { position: absolute; inset: 0; width: 100%; }
          #teacher-attendance-print table { width: 100%; border-collapse: collapse; }
          #teacher-attendance-print th, #teacher-attendance-print td { border: 1px solid #cbd5e1; padding: 6px; font-size: 9pt; }
        }
      `}</style>

      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-800">
            <CalendarCheck size={14} /> Staff
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#061d42] sm:text-3xl">
            Teacher Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {canManageAttendance
              ? "Record, correct, and review attendance for active Teachers."
              : "Review your own Teacher attendance history and reports."}
          </p>
        </div>
        <span className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-500 shadow-sm">
          {canManageAttendance ? "Super Admin / Principal" : "Personal view"}
        </span>
      </header>

      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Teacher attendance sections">
        {visibleTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setError("");
              setNotice("");
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
              tab === id
                ? "bg-[#061d42] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:text-[#061d42]"
            }`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </nav>

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <X size={17} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <Check size={17} className="mt-0.5 shrink-0" /> {notice}
        </div>
      )}

      {tab === "daily" && canManageAttendance && (
        <section className="space-y-5">
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-5">
            <label className="block max-w-xs text-xs font-semibold text-slate-600">
              Attendance date
              <input
                type="date"
                value={attendanceDate}
                onChange={(event) => setAttendanceDate(event.target.value)}
                className={`${INPUT_CLASS} mt-1.5`}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={markAllPresent}
                disabled={busy || roster.length === 0}
                className="rounded-xl border border-emerald-200 px-3 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrafts({ ...saved });
                  setNotice("");
                }}
                disabled={busy || changedIds.length === 0}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Clear unsaved changes
              </button>
              <button
                type="button"
                onClick={() => void loadDaily()}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {busy ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                Reload saved
              </button>
              <button
                type="button"
                onClick={() => void saveAttendance()}
                disabled={busy || changedIds.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-[#061d42] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#173c69] disabled:opacity-50"
              >
                {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}
                Save attendance
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Counter label="Active Teachers" value={roster.length} tone="navy" />
            {STATUSES.map((status) => (
              <Counter key={status.value} label={status.label} value={counters[status.value]} tone={status.value} />
            ))}
            <Counter label="Not Marked" value={counters.not_marked} tone="slate" />
          </div>

          {changedIds.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
              {changedIds.length} unsaved change{changedIds.length === 1 ? "" : "s"}.
            </p>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 sm:px-5">
              <div>
                <h2 className="font-extrabold text-[#061d42]">Daily Teacher Roster</h2>
                <p className="mt-1 text-xs text-slate-500">{formatDate(attendanceDate)} · {roster.length} eligible active Teachers</p>
              </div>
              {changedIds.length > 0 && <span className="text-[11px] font-bold text-amber-700">Unsaved changes</span>}
            </div>
            {busy && roster.length === 0 ? (
              <Loading />
            ) : roster.length === 0 ? (
              <EmptyState message="No active Teachers are available for this date." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] text-left text-sm">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Employee Number</th>
                      <th className="px-4 py-3">Teacher Name</th>
                      <th className="px-4 py-3">Attendance Status</th>
                      <th className="px-4 py-3">Remarks</th>
                      <th className="px-4 py-3">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roster.map((teacher) => {
                      const draft = drafts[teacher.staff_id] || emptyDraft();
                      const baseline = saved[teacher.staff_id] || emptyDraft();
                      const changed =
                        draft.attendance_status !== baseline.attendance_status ||
                        draft.remarks !== baseline.remarks;
                      const hasSavedRecord = Boolean(records.find((item) => item.staff_id === teacher.staff_id));
                      return (
                        <tr key={teacher.staff_id} className={changed ? "bg-amber-50/40" : ""}>
                          <td className="px-4 py-3 font-semibold text-slate-700">{teacher.employee_number || "—"}</td>
                          <td className="px-4 py-3 font-bold text-[#061d42]">{displayName(teacher)}</td>
                          <td className="px-4 py-3">
                            <div
                              className="flex flex-wrap gap-1.5"
                              role="group"
                              aria-label={`Attendance status for ${displayName(teacher)}`}
                            >
                              {STATUSES.map((status) => (
                                <button
                                  key={status.value}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    updateDraft(teacher.staff_id, {
                                      attendance_status: status.value,
                                    })
                                  }
                                  className={`min-h-8 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 sm:px-2.5 ${
                                    draft.attendance_status === status.value
                                      ? status.selected
                                      : "border-slate-200 bg-white text-slate-600 hover:border-amber-400 hover:text-[#061d42]"
                                  }`}
                                  aria-pressed={draft.attendance_status === status.value}
                                >
                                  {status.label}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              value={draft.remarks}
                              maxLength={1000}
                              disabled={busy}
                              onChange={(event) => updateDraft(teacher.staff_id, { remarks: event.target.value })}
                              className={`${INPUT_CLASS} min-w-48 py-2`}
                              placeholder="Optional remarks"
                              aria-label={`Remarks for ${displayName(teacher)}`}
                            />
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            <span className={changed ? "text-amber-700" : hasSavedRecord ? "text-emerald-700" : "text-slate-400"}>
                              {changed ? "Unsaved" : hasSavedRecord ? "Saved" : "Not marked"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {tab === "history" && (
        <section className="space-y-4">
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">From<input type="date" value={historyFrom} onChange={(event) => { setHistoryFrom(event.target.value); setHistoryPage(1); }} className={`${INPUT_CLASS} mt-1.5`} /></label>
            <label className="text-xs font-semibold text-slate-600">To<input type="date" value={historyTo} onChange={(event) => { setHistoryTo(event.target.value); setHistoryPage(1); }} className={`${INPUT_CLASS} mt-1.5`} /></label>
            {canManageAttendance && (
              <label className="text-xs font-semibold text-slate-600">Teacher
                <select value={historyStaffId} onChange={(event) => { setHistoryStaffId(event.target.value); setHistoryPage(1); }} className={`${INPUT_CLASS} mt-1.5`}>
                  <option value="">All Teachers</option>
                  {teacherOptions.map((teacher) => <option key={teacher.staff_id} value={teacher.staff_id}>{teacher.employee_number || "—"} · {displayName(teacher)}</option>)}
                </select>
              </label>
            )}
            <button type="button" onClick={() => void loadHistory()} disabled={historyBusy} className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#061d42] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
              {historyBusy ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />} Load history
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {historyBusy && history.length === 0 ? <Loading /> : history.length === 0 ? <EmptyState message="No saved attendance records match these filters." /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Employee Number</th><th className="px-4 py-3">Teacher</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Remarks</th><th className="px-4 py-3">Last updated</th>{canManageAttendance && <th className="px-4 py-3">Action</th>}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((record) => (
                      <tr key={record.id}>
                        <td className="px-4 py-3 font-semibold text-slate-700">{formatDate(record.session?.attendance_date || "")}</td>
                        <td className="px-4 py-3">{record.employee_number_snapshot || "—"}</td>
                        <td className="px-4 py-3 font-bold text-[#061d42]">{record.teacher_name_snapshot || "Former Teacher"}</td>
                        <td className="px-4 py-3">
                          {editingRecordId === record.id ? (
                            <select value={editingStatus} onChange={(event) => setEditingStatus(event.target.value as AttendanceStatus)} className={`${INPUT_CLASS} min-w-32 py-2`}>
                              {STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                            </select>
                          ) : <StatusBadge status={record.attendance_status} />}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {editingRecordId === record.id ? (
                            <input value={editingRemarks} maxLength={1000} onChange={(event) => setEditingRemarks(event.target.value)} className={`${INPUT_CLASS} min-w-40 py-2`} aria-label="Corrected attendance remarks" />
                          ) : record.remarks || "—"}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">{new Date(record.updated_at).toLocaleString()}</td>
                        {canManageAttendance && (
                          <td className="px-4 py-3">
                            {editingRecordId === record.id ? (
                              <div className="flex gap-2">
                                <button type="button" disabled={busy} onClick={() => void saveCorrection(record.id)} className="inline-flex items-center gap-1 rounded-lg bg-[#061d42] px-2.5 py-2 text-[11px] font-bold text-white disabled:opacity-50"><Save size={13} /> Save</button>
                                <button type="button" disabled={busy} onClick={() => setEditingRecordId("")} className="rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-600 disabled:opacity-50">Cancel</button>
                              </div>
                            ) : (
                              <button type="button" onClick={() => { setEditingRecordId(record.id); setEditingStatus(record.attendance_status); setEditingRemarks(record.remarks || ""); }} className="rounded-lg border border-amber-200 px-2.5 py-2 text-[11px] font-bold text-amber-800 hover:bg-amber-50">Correct</button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={historyPage} totalPages={historyTotalPages} loading={historyBusy} onChange={setHistoryPage} />
          </div>
        </section>
      )}

      {tab === "reports" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-slate-600">Report type
                <select value={reportType} onChange={(event) => setReportType(event.target.value as "daily" | "monthly")} className={`${INPUT_CLASS} mt-1.5 min-w-36`}>
                  <option value="daily">Daily</option><option value="monthly">Monthly</option>
                </select>
              </label>
              {reportType === "daily" ? (
                <label className="text-xs font-semibold text-slate-600">Attendance date<input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} className={`${INPUT_CLASS} mt-1.5`} /></label>
              ) : (
                <label className="text-xs font-semibold text-slate-600">Month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className={`${INPUT_CLASS} mt-1.5`} /></label>
              )}
              <button type="button" onClick={() => void loadReport()} disabled={reportBusy} className="inline-flex items-center gap-2 rounded-xl bg-[#061d42] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{reportBusy ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />} Generate</button>
            </div>
            {activeReport && <div className="flex gap-2"><button type="button" onClick={exportReport} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600"><Download size={15} /> CSV</button><button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600"><Printer size={15} /> Print</button></div>}
          </div>
          <div id="teacher-attendance-print" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            {!activeReport ? <EmptyState message="Choose report filters and generate a report." /> : (
              <>
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Teacher attendance report · {activeReport.scope === "self" ? "Personal" : "School"}</p><h2 className="mt-1 text-xl font-extrabold text-[#061d42]">{reportType === "daily" ? formatDate(activeReport.attendance_date || "") : activeReport.month}</h2><p className="mt-1 text-xs text-slate-500">{reportType === "monthly" ? `${activeReport.reporting_days || 0} reporting day(s) with a saved session` : `${activeReport.total_eligible_teachers} eligible Teacher(s)`}</p></div>
                  <div className="rounded-xl bg-[#f3f6fa] px-4 py-3 text-sm font-bold text-[#061d42]">{reportCounts?.attendance_percentage.toFixed(1) || "0.0"}% attendance</div>
                </div>
                <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {STATUSES.map((status) => <Counter key={status.value} label={status.label} value={reportCounts?.[status.value] || 0} tone={status.value} />)}
                  <Counter label="Not Marked" value={reportCounts?.not_marked || 0} tone="slate" />
                </div>
                <ReportTable report={activeReport} type={reportType} />
              </>
            )}
          </div>
        </section>
      )}

      {tab === "summary" && (
        <section className="space-y-4">
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">Selected range from<input type="date" value={summaryFrom} onChange={(event) => setSummaryFrom(event.target.value)} className={`${INPUT_CLASS} mt-1.5`} /></label>
            <label className="text-xs font-semibold text-slate-600">Selected range to<input type="date" value={summaryTo} onChange={(event) => setSummaryTo(event.target.value)} className={`${INPUT_CLASS} mt-1.5`} /></label>
            <button type="button" onClick={() => void loadSummary()} disabled={summaryBusy} className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#061d42] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{summaryBusy ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />} Refresh summary</button>
          </div>
          {!summary ? <EmptyState message="Choose a date range and load the summary." /> : (
            <>
              <div className="grid gap-4 lg:grid-cols-3">
                <SummaryPanel title="Today" subtitle={`${summary.today.eligible_teachers} eligible Teacher(s)`} counts={summary.today} />
                <SummaryPanel title="This month" subtitle={`${summary.monthly.reporting_days} reporting day(s) with a saved session`} counts={summary.monthly} />
                <SummaryPanel title="Selected range" subtitle={`${formatDate(summary.selected_range.date_from)} – ${formatDate(summary.selected_range.date_to)} · ${summary.selected_range.reporting_days} reporting day(s)`} counts={summary.selected_range} />
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="font-extrabold text-[#061d42]">Monthly attendance trend</h2>
                <p className="mb-5 mt-1 text-xs text-slate-500">Each point represents a date with a saved attendance session.</p>
                {summary.trend.length === 0 ? <EmptyState message="No saved attendance sessions this month." /> : (
                  <div className="space-y-3">
                    {summary.trend.map((point) => (
                      <div key={point.date} className="grid grid-cols-[78px_1fr_52px] items-center gap-3 text-xs">
                        <span className="font-semibold text-slate-600">{formatDate(point.date)}</span>
                        <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                          <div className="flex h-full" style={{ width: `${Math.min(100, point.attendance_percentage)}%` }}>
                            <span className="h-full bg-emerald-500" style={{ width: `${point.present + point.late ? (point.present / (point.present + point.late)) * 100 : 0}%` }} />
                            <span className="h-full bg-amber-500" style={{ width: `${point.present + point.late ? (point.late / (point.present + point.late)) * 100 : 0}%` }} />
                          </div>
                        </div>
                        <span className="text-right font-bold text-[#061d42]">{point.attendance_percentage.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}

function Counter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "navy" | "present" | "absent" | "late" | "leave" | "slate";
}) {
  const colors = {
    navy: "text-[#061d42]",
    present: "text-emerald-700",
    absent: "text-rose-700",
    late: "text-amber-700",
    leave: "text-sky-700",
    slate: "text-slate-600",
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${colors[tone]}`}>{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: AttendanceStatus }) {
  const item = STATUSES.find((candidate) => candidate.value === status);
  return <span className="inline-flex items-center gap-2 rounded-full bg-slate-50 px-2.5 py-1 text-xs font-bold capitalize text-slate-700"><span className={`h-2 w-2 rounded-full ${item?.dot || "bg-slate-400"}`} />{status}</span>;
}

function ReportTable({ report, type }: { report: Report; type: "daily" | "monthly" }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-left text-sm">
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>{(type === "daily" ? ["Employee Number", "Teacher", "Status"] : ["Employee Number", "Teacher", "Present", "Absent", "Late", "Leave", "Not Marked", "Attendance"]).map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(report.teachers || []).map((teacher) => (
            <tr key={teacher.staff_id}>
              <td className="px-3 py-3">{teacher.employee_number || "—"}</td>
              <td className="px-3 py-3 font-semibold text-[#061d42]">{teacher.teacher_name || displayName({ first_name: teacher.first_name || "", last_name: teacher.last_name || null })}</td>
              {type === "daily" ? (
                <td className="px-3 py-3">{(["present", "absent", "late", "leave"] as const).find((status) => teacher[status] > 0) || "Not Marked"}</td>
              ) : (
                <>
                  <td className="px-3 py-3">{teacher.present}</td><td className="px-3 py-3">{teacher.absent}</td><td className="px-3 py-3">{teacher.late}</td><td className="px-3 py-3">{teacher.leave}</td><td className="px-3 py-3">{teacher.not_marked}</td><td className="px-3 py-3 font-bold">{teacher.attendance_percentage.toFixed(1)}%</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryPanel({
  title,
  subtitle,
  counts,
}: {
  title: string;
  subtitle: string;
  counts: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    not_marked: number;
    attendance_percentage: number;
  };
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
      <p className="mt-4 text-3xl font-extrabold text-[#061d42]">{counts.attendance_percentage.toFixed(1)}%</p>
      <p className="mb-3 text-[11px] text-slate-500">Attendance (present + late / expected)</p>
      <div className="grid grid-cols-2 gap-2">
        {STATUSES.map((status) => <div key={status.value} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs"><span className="text-slate-600">{status.label}</span><strong className="text-[#061d42]">{counts[status.value]}</strong></div>)}
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs"><span className="text-slate-600">Not Marked</span><strong className="text-slate-700">{counts.not_marked}</strong></div>
      </div>
    </section>
  );
}

function Pagination({
  page,
  totalPages,
  loading,
  onChange,
}: {
  page: number;
  totalPages: number;
  loading: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
      <span className="text-xs text-slate-500">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button type="button" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => onChange(page - 1)} className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"><ChevronLeft size={17} /></button>
        <button type="button" aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => onChange(page + 1)} className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"><ChevronRight size={17} /></button>
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return <div className="px-4 py-12 text-center text-sm text-slate-500">{message}</div>;
}

function Loading() {
  return <div className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500"><LoaderCircle size={18} className="animate-spin" /> Loading attendance…</div>;
}
