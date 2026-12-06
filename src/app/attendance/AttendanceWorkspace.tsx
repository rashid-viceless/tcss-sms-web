
"use client";

import Image from "next/image";
import {
  AlertCircle,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  LoaderCircle,
  Printer,
  RefreshCw,
  Save,
  Search,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type AttendanceStatus = "present" | "absent" | "late" | "leave";
type AttendanceDraft = { status: AttendanceStatus | ""; remarks: string };

type AcademicSession = {
  id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
};

type SchoolClass = {
  id: string;
  class_name: string;
  class_order: number;
};

type Section = { id: string; class_id: string; section_name: string };

type Student = {
  enrollment_id: string;
  student_id: string;
  roll_number: string | null;
  admission_number: string;
  first_name: string;
  last_name: string | null;
  student_status: string;
  photo_url: string | null;
};

type AttendanceRecord = {
  id: string;
  student_id: string;
  attendance_status: AttendanceStatus;
  remarks: string | null;
};

type HistoryEntry = {
  id: string;
  attendance_date: string;
  class_name: string;
  section_name: string;
  summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
  };
};

type HistoryRecord = AttendanceRecord & {
  check_in_time: string | null;
  student: {
    admission_number: string;
    first_name: string;
    last_name: string | null;
    photo_url: string | null;
  } | null;
};

type DailyReport = {
  report_type: "daily";
  academic_session: AcademicSession;
  school_class: { id: string; class_name: string };
  section: { id: string; section_name: string };
  attendance_date: string;
  attendance_session_exists: boolean;
  total_enrolled_students: number;
  counts: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked: number;
    not_marked: number;
    attendance_percentage: number;
  };
  students: {
    student_id: string;
    roll_number: string | null;
    admission_number: string;
    first_name: string;
    last_name: string | null;
    attendance_status: AttendanceStatus | null;
    remarks: string | null;
  }[];
};

type MonthlyReport = {
  report_type: "monthly";
  academic_session: AcademicSession;
  school_class: { id: string; class_name: string };
  section: { id: string; section_name: string };
  month: number;
  year: number;
  date_from: string | null;
  date_to: string | null;
  total_enrolled_students: number;
  total_attendance_sessions: number;
  totals: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_entries: number;
    attendance_percentage: number;
  };
  students: {
    student_id: string;
    roll_number: string | null;
    admission_number: string;
    first_name: string;
    last_name: string | null;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_days: number;
    attendance_percentage: number;
  }[];
};

type AttendanceSummary = {
  academic_session: AcademicSession;
  date_from: string;
  date_to: string;
  today_date: string;
  today_in_range: boolean;
  today_attendance_session_exists: boolean;
  today: {
    total_enrolled_students: number;
    attendance_sessions: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_entries: number;
    not_marked: number;
    attendance_percentage: number;
  };
  monthly: {
    month: string;
    date_from: string | null;
    date_to: string | null;
    total_attendance_sessions: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_entries: number;
    attendance_percentage: number;
  };
  overall: {
    total_enrolled_students: number;
    total_attendance_sessions: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_entries: number;
    attendance_percentage: number;
  };
  classes: {
    class_id: string;
    class_name: string;
    total_students: number;
    attendance_sessions: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_entries: number;
    not_marked: number;
    attendance_percentage: number;
  }[];
  trend: {
    date: string;
    attendance_sessions: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    attendance_percentage: number;
  }[];
};

type QRScanStudent = {
  id?: string;
  student_id?: string;
  admission_number: string;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  class_name?: string;
  section_name?: string;
};

type QRScanResponse = {
  success?: boolean;
  duplicate?: boolean;
  message?: string;
  error?: string;
  student?: QRScanStudent;
  attendance?: {
    id?: string;
    attendance_status?: AttendanceStatus;
    status?: AttendanceStatus;
    check_in_time?: string | null;
  };
  attendance_session_id?: string;
};

const statuses: {
  value: AttendanceStatus;
  label: string;
  button: string;
  selected: string;
  count: string;
}[] = [
  {
    value: "present",
    label: "Present",
    button: "border-emerald-200 text-emerald-800 hover:bg-emerald-50",
    selected: "border-emerald-600 bg-emerald-600 text-white",
    count: "text-emerald-700",
  },
  {
    value: "absent",
    label: "Absent",
    button: "border-rose-200 text-rose-800 hover:bg-rose-50",
    selected: "border-rose-600 bg-rose-600 text-white",
    count: "text-rose-700",
  },
  {
    value: "late",
    label: "Late",
    button: "border-amber-200 text-amber-800 hover:bg-amber-50",
    selected: "border-amber-500 bg-amber-500 text-white",
    count: "text-amber-700",
  },
  {
    value: "leave",
    label: "Leave",
    button: "border-sky-200 text-sky-800 hover:bg-sky-50",
    selected: "border-sky-600 bg-sky-600 text-white",
    count: "text-sky-700",
  },
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10";

function localDateValue() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fullName(student: { first_name: string; last_name: string | null }) {
  return [student.first_name, student.last_name].filter(Boolean).join(" ");
}

function csvCell(value: string | number | null | undefined) {
  let text = value === null || value === undefined ? "" : String(value);

  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;

  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const contents = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const blob = new Blob([contents], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function monthName(month: number) {
  return new Date(Date.UTC(2020, month - 1, 1)).toLocaleDateString("en", {
    month: "long",
    timeZone: "UTC",
  });
}

async function responseData<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Unable to complete the request.");
  return data;
}

function StudentPhoto({ src, name }: { src: string | null; name: string }) {
  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eaf0f8] text-sm font-bold text-[#173c69]">
      <span>{name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2)}</span>
      {src && (
        <Image
          src={src}
          alt=""
          fill
          unoptimized
          sizes="44px"
          className="object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}

export default function AttendanceWorkspace({
  canManageAttendance,
}: {
  canManageAttendance: boolean;
}) {
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [sectionId, setSectionId] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(localDateValue);

  const [roster, setRoster] = useState<Student[]>([]);
  const [drafts, setDrafts] = useState<Record<string, AttendanceDraft>>({});
  const [saved, setSaved] = useState<Record<string, AttendanceDraft>>({});
  const [attendanceSessionId, setAttendanceSessionId] = useState("");

  const [tab, setTab] = useState<
    "dashboard" | "daily" | "daily-report" | "monthly-report" | "history"
  >("daily");

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyDetail, setHistoryDetail] = useState<{
    date: string;
    class_name: string;
    section_name: string;
    records: HistoryRecord[];
  } | null>(null);

  const [reportMonth, setReportMonth] = useState(new Date().getMonth() + 1);
  const [reportYear, setReportYear] = useState(new Date().getFullYear());
  const [dailyReport, setDailyReport] = useState<DailyReport | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const [dashboardDateFrom, setDashboardDateFrom] = useState("");
  const [dashboardDateTo, setDashboardDateTo] = useState("");
  const [dashboardSummary, setDashboardSummary] = useState<AttendanceSummary | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState("");

  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [classesLoading, setClassesLoading] = useState(false);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMessage, setScannerMessage] = useState("");
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerResult, setScannerResult] = useState<{
    student: QRScanStudent;
    status: AttendanceStatus;
    duplicate: boolean;
    message: string;
  } | null>(null);

  const scannedAdmissionsRef = useRef<Set<string>>(new Set());
  const scanBusyRef = useRef(false);

  const selectedSession = sessions.find((session) => session.id === sessionId);
  const dateInSession = Boolean(
    selectedSession &&
      attendanceDate >= selectedSession.start_date &&
      attendanceDate <= selectedSession.end_date
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadSessions() {
      setSessionsLoading(true);
      setError("");

      try {
        const response = await fetch("/api/attendance", {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await responseData<{
          sessions: AcademicSession[];
          active_session: AcademicSession | null;
        }>(response);

        setSessions(data.sessions);

        const active = data.active_session;
        if (active) {
          setSessionId(active.id);
          setDashboardDateFrom(active.start_date);
          setDashboardDateTo(active.end_date);

          const today = localDateValue();
          setAttendanceDate(
            today < active.start_date
              ? active.start_date
              : today > active.end_date
                ? active.end_date
                : today
          );
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load sessions.");
        }
      } finally {
        if (!controller.signal.aborted) setSessionsLoading(false);
      }
    }

    void loadSessions();
    return () => controller.abort();
  }, []);

  // Global QR scanner: it does not depend on the currently selected class or roster.
  useEffect(() => {
    if (!scannerOpen || !canManageAttendance) return;

    let cancelled = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let scannerStarted = false;

    scannedAdmissionsRef.current.clear();
    scanBusyRef.current = false;

    async function processScan(decodedText: string) {
      const admissionNumber = decodedText.trim();
      if (!admissionNumber || cancelled || scanBusyRef.current) return;

      const normalizedAdmission = admissionNumber.toUpperCase();

      if (scannedAdmissionsRef.current.has(normalizedAdmission)) return;

      scanBusyRef.current = true;
      setScannerBusy(true);
      scannedAdmissionsRef.current.add(normalizedAdmission);
      setScannerMessage(`Checking admission number: ${admissionNumber}`);
      setScannerResult(null);

      try {
        const response = await fetch("/api/attendance/qr-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ admission_number: admissionNumber }),
        });

        const data = (await response.json()) as QRScanResponse;

        if (!response.ok && !data.duplicate) {
          throw new Error(data.error || data.message || "Unable to record QR attendance.");
        }

        if (!data.student) {
          throw new Error(data.error || data.message || "Student details were not returned by the server.");
        }

        const student = data.student;
        const status =
          data.attendance?.attendance_status ||
          data.attendance?.status ||
          "present";

        const duplicate = Boolean(data.duplicate);

        setScannerResult({
          student,
          status,
          duplicate,
          message:
            data.message ||
            (duplicate
              ? "Attendance already exists for this student today. Existing record was not changed."
              : "Attendance saved successfully."),
        });

        setScannerMessage(
          duplicate
            ? `${student.admission_number}: already marked. Existing attendance was preserved.`
            : `${student.admission_number}: attendance saved successfully.`
        );

        if (!duplicate) {
          const matchedStudent = roster.find(
            (item) =>
              item.admission_number.trim().toUpperCase() === normalizedAdmission
          );

          if (matchedStudent) {
            const nextDraft: AttendanceDraft = {
              status: "present",
              remarks: drafts[matchedStudent.student_id]?.remarks || "",
            };

            setDrafts((current) => ({
              ...current,
              [matchedStudent.student_id]: nextDraft,
            }));

            setSaved((current) => ({
              ...current,
              [matchedStudent.student_id]: nextDraft,
            }));
          }

          if (data.attendance_session_id) {
            setAttendanceSessionId(data.attendance_session_id);
          }

          setNotice(`${fullName(student)} marked Present successfully.`);
          setError("");
        } else {
          setNotice(data.message || "This student already has an attendance record today.");
        }
      } catch (scanError) {
        scannedAdmissionsRef.current.delete(normalizedAdmission);
        const message =
          scanError instanceof Error
            ? scanError.message
            : "Unable to process this QR code.";

        setScannerMessage(message);
        setScannerResult(null);
        setError(message);
      } finally {
        scanBusyRef.current = false;
        if (!cancelled) setScannerBusy(false);
      }
    }

    async function startScanner() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");

        if (cancelled) return;

        scanner = new Html5Qrcode("attendance-qr-reader");

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 240, height: 240 },
            aspectRatio: 1,
          },
          (decodedText) => {
            void processScan(decodedText);
          },
          () => {
            // Ignore normal camera frame decode errors.
          }
        );

        scannerStarted = true;

        if (!cancelled) {
          setScannerMessage("Camera is ready. Scan a student QR code.");
        }
      } catch (cameraError) {
        if (!cancelled) {
          setScannerMessage(
            cameraError instanceof Error
              ? cameraError.message
              : "Unable to start camera. Please check camera permission."
          );
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;

      if (scanner && scannerStarted) {
        void scanner
          .stop()
          .then(() => scanner?.clear())
          .catch(() => {});
      }
    };
  }, [scannerOpen, canManageAttendance, roster, drafts]);

  useEffect(() => {
    if (!sessionId) return;

    const controller = new AbortController();

    async function loadClasses() {
      setClassesLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/attendance?academic_session_id=${encodeURIComponent(sessionId)}`,
          { cache: "no-store", signal: controller.signal }
        );

        const data = await responseData<{ classes: SchoolClass[] }>(response);
        setClasses(data.classes);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setClasses([]);
          setError(loadError instanceof Error ? loadError.message : "Unable to load classes.");
        }
      } finally {
        if (!controller.signal.aborted) setClassesLoading(false);
      }
    }

    void loadClasses();
    return () => controller.abort();
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !classId) {
      return;
    }

    const controller = new AbortController();

    async function loadSections() {
      setSectionsLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          academic_session_id: sessionId,
          class_id: classId,
        });

        const response = await fetch(`/api/attendance?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await responseData<{ sections: Section[] }>(response);
        setSections(data.sections);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setSections([]);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load sections."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setSectionsLoading(false);
        }
      }
    }

    void loadSections();
    return () => controller.abort();
  }, [sessionId, classId]);

  const loadRoster = useCallback(
    async (signal: AbortSignal) => {
      if (signal.aborted) return;

      if (!sessionId || !classId || !sectionId || !attendanceDate || !dateInSession) {
        setRoster([]);
        setDrafts({});
        setSaved({});
        setAttendanceSessionId("");
        setRosterLoading(false);
        return;
      }

      setRosterLoading(true);
      setError("");
      setNotice("");

      try {
        const params = new URLSearchParams({
          academic_session_id: sessionId,
          class_id: classId,
          section_id: sectionId,
          attendance_date: attendanceDate,
        });

        const response = await fetch(`/api/attendance?${params}`, {
          cache: "no-store",
          signal,
        });

        const data = await responseData<{
          roster: Student[];
          records: AttendanceRecord[];
          attendance_session: { id: string } | null;
        }>(response);

        const recordMap = new Map(data.records.map((record) => [record.student_id, record]));
        const initialDrafts: Record<string, AttendanceDraft> = {};

        for (const student of data.roster) {
          const record = recordMap.get(student.student_id);
          initialDrafts[student.student_id] = {
            status: record?.attendance_status || "",
            remarks: record?.remarks || "",
          };
        }

        setRoster(data.roster);
        setDrafts(initialDrafts);
        setSaved(initialDrafts);
        setAttendanceSessionId(data.attendance_session?.id || "");
      } catch (loadError) {
        if (!signal.aborted) {
          setRoster([]);
          setDrafts({});
          setSaved({});
          setAttendanceSessionId("");
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load student attendance."
          );
        }
      } finally {
        if (!signal.aborted) setRosterLoading(false);
      }
    },
    [sessionId, classId, sectionId, attendanceDate, dateInSession]
  );

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => loadRoster(controller.signal));
    return () => controller.abort();
  }, [loadRoster]);

  useEffect(() => {
    if (tab !== "history" || !sessionId) return;

    const controller = new AbortController();

    async function loadHistory() {
      setHistoryLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          academic_session_id: sessionId,
          page: String(historyPage),
        });

        if (classId) params.set("class_id", classId);
        if (sectionId) params.set("section_id", sectionId);
        if (historyFrom) params.set("date_from", historyFrom);
        if (historyTo) params.set("date_to", historyTo);

        const response = await fetch(`/api/attendance/history?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await responseData<{
          history: HistoryEntry[];
          total_pages: number;
        }>(response);

        setHistory(data.history);
        setHistoryTotalPages(Math.max(1, data.total_pages));
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setHistory([]);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load attendance history."
          );
        }
      } finally {
        if (!controller.signal.aborted) setHistoryLoading(false);
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, [tab, sessionId, classId, sectionId, historyFrom, historyTo, historyPage]);

  useEffect(() => {
    if (tab !== "daily-report" && tab !== "monthly-report") return;

    const controller = new AbortController();

    async function loadReport() {
      if (
        !sessionId ||
        !classId ||
        !sectionId ||
        (tab === "daily-report" && !dateInSession)
      ) {
        setDailyReport(null);
        setMonthlyReport(null);
        setReportLoading(false);
        return;
      }

      setReportLoading(true);
      setDailyReport(null);
      setMonthlyReport(null);
      setError("");

      try {
        const params = new URLSearchParams({
          type: tab === "daily-report" ? "daily" : "monthly",
          academic_session_id: sessionId,
          class_id: classId,
          section_id: sectionId,
        });

        if (tab === "daily-report") {
          params.set("attendance_date", attendanceDate);
        } else {
          params.set("month", String(reportMonth));
          params.set("year", String(reportYear));
        }

        const response = await fetch(`/api/attendance/reports?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (tab === "daily-report") {
          setDailyReport(await responseData<DailyReport>(response));
        } else {
          setMonthlyReport(await responseData<MonthlyReport>(response));
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load attendance report."
          );
        }
      } finally {
        if (!controller.signal.aborted) setReportLoading(false);
      }
    }

    void Promise.resolve().then(loadReport);
    return () => controller.abort();
  }, [
    tab,
    sessionId,
    classId,
    sectionId,
    attendanceDate,
    dateInSession,
    reportMonth,
    reportYear,
  ]);

  useEffect(() => {
    if (tab !== "dashboard") return;
    if (!selectedSession || !dashboardDateFrom || !dashboardDateTo) return;

    const controller = new AbortController();

    async function loadDashboard() {
      setDashboardLoading(true);
      setDashboardError("");

      try {
        const params = new URLSearchParams({
          academic_session_id: sessionId,
          date_from: dashboardDateFrom,
          date_to: dashboardDateTo,
          today: localDateValue(),
        });

        if (classId) params.set("class_id", classId);
        if (sectionId) params.set("section_id", sectionId);

        const response = await fetch(`/api/attendance/summary?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        setDashboardSummary(await responseData<AttendanceSummary>(response));
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setDashboardSummary(null);
          setDashboardError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load attendance summary."
          );
        }
      } finally {
        if (!controller.signal.aborted) setDashboardLoading(false);
      }
    }

    void loadDashboard();
    return () => controller.abort();
  }, [
    tab,
    sessionId,
    selectedSession,
    classId,
    sectionId,
    dashboardDateFrom,
    dashboardDateTo,
  ]);

  const summary = useMemo(() => {
    const counts = {
      total: roster.length,
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
      unmarked: 0,
    };

    for (const student of roster) {
      const status = drafts[student.student_id]?.status;
      if (status) counts[status] += 1;
      else counts.unmarked += 1;
    }

    return counts;
  }, [roster, drafts]);

  const changedIds = useMemo(
    () =>
      roster
        .map((student) => student.student_id)
        .filter((id) => {
          const draft = drafts[id];
          const baseline = saved[id];

          return (
            draft &&
            baseline &&
            (draft.status !== baseline.status || draft.remarks !== baseline.remarks)
          );
        }),
    [roster, drafts, saved]
  );

  function changeSession(value: string) {
    const session = sessions.find((item) => item.id === value);

    setSessionId(value);
    setDashboardSummary(null);
    setDashboardError("");
    setDashboardLoading(false);
    setDashboardDateFrom(session?.start_date || "");
    setDashboardDateTo(session?.end_date || "");
    setClasses([]);
    setClassId("");
    setSections([]);
    setSectionId("");
    setHistoryPage(1);

    if (session && (attendanceDate < session.start_date || attendanceDate > session.end_date)) {
      const today = localDateValue();

      setAttendanceDate(
        today < session.start_date
          ? session.start_date
          : today > session.end_date
            ? session.end_date
            : today
      );
    }
  }

  function changeClass(value: string) {
    setClassId(value);
    setDashboardSummary(null);
    setSections([]);
    setSectionId("");
    setHistoryPage(1);
  }

  function updateDraft(studentId: string, patch: Partial<AttendanceDraft>) {
    setDrafts((current) => ({
      ...current,
      [studentId]: { ...current[studentId], ...patch },
    }));
  }

  function clearUnsavedChanges() {
    if (!changedIds.length) return;
    if (!window.confirm("Discard all unsaved attendance changes?")) return;

    setDrafts((current) => {
      const next = { ...current };
      for (const studentId of changedIds) {
        next[studentId] = { ...saved[studentId] };
      }
      return next;
    });

    setNotice("Unsaved changes were cleared.");
    setError("");
  }

  async function saveAttendance() {
    if (!selectedSession || !classId || !sectionId || !dateInSession) {
      setError("Select a valid session, class, section and date before saving.");
      return;
    }

    const changedRecords = changedIds
      .filter((studentId) => drafts[studentId]?.status)
      .map((studentId) => ({
        student_id: studentId,
        attendance_status: drafts[studentId].status,
        remarks: drafts[studentId].remarks.trim() || null,
      }));

    if (!changedRecords.length) {
      setError("Choose an attendance status for changed students before saving.");
      return;
    }

    setSavingAttendance(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: sessionId,
          class_id: classId,
          section_id: sectionId,
          attendance_date: attendanceDate,
          records: changedRecords,
        }),
      });

      const data = await response.json();

      const savedStudentIds = Array.isArray(data.saved_student_ids)
        ? (data.saved_student_ids as string[])
        : response.ok
          ? changedRecords.map((record) => record.student_id)
          : [];

      if (savedStudentIds.length) {
        setSaved((current) => {
          const next = { ...current };

          for (const studentId of savedStudentIds) {
            const draft = drafts[studentId];
            if (draft) next[studentId] = { ...draft };
          }

          return next;
        });
      }

      if (!response.ok || !data.success) {
        setError(data.error || "Unable to save attendance.");

        if (savedStudentIds.length) {
          setNotice(
            `${savedStudentIds.length} attendance record(s) were saved. Review remaining unsaved changes.`
          );
        }

        return;
      }

      setAttendanceSessionId(data.attendance_session_id || attendanceSessionId);
      setNotice(`${data.saved_count} attendance record(s) saved successfully.`);

      if (tab === "history") setHistoryPage(1);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save attendance."
      );
    } finally {
      setSavingAttendance(false);
    }
  }

  async function openHistoryEntry(entry: HistoryEntry) {
    setHistoryDetail(null);
    setError("");

    try {
      const response = await fetch(
        `/api/attendance/history?attendance_session_id=${encodeURIComponent(entry.id)}`,
        { cache: "no-store" }
      );

      const data = await responseData<{
        attendance_session: { attendance_date: string };
        class_name: string;
        section_name: string;
        records: HistoryRecord[];
      }>(response);

      setHistoryDetail({
        date: data.attendance_session.attendance_date,
        class_name: data.class_name,
        section_name: data.section_name,
        records: data.records,
      });
    } catch (detailError) {
      setError(
        detailError instanceof Error
          ? detailError.message
          : "Unable to open attendance history."
      );
    }
  }

  function printReport() {
    window.print();
  }

  function exportDailyReport() {
    if (!dailyReport) return;

    downloadCsv(`attendance-daily-${dailyReport.attendance_date}.csv`, [
      ["Academic Session", dailyReport.academic_session.session_name],
      ["Class", dailyReport.school_class.class_name],
      ["Section", dailyReport.section.section_name],
      ["Attendance Date", dailyReport.attendance_date],
      [],
      ["Total Enrolled Students", dailyReport.total_enrolled_students],
      ["Marked Records", dailyReport.counts.marked],
      ["Present", dailyReport.counts.present],
      ["Absent", dailyReport.counts.absent],
      ["Late", dailyReport.counts.late],
      ["Leave", dailyReport.counts.leave],
      ["Not Marked", dailyReport.counts.not_marked],
      ["Attendance Percentage", `${dailyReport.counts.attendance_percentage.toFixed(1)}%`],
      [],
      ["Roll Number", "Admission Number", "Student Name", "Attendance Status", "Remarks"],
      ...dailyReport.students.map((student) => [
        student.roll_number,
        student.admission_number,
        fullName(student),
        student.attendance_status || "Not Marked",
        student.remarks,
      ]),
    ]);
  }

  function exportMonthlyReport() {
    if (!monthlyReport) return;

    downloadCsv(
      `attendance-monthly-${monthlyReport.year}-${String(monthlyReport.month).padStart(2, "0")}.csv`,
      [
        ["Academic Session", monthlyReport.academic_session.session_name],
        ["Class", monthlyReport.school_class.class_name],
        ["Section", monthlyReport.section.section_name],
        ["Report Month", `${monthName(monthlyReport.month)} ${monthlyReport.year}`],
        [
          "Date Range",
          monthlyReport.date_from && monthlyReport.date_to
            ? `${monthlyReport.date_from} to ${monthlyReport.date_to}`
            : "No dates within academic session",
        ],
        [],
        ["Total Attendance Sessions", monthlyReport.total_attendance_sessions],
        ["Total Present Entries", monthlyReport.totals.present],
        ["Total Absent Entries", monthlyReport.totals.absent],
        ["Total Late Entries", monthlyReport.totals.late],
        ["Total Leave Entries", monthlyReport.totals.leave],
        ["Total Marked Entries", monthlyReport.totals.marked_entries],
        ["Attendance Percentage", `${monthlyReport.totals.attendance_percentage.toFixed(1)}%`],
        [],
        [
          "Roll Number",
          "Admission Number",
          "Student Name",
          "Present Count",
          "Absent Count",
          "Late Count",
          "Leave Count",
          "Marked Days",
          "Attendance Percentage",
        ],
        ...monthlyReport.students.map((student) => [
          student.roll_number,
          student.admission_number,
          fullName(student),
          student.present,
          student.absent,
          student.late,
          student.leave,
          student.marked_days,
          `${student.attendance_percentage.toFixed(1)}%`,
        ]),
      ]
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-6 text-slate-800 sm:px-6 lg:px-9 lg:py-9">
      <style>{`
        @media print {
          @page { size: landscape; margin: 12mm; }
          body * { visibility: hidden !important; }
          #attendance-report-print,
          #attendance-report-print * { visibility: visible !important; }
          #attendance-report-print {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
            background: #fff !important;
            color: #17233b !important;
          }
          #attendance-report-print .attendance-report-actions,
          #attendance-report-print .attendance-report-filters { display: none !important; }
          #attendance-report-print table { width: 100% !important; border-collapse: collapse !important; }
          #attendance-report-print th,
          #attendance-report-print td {
            border: 1px solid #cbd5e1 !important;
            padding: 6px !important;
            color: #17233b !important;
            font-size: 9pt !important;
          }
          #attendance-report-print th { background: #edf2f8 !important; }
          #attendance-report-print .report-card { border: 1px solid #cbd5e1 !important; box-shadow: none !important; }
        }
      `}</style>

      <div className="mx-auto max-w-7xl">
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-800">
              <CalendarCheck size={14} /> Academics
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#061d42] sm:text-3xl">
              Student Attendance
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Record and review student attendance by academic session.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 shadow-sm">
            {canManageAttendance ? "Attendance manager" : "Read-only attendance access"}
          </div>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold text-[#061d42]">
            <Search size={17} className="text-amber-600" />
            Select attendance group
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block text-xs font-semibold text-slate-600">
              Academic session
              <select
                value={sessionId}
                onChange={(event) => changeSession(event.target.value)}
                disabled={sessionsLoading || savingAttendance}
                className={`${inputClass} mt-1.5`}
              >
                <option value="">
                  {sessionsLoading ? "Loading sessions…" : "Select a session"}
                </option>
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.session_name}{session.is_active ? " · Active" : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Class
              <select
                value={classId}
                onChange={(event) => changeClass(event.target.value)}
                disabled={!sessionId || classesLoading || savingAttendance}
                className={`${inputClass} mt-1.5`}
              >
                <option value="">
                  {classesLoading
                    ? "Loading classes…"
                    : tab === "dashboard"
                      ? "All classes"
                      : "Select a class"}
                </option>
                {classes.map((schoolClass) => (
                  <option key={schoolClass.id} value={schoolClass.id}>
                    {schoolClass.class_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Section
              <select
                value={sectionId}
                onChange={(event) => {
                  setSectionId(event.target.value);
                  setDashboardSummary(null);
                  setHistoryPage(1);
                }}
                disabled={!classId || sectionsLoading || savingAttendance}
                className={`${inputClass} mt-1.5`}
              >
                <option value="">
                  {sectionsLoading
                    ? "Loading sections…"
                    : tab === "dashboard"
                      ? "All sections"
                      : "Select a section"}
                </option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.section_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Attendance date
              <input
                type="date"
                value={attendanceDate}
                min={selectedSession?.start_date}
                max={selectedSession?.end_date}
                onChange={(event) => setAttendanceDate(event.target.value)}
                disabled={!sessionId || savingAttendance}
                className={`${inputClass} mt-1.5`}
              />
            </label>
          </div>

          {selectedSession && !dateInSession && (
            <p className="mt-3 flex items-center gap-2 text-sm font-medium text-rose-700">
              <AlertCircle size={16} />
              Choose a date within {selectedSession.session_name} ({formatDate(selectedSession.start_date)} – {formatDate(selectedSession.end_date)}).
            </p>
          )}
        </section>

        {(error || notice) && (
          <div
            className={`mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
              error
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {error ? (
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
            ) : (
              <Check size={18} className="mt-0.5 shrink-0" />
            )}
            <span>{error || notice}</span>
            <button
              type="button"
              onClick={() => {
                setError("");
                setNotice("");
              }}
              className="ml-auto rounded p-1 hover:bg-black/5"
              aria-label="Dismiss message"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setTab("dashboard")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${
              tab === "dashboard"
                ? "border-amber-500 text-[#061d42]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <BarChart3 size={16} /> Summary dashboard
          </button>

          <button
            type="button"
            onClick={() => setTab("daily")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${
              tab === "daily"
                ? "border-amber-500 text-[#061d42]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <CalendarDays size={16} /> Daily attendance
          </button>

          <button
            type="button"
            onClick={() => setTab("daily-report")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${
              tab === "daily-report"
                ? "border-amber-500 text-[#061d42]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <CalendarCheck size={16} /> Daily report
          </button>

          <button
            type="button"
            onClick={() => setTab("monthly-report")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${
              tab === "monthly-report"
                ? "border-amber-500 text-[#061d42]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <ClipboardList size={16} /> Monthly report
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("history");
              setHistoryPage(1);
            }}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${
              tab === "history"
                ? "border-amber-500 text-[#061d42]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <ClipboardList size={16} /> Attendance history
          </button>
        </div>

        {tab === "dashboard" ? (
          <section className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="mb-4">
                <h2 className="font-bold text-[#061d42]">Attendance summary dashboard</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Session, class and section follow the selectors above. Leave class or section blank to include all available groups.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Date from
                  <input
                    type="date"
                    value={dashboardDateFrom}
                    min={selectedSession?.start_date}
                    max={dashboardDateTo || selectedSession?.end_date}
                    onChange={(event) => {
                      setDashboardDateFrom(event.target.value);
                      setDashboardSummary(null);
                      setDashboardLoading(false);
                    }}
                    disabled={!sessionId}
                    className={`${inputClass} mt-1.5`}
                  />
                </label>

                <label className="text-xs font-semibold text-slate-600">
                  Date to
                  <input
                    type="date"
                    value={dashboardDateTo}
                    min={dashboardDateFrom || selectedSession?.start_date}
                    max={selectedSession?.end_date}
                    onChange={(event) => {
                      setDashboardDateTo(event.target.value);
                      setDashboardSummary(null);
                      setDashboardLoading(false);
                    }}
                    disabled={!sessionId}
                    className={`${inputClass} mt-1.5`}
                  />
                </label>
              </div>
            </div>

            {dashboardError && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <span>{dashboardError}</span>
              </div>
            )}

            {dashboardLoading ? (
              <LoadingState label="Loading attendance summary…" />
            ) : !sessionId ? (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <EmptyState
                  icon={<Search size={23} />}
                  title="Select an academic session"
                  message="Choose an academic session above to view attendance statistics."
                />
              </div>
            ) : !dashboardDateFrom ||
              !dashboardDateTo ||
              dashboardDateFrom > dashboardDateTo ? (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <EmptyState
                  icon={<CalendarDays size={23} />}
                  title="Choose a valid date range"
                  message="Select a start and end date within the academic session."
                />
              </div>
            ) : dashboardSummary ? (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                  <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                        Today&apos;s attendance
                      </p>
                      <h2 className="mt-1 text-lg font-extrabold text-[#061d42]">
                        {formatDate(dashboardSummary.today_date)}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500">
                      {dashboardSummary.today_in_range
                        ? `${dashboardSummary.today.attendance_sessions} attendance session(s) held`
                        : "Attendance today is outside the selected session or date range"}
                    </p>
                  </div>

                  {!dashboardSummary.today_in_range ||
                  !dashboardSummary.today_attendance_session_exists ? (
                    <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      {dashboardSummary.today_in_range
                        ? "No attendance session exists today. Students are not treated as absent or unmarked."
                        : "Today's figures are unavailable because today is outside the selected date range."}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
                    <SummaryCard
                      label="Total enrolled students"
                      value={dashboardSummary.today.total_enrolled_students}
                      icon={<Users size={17} />}
                    />
                    {statuses.map((status) => (
                      <SummaryCard
                        key={status.value}
                        label={status.label}
                        value={dashboardSummary.today[status.value]}
                        color={status.count}
                      />
                    ))}
                    <SummaryCard
                      label="Not marked"
                      value={dashboardSummary.today.not_marked}
                      color="text-slate-600"
                    />
                    <SummaryCard
                      label="Attendance"
                      value={`${dashboardSummary.today.attendance_percentage.toFixed(1)}%`}
                      color="text-[#061d42]"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                  <div className="mb-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                      Monthly summary
                    </p>
                    <h2 className="mt-1 text-lg font-extrabold text-[#061d42]">
                      {new Date(`${dashboardSummary.monthly.month}-01T00:00:00`).toLocaleDateString(
                        "en",
                        { month: "long", year: "numeric" }
                      )}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {dashboardSummary.monthly.date_from && dashboardSummary.monthly.date_to
                        ? `${formatDate(dashboardSummary.monthly.date_from)} – ${formatDate(dashboardSummary.monthly.date_to)} · Actual sessions only`
                        : "No dates from this month are inside the selected range"}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                    <SummaryCard
                      label="Attendance sessions"
                      value={dashboardSummary.monthly.total_attendance_sessions}
                      icon={<CalendarCheck size={17} />}
                    />
                    {statuses.map((status) => (
                      <SummaryCard
                        key={status.value}
                        label={`Total ${status.label.toLowerCase()}`}
                        value={dashboardSummary.monthly[status.value]}
                        color={status.count}
                      />
                    ))}
                    <SummaryCard
                      label="Attendance"
                      value={`${dashboardSummary.monthly.attendance_percentage.toFixed(1)}%`}
                      color="text-[#061d42]"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                  <div className="mb-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                      Selected date range
                    </p>
                    <h2 className="mt-1 text-lg font-extrabold text-[#061d42]">
                      Overall attendance statistics
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {dashboardSummary.academic_session.session_name} · {formatDate(dashboardSummary.date_from)} – {formatDate(dashboardSummary.date_to)}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
                    <SummaryCard
                      label="Total enrolled students"
                      value={dashboardSummary.overall.total_enrolled_students}
                      icon={<Users size={17} />}
                    />
                    <SummaryCard
                      label="Attendance sessions"
                      value={dashboardSummary.overall.total_attendance_sessions}
                      icon={<CalendarCheck size={17} />}
                    />
                    {statuses.map((status) => (
                      <SummaryCard
                        key={status.value}
                        label={`Total ${status.label.toLowerCase()}`}
                        value={dashboardSummary.overall[status.value]}
                        color={status.count}
                      />
                    ))}
                    <SummaryCard
                      label="Attendance"
                      value={`${dashboardSummary.overall.attendance_percentage.toFixed(1)}%`}
                      color="text-[#061d42]"
                    />
                  </div>
                </div>

                <div className="grid gap-5 xl:grid-cols-2">
                  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
                      <h2 className="font-bold text-[#061d42]">Class-wise attendance</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Not marked counts eligible student entries for attendance sessions held in the selected range.
                      </p>
                    </div>

                    {dashboardSummary.classes.length === 0 ? (
                      <EmptyState
                        icon={<Users size={22} />}
                        title="No classes found"
                        message="No classes are available for this academic session and filter."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-xs">
                          <thead className="bg-[#edf2f8] text-[10px] uppercase tracking-wide text-[#173c69]">
                            <tr>
                              {[
                                "Class",
                                "Total students",
                                "Present",
                                "Absent",
                                "Late",
                                "Leave",
                                "Not marked",
                                "Attendance",
                              ].map((heading) => (
                                <th
                                  key={heading}
                                  scope="col"
                                  className="whitespace-nowrap px-3 py-3 font-bold"
                                >
                                  {heading}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-700">
                            {dashboardSummary.classes.map((schoolClass) => (
                              <tr key={schoolClass.class_id}>
                                <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#061d42]">
                                  {schoolClass.class_name}
                                </td>
                                <td className="px-3 py-3">{schoolClass.total_students}</td>
                                <td className="px-3 py-3 text-emerald-700">{schoolClass.present}</td>
                                <td className="px-3 py-3 text-rose-700">{schoolClass.absent}</td>
                                <td className="px-3 py-3 text-amber-700">{schoolClass.late}</td>
                                <td className="px-3 py-3 text-sky-700">{schoolClass.leave}</td>
                                <td className="px-3 py-3 text-slate-600">{schoolClass.not_marked}</td>
                                <td className="px-3 py-3 font-bold text-[#061d42]">
                                  {schoolClass.attendance_percentage.toFixed(1)}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                    <div className="mb-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
                        Daily trend
                      </p>
                      <h2 className="mt-1 font-bold text-[#061d42]">
                        Attendance percentage over time
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Only dates with an attendance session are plotted. Percentages use marked entries.
                      </p>
                    </div>

                    {dashboardSummary.trend.length ? (
                      <AttendanceTrendChart points={dashboardSummary.trend} />
                    ) : (
                      <EmptyState
                        icon={<BarChart3 size={22} />}
                        title="No attendance trend yet"
                        message="No attendance sessions exist in the selected date range."
                      />
                    )}
                  </section>
                </div>
              </>
            ) : null}
          </section>
        ) : tab === "daily" ? (
          <section>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <SummaryCard label="Total students" value={summary.total} icon={<Users size={17} />} />
              {statuses.map((status) => (
                <SummaryCard
                  key={status.value}
                  label={status.label}
                  value={summary[status.value]}
                  color={status.count}
                />
              ))}
              <SummaryCard
                label="Not marked"
                value={summary.unmarked}
                color="text-slate-600"
              />
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div>
                  <h2 className="font-bold text-[#061d42]">Class roster</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {selectedSession?.session_name || "Choose a session"}
                    {classId
                      ? ` · ${classes.find((item) => item.id === classId)?.class_name || ""}`
                      : ""}
                    {sectionId
                      ? ` · ${sections.find((item) => item.id === sectionId)?.section_name || ""}`
                      : ""}
                    {sectionId && attendanceDate ? ` · ${formatDate(attendanceDate)}` : ""}
                  </p>
                </div>

                {canManageAttendance && (
                  <div className="flex flex-wrap gap-2">
                    {roster.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrafts((current) =>
                            Object.fromEntries(
                              roster.map((student) => [
                                student.student_id,
                                {
                                  ...current[student.student_id],
                                  status: "present",
                                },
                              ])
                            )
                          );
                          setError("");
                          setNotice("");
                        }}
                        disabled={savingAttendance}
                        className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                      >
                        Mark all present
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setScannerResult(null);
                        setScannerOpen((current) => !current);
                        setScannerMessage("");
                        setError("");
                        setNotice("");
                      }}
                      disabled={savingAttendance}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#061d42] px-3 py-2 text-xs font-bold text-[#061d42] hover:bg-blue-50"
                    >
                      {scannerOpen ? "Close QR Scanner" : "Scan Student QR"}
                    </button>

                    {roster.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={clearUnsavedChanges}
                          disabled={!changedIds.length || savingAttendance}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Clear unsaved changes
                        </button>

                        <button
                          type="button"
                          onClick={() => void saveAttendance()}
                          disabled={!changedIds.length || savingAttendance}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#061d42] px-4 py-2 text-xs font-bold text-white hover:bg-[#123a6c] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {savingAttendance ? (
                            <LoaderCircle size={15} className="animate-spin" />
                          ) : (
                            <Save size={15} />
                          )}
                          Save attendance
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {scannerOpen && canManageAttendance && (
                <div className="border-b border-slate-100 bg-slate-50 p-4 sm:p-6">
                  <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-[#061d42]">
                          Global Student QR Attendance Scanner
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          تمام Classes کے طلبہ کو ایک ہی Scanner سے Scan کریں۔
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setScannerOpen(false)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                        aria-label="Close scanner"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div
                      id="attendance-qr-reader"
                      className="min-h-[280px] overflow-hidden rounded-xl border border-slate-200"
                    />

                    <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-sm font-medium text-[#173c69]">
                      {scannerBusy && <LoaderCircle size={16} className="animate-spin" />}
                      {scannerMessage || "Waiting for QR code..."}
                    </p>

                    {scannerResult && (
                      <div
                        className={`mt-4 rounded-xl border p-4 ${
                          scannerResult.duplicate
                            ? "border-amber-200 bg-amber-50"
                            : "border-emerald-200 bg-emerald-50"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <StudentPhoto
                            src={scannerResult.student.photo_url}
                            name={fullName(scannerResult.student)}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[#061d42]">
                              {fullName(scannerResult.student)}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600">
                              {scannerResult.student.admission_number}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                              scannerResult.duplicate
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {scannerResult.duplicate ? "Already marked" : scannerResult.status}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-black/5 pt-3 text-xs">
                          <p>
                            <span className="font-bold text-slate-500">Class:</span>{" "}
                            {scannerResult.student.class_name || "—"}
                          </p>
                          <p>
                            <span className="font-bold text-slate-500">Section:</span>{" "}
                            {scannerResult.student.section_name || "—"}
                          </p>
                        </div>

                        <p className="mt-3 text-xs font-semibold text-slate-700">
                          {scannerResult.message}
                        </p>
                      </div>
                    )}

                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      QR Code میں Admission Number ہونا ضروری ہے، مثلاً STD-TCSS-102۔
                      Attendance کامیاب Scan کے بعد خودکار طور پر Save ہوگی۔ پہلے سے
                      موجود Attendance تبدیل نہیں ہوگی۔
                    </p>
                  </div>
                </div>
              )}

              {rosterLoading ? (
                <LoadingState label="Loading enrolled students…" />
              ) : !sessionId || !classId || !sectionId ? (
                <EmptyState
                  icon={<Search size={23} />}
                  title="Choose a class and section"
                  message="Select an academic session, class, section and date to load the student roster. QR Scanner can still be used without selecting a class or section."
                />
              ) : !dateInSession ? (
                <EmptyState
                  icon={<CalendarDays size={23} />}
                  title="Date outside session"
                  message="The selected attendance date must fall within the academic session."
                />
              ) : roster.length === 0 ? (
                <EmptyState
                  icon={<Users size={23} />}
                  title="No enrolled students found"
                  message="There are no active students enrolled in this section for the selected academic session."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {roster.map((student) => {
                    const name = fullName(student);
                    const draft = drafts[student.student_id] || {
                      status: "",
                      remarks: "",
                    };
                    const baseline = saved[student.student_id];

                    const hasChanged = Boolean(
                      baseline &&
                        (draft.status !== baseline.status ||
                          draft.remarks !== baseline.remarks)
                    );

                    return (
                      <article
                        key={student.student_id}
                        className="grid gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(210px,1fr)_minmax(280px,1.3fr)_minmax(190px,0.8fr)] lg:items-center"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <StudentPhoto src={student.photo_url} name={name} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-800">
                              {name}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {student.admission_number}
                              {student.roll_number ? ` · Roll ${student.roll_number}` : ""}
                            </p>
                            <span
                              className={`mt-1 inline-block text-[10px] font-bold uppercase tracking-wide ${
                                hasChanged
                                  ? "text-amber-700"
                                  : baseline?.status
                                    ? "text-emerald-700"
                                    : "text-slate-400"
                              }`}
                            >
                              {hasChanged
                                ? "Unsaved change"
                                : baseline?.status
                                  ? "Saved"
                                  : "Not marked"}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {statuses.map((status) => (
                            <button
                              key={status.value}
                              type="button"
                              disabled={!canManageAttendance || savingAttendance}
                              onClick={() =>
                                updateDraft(student.student_id, {
                                  status: status.value,
                                })
                              }
                              aria-pressed={draft.status === status.value}
                              className={`rounded-lg border px-2 py-2 text-xs font-bold transition disabled:cursor-default ${
                                draft.status === status.value
                                  ? status.selected
                                  : status.button
                              }`}
                            >
                              {status.label}
                            </button>
                          ))}
                        </div>

                        <label className="block text-[11px] font-semibold text-slate-500">
                          Remarks
                          <input
                            type="text"
                            maxLength={1000}
                            value={draft.remarks}
                            readOnly={!canManageAttendance || savingAttendance}
                            onChange={(event) =>
                              updateDraft(student.student_id, {
                                remarks: event.target.value,
                              })
                            }
                            placeholder="Optional note"
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-amber-500 read-only:bg-slate-50"
                          />
                        </label>
                      </article>
                    );
                  })}
                </div>
              )}

              {canManageAttendance && changedIds.length > 0 && roster.length > 0 && (
                <div className="flex flex-col gap-2 border-t border-amber-100 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <span>{changedIds.length} unsaved student change(s)</span>
                  <button
                    type="button"
                    onClick={() => void saveAttendance()}
                    disabled={savingAttendance}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#061d42] px-4 py-2 font-bold text-white hover:bg-[#123a6c] disabled:opacity-50"
                  >
                    {savingAttendance ? (
                      <LoaderCircle size={15} className="animate-spin" />
                    ) : (
                      <Save size={15} />
                    )}
                    Save changes
                  </button>
                </div>
              )}

              {attendanceSessionId && (
                <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-6">
                  Saved attendance exists for this section and date. Changes update the existing records.
                </div>
              )}

              {!canManageAttendance && roster.length > 0 && (
                <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:px-6">
                  Your role has read-only access. Attendance changes are limited to Super Admins and Principals.
                </div>
              )}
            </div>
          </section>
        ) : tab === "daily-report" ? (
          <section id="attendance-report-print" className="space-y-5">
            <div className="attendance-report-filters flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h2 className="font-bold text-[#061d42]">Daily attendance report</h2>
                <p className="mt-1 text-xs text-slate-500">
                  The date follows the Attendance Date selector above.
                </p>
              </div>

              <ReportActions
                disabled={!dailyReport || reportLoading}
                onPrint={printReport}
                onExport={exportDailyReport}
              />
            </div>

            {!sessionId || !classId || !sectionId || !dateInSession ? (
              <EmptyState
                icon={<Search size={23} />}
                title="Choose a session, class and section"
                message="Select all attendance filters above to prepare the daily report."
              />
            ) : reportLoading ? (
              <LoadingState label="Preparing daily attendance report…" />
            ) : dailyReport ? (
              <>
                <ReportHeading
                  title="Daily Student Attendance Report"
                  session={dailyReport.academic_session.session_name}
                  className={dailyReport.school_class.class_name}
                  section={dailyReport.section.section_name}
                  period={formatDate(dailyReport.attendance_date)}
                />

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  <SummaryCard
                    label="Total enrolled"
                    value={dailyReport.total_enrolled_students}
                    icon={<Users size={17} />}
                  />
                  <SummaryCard
                    label="Marked records"
                    value={dailyReport.counts.marked}
                    color="text-[#173c69]"
                  />
                  {statuses.map((status) => (
                    <SummaryCard
                      key={status.value}
                      label={status.label}
                      value={dailyReport.counts[status.value]}
                      color={status.count}
                    />
                  ))}
                  <SummaryCard
                    label="Not marked"
                    value={dailyReport.counts.not_marked}
                    color="text-slate-600"
                  />
                  <SummaryCard
                    label="Attendance"
                    value={`${dailyReport.counts.attendance_percentage.toFixed(1)}%`}
                    color="text-[#061d42]"
                  />
                </div>

                {!dailyReport.attendance_session_exists ? (
                  <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <EmptyState
                      icon={<CalendarDays size={23} />}
                      title="No attendance session for this date"
                      message="No attendance was recorded for this section on the selected date. Dates without a session are not treated as absent."
                    />
                  </div>
                ) : (
                  <ReportTable
                    headers={[
                      "Roll Number",
                      "Admission Number",
                      "Student Name",
                      "Attendance Status",
                      "Remarks",
                    ]}
                    emptyMessage="No active enrolled students were found for this section and date."
                  >
                    {dailyReport.students.map((student) => (
                      <tr key={student.student_id}>
                        <td>{student.roll_number || "—"}</td>
                        <td>{student.admission_number}</td>
                        <td>{fullName(student)}</td>
                        <td className="capitalize">
                          {student.attendance_status || "Not Marked"}
                        </td>
                        <td>{student.remarks || "—"}</td>
                      </tr>
                    ))}
                  </ReportTable>
                )}
              </>
            ) : null}
          </section>
        ) : tab === "monthly-report" ? (
          <section id="attendance-report-print" className="space-y-5">
            <div className="attendance-report-filters flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:px-6">
              <div className="grid flex-1 gap-3 sm:max-w-md sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Report month
                  <select
                    value={reportMonth}
                    onChange={(event) => setReportMonth(Number(event.target.value))}
                    className={`${inputClass} mt-1.5`}
                  >
                    {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                      <option key={month} value={month}>
                        {monthName(month)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-semibold text-slate-600">
                  Report year
                  <input
                    type="number"
                    min="1900"
                    max="9998"
                    value={reportYear}
                    onChange={(event) => setReportYear(Number(event.target.value))}
                    className={`${inputClass} mt-1.5`}
                  />
                </label>
              </div>

              <ReportActions
                disabled={!monthlyReport || reportLoading}
                onPrint={printReport}
                onExport={exportMonthlyReport}
              />
            </div>

            {!sessionId || !classId || !sectionId || reportYear < 1900 || reportYear > 9998 ? (
              <EmptyState
                icon={<Search size={23} />}
                title="Choose a session, class and section"
                message="Select all attendance filters and a valid year to prepare the monthly report."
              />
            ) : reportLoading ? (
              <LoadingState label="Preparing monthly attendance report…" />
            ) : monthlyReport ? (
              <>
                <ReportHeading
                  title="Monthly Student Attendance Report"
                  session={monthlyReport.academic_session.session_name}
                  className={monthlyReport.school_class.class_name}
                  section={monthlyReport.section.section_name}
                  period={`${monthName(monthlyReport.month)} ${monthlyReport.year}${
                    monthlyReport.date_from && monthlyReport.date_to
                      ? ` · ${formatDate(monthlyReport.date_from)} – ${formatDate(monthlyReport.date_to)}`
                      : " · No dates within academic session"
                  }`}
                />

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  <SummaryCard
                    label="Attendance sessions"
                    value={monthlyReport.total_attendance_sessions}
                    icon={<CalendarCheck size={17} />}
                  />
                  {statuses.map((status) => (
                    <SummaryCard
                      key={status.value}
                      label={`${status.label} entries`}
                      value={monthlyReport.totals[status.value]}
                      color={status.count}
                    />
                  ))}
                  <SummaryCard
                    label="Marked entries"
                    value={monthlyReport.totals.marked_entries}
                    color="text-[#173c69]"
                  />
                  <SummaryCard
                    label="Attendance"
                    value={`${monthlyReport.totals.attendance_percentage.toFixed(1)}%`}
                    color="text-[#061d42]"
                  />
                </div>

                <ReportTable
                  headers={[
                    "Roll Number",
                    "Admission Number",
                    "Student Name",
                    "Present",
                    "Absent",
                    "Late",
                    "Leave",
                    "Marked Days",
                    "Attendance",
                  ]}
                  emptyMessage="No active enrolled students were found for this section in the selected session."
                >
                  {monthlyReport.students.map((student) => (
                    <tr key={student.student_id}>
                      <td>{student.roll_number || "—"}</td>
                      <td>{student.admission_number}</td>
                      <td>{fullName(student)}</td>
                      <td>{student.present}</td>
                      <td>{student.absent}</td>
                      <td>{student.late}</td>
                      <td>{student.leave}</td>
                      <td>{student.marked_days}</td>
                      <td>{student.attendance_percentage.toFixed(1)}%</td>
                    </tr>
                  ))}
                </ReportTable>
              </>
            ) : null}
          </section>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-4 sm:p-6">
              <div className="mb-4">
                <h2 className="font-bold text-[#061d42]">Attendance history</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Filter saved attendance and open a register to review student records.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-[11px] font-semibold text-slate-600">
                  Date from
                  <input
                    type="date"
                    value={historyFrom}
                    max={historyTo || undefined}
                    onChange={(event) => {
                      setHistoryFrom(event.target.value);
                      setHistoryPage(1);
                    }}
                    className={`${inputClass} mt-1`}
                  />
                </label>

                <label className="text-[11px] font-semibold text-slate-600">
                  Date to
                  <input
                    type="date"
                    value={historyTo}
                    min={historyFrom || undefined}
                    onChange={(event) => {
                      setHistoryTo(event.target.value);
                      setHistoryPage(1);
                    }}
                    className={`${inputClass} mt-1`}
                  />
                </label>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryFrom("");
                      setHistoryTo("");
                      setHistoryPage(1);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw size={14} /> Clear date range
                  </button>
                </div>
              </div>

              <p className="mt-3 text-[11px] text-slate-500">
                Session, class and section filters follow the selectors above.
              </p>
            </div>

            {historyLoading ? (
              <LoadingState label="Loading attendance history…" />
            ) : !sessionId ? (
              <EmptyState
                icon={<Search size={23} />}
                title="Select an academic session"
                message="Choose a session above to view its attendance history."
              />
            ) : history.length === 0 ? (
              <EmptyState
                icon={<ClipboardList size={23} />}
                title="No attendance history found"
                message="Try a different session, class, section or date range."
              />
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {history.map((entry) => (
                    <button
                      type="button"
                      key={entry.id}
                      onClick={() => void openHistoryEntry(entry)}
                      className="grid w-full gap-3 px-4 py-4 text-left transition hover:bg-slate-50 sm:px-6 lg:grid-cols-[1.5fr_repeat(5,minmax(55px,0.6fr))_auto] lg:items-center"
                    >
                      <span>
                        <span className="block text-sm font-bold text-[#061d42]">
                          {formatDate(entry.attendance_date)}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          {entry.class_name} · {entry.section_name}
                        </span>
                      </span>

                      <HistoryCount label="Total students" value={entry.summary.total} />

                      {statuses.map((status) => (
                        <HistoryCount
                          key={status.value}
                          label={status.label}
                          value={entry.summary[status.value]}
                        />
                      ))}

                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                        Open <ChevronRight size={15} />
                      </span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 sm:px-6">
                  <span className="text-xs text-slate-500">
                    Page {historyPage} of {historyTotalPages}
                  </span>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setHistoryPage((page) => Math.max(1, page - 1))}
                      disabled={historyPage <= 1 || historyLoading}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setHistoryPage((page) => Math.min(historyTotalPages, page + 1))
                      }
                      disabled={historyPage >= historyTotalPages || historyLoading}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"
                      aria-label="Next page"
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {historyDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061d42]/60 p-3 sm:p-6">
          <section className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between border-b border-slate-100 p-4 sm:p-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">
                  Saved attendance register
                </p>
                <h2 className="mt-1 text-lg font-extrabold text-[#061d42]">
                  {historyDetail.class_name} · {historyDetail.section_name}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {formatDate(historyDetail.date)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setHistoryDetail(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close register"
              >
                <X size={20} />
              </button>
            </header>

            <div className="overflow-auto p-4 sm:p-6">
              {!historyDetail.records.length ? (
                <EmptyState
                  icon={<ClipboardList size={22} />}
                  title="No saved student records"
                  message="This attendance session does not contain any visible student records."
                />
              ) : (
                <div className="space-y-2">
                  {historyDetail.records.map((record) => {
                    const name = record.student
                      ? fullName(record.student)
                      : "Student record unavailable";

                    const status = statuses.find(
                      (item) => item.value === record.attendance_status
                    );

                    return (
                      <div
                        key={record.id}
                        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3"
                      >
                        {record.student ? (
                          <StudentPhoto src={record.student.photo_url} name={name} />
                        ) : (
                          <div className="h-11 w-11 rounded-full bg-slate-100" />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-800">
                            {name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {record.student?.admission_number || "Details unavailable"}
                          </p>
                        </div>

                        <span
                          className={`rounded-full bg-slate-50 px-3 py-1 text-xs font-bold capitalize ${
                            status?.count || "text-slate-600"
                          }`}
                        >
                          {record.attendance_status}
                        </span>

                        {record.check_in_time && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <Clock3 size={13} />
                            {new Date(record.check_in_time).toLocaleTimeString()}
                          </span>
                        )}

                        {record.remarks && (
                          <p className="basis-full pl-14 text-xs text-slate-500">
                            {record.remarks}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function SummaryCard({
  label,
  value,
  color = "text-[#061d42]",
  icon,
}: {
  label: string;
  value: number | string;
  color?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">
          {label}
        </span>
        {icon && <span className="text-amber-600">{icon}</span>}
      </div>
      <p className={`mt-2 text-2xl font-extrabold ${color}`}>{value}</p>
    </div>
  );
}

function AttendanceTrendChart({
  points,
}: {
  points: AttendanceSummary["trend"];
}) {
  const width = 720;
  const height = 300;
  const padding = { top: 16, right: 18, bottom: 46, left: 44 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const x = (index: number) =>
    padding.left +
    (points.length === 1
      ? plotWidth / 2
      : (index / (points.length - 1)) * plotWidth);

  const y = (percentage: number) =>
    padding.top +
    ((100 - Math.max(0, Math.min(100, percentage))) / 100) * plotHeight;

  const polyline = points
    .map((point, index) => `${x(index)},${y(point.attendance_percentage)}`)
    .join(" ");

  const tickInterval = Math.max(1, Math.ceil(points.length / 6));

  const tickIndices = points
    .map((_, index) => index)
    .filter((index) => index % tickInterval === 0 || index === points.length - 1);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Daily attendance percentage trend"
        className="min-w-[520px] w-full"
      >
        {[0, 25, 50, 75, 100].map((percentage) => (
          <g key={percentage}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={y(percentage)}
              y2={y(percentage)}
              stroke="#e2e8f0"
              strokeDasharray={percentage === 0 ? undefined : "4 5"}
            />
            <text
              x={padding.left - 8}
              y={y(percentage) + 4}
              textAnchor="end"
              className="fill-slate-500"
              fontSize="10"
            >
              {percentage}%
            </text>
          </g>
        ))}

        {points.length > 1 && (
          <polyline
            points={polyline}
            fill="none"
            stroke="#173c69"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {points.map((point, index) => (
          <circle
            key={point.date}
            cx={x(index)}
            cy={y(point.attendance_percentage)}
            r="4"
            fill="#d6a52d"
            stroke="#fff"
            strokeWidth="2"
          >
            <title>
              {formatDate(point.date)}: {point.attendance_percentage.toFixed(1)}% ·{" "}
              {point.attendance_sessions} session(s) ·{" "}
              {point.present + point.absent + point.late + point.leave} marked entries
            </title>
          </circle>
        ))}

        {tickIndices.map((index) => (
          <text
            key={points[index].date}
            x={x(index)}
            y={height - 18}
            textAnchor="middle"
            className="fill-slate-500"
            fontSize="10"
          >
            {new Date(`${points[index].date}T00:00:00`).toLocaleDateString("en", {
              day: "numeric",
              month: "short",
            })}
          </text>
        ))}
      </svg>
    </div>
  );
}

function ReportActions({
  disabled,
  onPrint,
  onExport,
}: {
  disabled: boolean;
  onPrint: () => void;
  onExport: () => void;
}) {
  return (
    <div className="attendance-report-actions flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onPrint}
        disabled={disabled}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Printer size={15} /> Print report
      </button>

      <button
        type="button"
        onClick={onExport}
        disabled={disabled}
        className="inline-flex items-center gap-2 rounded-lg bg-[#061d42] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#123a6c] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Download size={15} /> Export CSV
      </button>
    </div>
  );
}

function ReportHeading({
  title,
  session,
  className,
  section,
  period,
}: {
  title: string;
  session: string;
  className: string;
  section: string;
  period: string;
}) {
  return (
    <header className="rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700">
            The Creative Schooling System
          </p>
          <h2 className="mt-1 text-xl font-extrabold text-[#061d42]">{title}</h2>
        </div>
        <p className="text-xs font-semibold text-slate-500">
          Generated {formatDate(localDateValue())}
        </p>
      </div>

      <div className="mt-4 grid gap-2 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <p>
          <span className="font-bold text-slate-500">Academic session:</span> {session}
        </p>
        <p>
          <span className="font-bold text-slate-500">Class:</span> {className}
        </p>
        <p>
          <span className="font-bold text-slate-500">Section:</span> {section}
        </p>
        <p>
          <span className="font-bold text-slate-500">Period:</span> {period}
        </p>
      </div>
    </header>
  );
}

function ReportTable({
  headers,
  emptyMessage,
  children,
}: {
  headers: string[];
  emptyMessage: string;
  children: React.ReactNode;
}) {
  const rows = Array.isArray(children) ? children : [children];

  return (
    <div className="report-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {rows.length === 0 ? (
        <EmptyState
          icon={<Users size={22} />}
          title="No student records"
          message={emptyMessage}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-[#edf2f8] text-[10px] uppercase tracking-wide text-[#173c69]">
              <tr>
                {headers.map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 font-bold"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {children}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function HistoryCount({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs lg:flex-col lg:items-start lg:bg-transparent lg:p-0">
      <span className="text-slate-500">{label}</span>
      <span className="font-bold text-slate-800">{value}</span>
    </span>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-sm text-slate-500">
      <LoaderCircle size={25} className="animate-spin text-amber-600" />
      {label}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  message,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 rounded-full bg-[#edf2f8] p-3 text-[#173c69]">
        {icon}
      </div>
      <h3 className="text-sm font-bold text-[#061d42]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{message}</p>
    </div>
  );
}
