"use client";

/* eslint-disable @next/next/no-img-element */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  Search,
  RefreshCw,
  Users,
  GraduationCap,
  UserCheck,
  UserRound,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Filter,
  CalendarDays,
  Heart,
  Phone,
  Mail,
  MapPin,
  BookOpen,
  AlertCircle,
  Plus,
  FileText,
  Trash2,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
} from "lucide-react";

import StudentsRegistrationForm from "./StudentsRegistrationForm";
import StudentsEditForm from "./StudentsEditForm";

type AcademicSession = {
  id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
};

type StudentClass = {
  id: string;
  class_name: string;
  class_order: number;
};

type StudentSection = {
  id: string;
  class_id: string;
  section_name: string;
  capacity: number | null;
};

type Family = {
  id: string;
  family_id: string;
  photo_url: string | null;
  admission_date: string | null;
  father_name: string | null;
  father_cnic: string | null;
  father_mobile: string | null;
  father_whatsapp: string | null;
  father_address: string | null;
  father_occupation: string | null;
  father_email: string | null;
  mother_name: string | null;
  mother_cnic: string | null;
  mother_mobile: string | null;
  mother_whatsapp: string | null;
  mother_address: string | null;
  mother_occupation: string | null;
  is_active: boolean;
};

type Student = {
  id: string;
  admission_number: string;
  first_name: string;
  last_name: string | null;
  full_name: string;
  gender: string;
  date_of_birth: string | null;
  blood_group: string | null;
  religion: string | null;
  admission_date: string;
  student_status: string;
  photo_url: string | null;
  address: string | null;
  family_id: string | null;
  created_at: string;
  updated_at: string;
  enrollment: {
    id: string;
    student_id: string;
    academic_session_id: string;
    class_id: string;
    section_id: string | null;
    roll_number: string | null;
    enrollment_date: string;
    enrollment_status: string;
  };
  academic_session: AcademicSession;
  class: StudentClass | null;
  section: StudentSection | null;
  family: Family | null;
  attendance_percentage?: number | null;
  fee_status?: "paid" | "pending" | "overdue" | null;
};

type Statistics = {
  total: number;
  active: number;
  inactive: number;
  male: number;
  female: number;
  new_admissions: number;
  graduated: number;
  withdrawn: number;
  fee_paid?: number | null;
  pending_dues?: number | null;
};

type DirectoryResponse = {
  success: boolean;
  error?: string;
  academic_session: AcademicSession;
  students: Student[];
  statistics: Statistics;
  pagination: {
    page: number;
    page_size: number;
    total_records: number;
    total_pages: number;
  };
  filters: {
    academic_sessions: AcademicSession[];
    classes: StudentClass[];
    sections: StudentSection[];
    genders: string[];
    religions: string[];
    statuses: string[];
  };
};

const PAGE_SIZE = 20;

function calculateAge(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null;

  const birthDate = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age--;
  }

  return age >= 0 ? age : null;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusStyle(status: string) {
  switch (status) {
    case "active":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "inactive":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "graduated":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "withdrawn":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function displayValue(value: string | null | undefined) {
  return value?.trim() || "Not provided";
}

function formatCurrency(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(value);
}

function studentInitials(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "—";
}

function feeStatusStyle(status: Student["fee_status"]) {
  switch (status) {
    case "paid":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "pending":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "overdue":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-50 text-slate-500";
  }
}

const directoryControlClass =
  "min-w-0 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition-colors focus:border-slate-400 focus:ring-2 focus:ring-slate-200";

export default function StudentsList() {
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [academicSessionId, setAcademicSessionId] = useState("");
  const [status, setStatus] = useState("");
  const [sortBy, setSortBy] = useState<
    | "admission_number"
    | "full_name"
    | "roll_number"
    | "class_name"
    | "family_id"
    | "student_status"
  >("full_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [newAdmissionsOnly, setNewAdmissionsOnly] = useState(false);

  const [page, setPage] = useState(1);

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  const [showRegistration, setShowRegistration] = useState(false);
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [printMode, setPrintMode] = useState<
    "directory" | "profile" | "admission" | "id-card" | null
  >(null);
  const [printStudents, setPrintStudents] = useState<Student[]>([]);
  const [printStudent, setPrintStudent] = useState<Student | null>(null);

  const currentDate = useMemo(
    () =>
      new Intl.DateTimeFormat("en", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    []
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const buildDirectoryParams = useCallback(
    (targetPage: number) => {
      const params = new URLSearchParams({
        page: String(targetPage),
        page_size: String(PAGE_SIZE),
        sort_by: sortBy,
        sort_direction: sortDirection,
      });

      if (academicSessionId) {
        params.set("academic_session_id", academicSessionId);
      }
      if (search) params.set("search", search);
      if (classId) params.set("class_id", classId);
      if (sectionId) params.set("section_id", sectionId);
      if (status) params.set("status", status);
      if (newAdmissionsOnly) params.set("new_admissions", "true");

      return params;
    },
    [
      academicSessionId,
      search,
      classId,
      sectionId,
      status,
      sortBy,
      sortDirection,
      newAdmissionsOnly,
    ]
  );

  const loadStudents = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError("");

      try {
        const params = buildDirectoryParams(targetPage);
        const response = await fetch(`/api/students/list?${params.toString()}`, {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load students.");
        }

        setData(result as DirectoryResponse);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "An unexpected error occurred."
        );
      } finally {
        setLoading(false);
      }
    },
    [buildDirectoryParams, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    const params = buildDirectoryParams(page);

    async function fetchStudents() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/students/list?${params.toString()}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load students.");
        }

        if (!controller.signal.aborted) {
          setData(result as DirectoryResponse);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : "An unexpected error occurred."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchStudents();

    return () => {
      controller.abort();
    };
  }, [buildDirectoryParams, page]);

  function startPrintSession() {
    document.body.classList.add("printing-students");

    const finishPrinting = () => {
      document.body.classList.remove("printing-students");
      setPrintMode(null);
    };

    window.addEventListener("afterprint", finishPrinting, { once: true });
    window.requestAnimationFrame(() => {
      window.print();
      window.setTimeout(finishPrinting, 1200);
    });
  }

  const filteredSections = useMemo(() => {
    if (!data) return [];
    if (!classId) return data.filters.sections;
    return data.filters.sections.filter((section) => section.class_id === classId);
  }, [data, classId]);

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setClassId("");
    setSectionId("");
    setStatus("");
    setNewAdmissionsOnly(false);
    setPage(1);
  }

  async function loadAllFilteredStudents(): Promise<Student[]> {
    const params = new URLSearchParams({
      page: "1",
      page_size: "50",
      sort_by: sortBy,
      sort_direction: sortDirection,
    });

    if (academicSessionId) params.set("academic_session_id", academicSessionId);
    if (search) params.set("search", search);
    if (classId) params.set("class_id", classId);
    if (sectionId) params.set("section_id", sectionId);
    if (status) params.set("status", status);
    if (newAdmissionsOnly) params.set("new_admissions", "true");

    const students: Student[] = [];
    let totalPages = 1;

    for (let targetPage = 1; targetPage <= totalPages; targetPage++) {
      params.set("page", String(targetPage));

      const response = await fetch(`/api/students/list?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });

      const result = (await response.json()) as DirectoryResponse;

      if (!response.ok) {
        throw new Error(
          result.error || `Unable to load student records. HTTP ${response.status}`
        );
      }

      students.push(...(result.students || []));
      totalPages = result.pagination.total_pages || 1;
    }

    return students;
  }

  function handleClassChange(value: string) {
    setClassId(value);
    setSectionId("");
    setPage(1);
  }

  function handleSessionChange(value: string) {
    setAcademicSessionId(value);
    setClassId("");
    setSectionId("");
    setPage(1);
  }

  async function exportCSV() {
    if (exporting) return;

    setExporting(true);
    setError("");

    try {
      const students = await loadAllFilteredStudents();

      if (students.length === 0) {
        setNotice("There are no matching student records to export.");
        return;
      }

      const headers = [
        "Student ID",
        "Roll Number",
        "Student Name",
        "Gender",
        "Date of Birth",
        "Age",
        "Religion",
        "Admission Date",
        "Status",
        "Academic Session",
        "Class",
        "Section",
        "Family ID",
        "Father Name",
        "Father Mobile",
        "Mother Name",
        "Mother Mobile",
      ];

      const rows = students.map((student) => [
        student.admission_number,
        student.enrollment.roll_number || "—",
        student.full_name,
        student.gender,
        student.date_of_birth || "",
        calculateAge(student.date_of_birth) ?? "",
        student.religion || "",
        student.admission_date,
        student.student_status,
        student.academic_session.session_name,
        student.class?.class_name || "",
        student.section?.section_name || "",
        student.family?.family_id || "",
        student.family?.father_name || "",
        student.family?.father_mobile || "",
        student.family?.mother_name || "",
        student.family?.mother_mobile || "",
      ]);

      const escapeCSV = (value: string | number) =>
        `"${String(value).replace(/"/g, '""')}"`;

      const csv = [
        headers.map(escapeCSV).join(","),
        ...rows.map((row) => row.map(escapeCSV).join(",")),
      ].join("\r\n");

      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `TCSS-Students-${new Date().toISOString().slice(0, 10)}.csv`;

      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`${students.length} student record(s) exported.`);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Unable to export student records."
      );
    } finally {
      setExporting(false);
    }
  }

  async function printDirectory() {
    setError("");
    try {
      const students = await loadAllFilteredStudents();
      if (students.length === 0) {
        setNotice("There are no matching student records to print.");
        return;
      }
      setPrintStudents(students);
      setPrintStudent(null);
      setPrintMode("directory");
      startPrintSession();
    } catch (printError) {
      setError(
        printError instanceof Error
          ? printError.message
          : "Unable to prepare the student directory for printing."
      );
    }
  }

  function handleRegistrationSuccess() {
    setShowRegistration(false);
    setPage(1);
    void loadStudents(1);
    setNotice("Student registered successfully.");
  }

  function handleEditSuccess() {
    setEditingStudent(null);
    setSelectedStudent(null);
    void loadStudents(page);
    setNotice("Student profile updated successfully.");
  }

  function printStudentRecord(
    student: Student,
    mode: "profile" | "admission" | "id-card"
  ) {
    setPrintStudent(student);
    setPrintStudents([]);
    setPrintMode(mode);
    startPrintSession();
  }

  function openRegistration() {
    setSelectedStudent(null);
    setShowRegistration(true);
  }

  function viewStudent(student: Student) {
    setSelectedStudent(student);
  }

  function editStudent(student: Student) {
    setSelectedStudent(null);
    setEditingStudent(student);
  }

  function openStatFilter(filter: "all" | "active" | "new" | "inactive") {
    resetFilters();
    if (filter === "active") setStatus("active");
    if (filter === "inactive") setStatus("inactive");
    if (filter === "new") setNewAdmissionsOnly(true);
    setShowRegistration(false);
    setSelectedStudent(null);
  }

  function toggleSort(
    field:
      | "admission_number"
      | "full_name"
      | "roll_number"
      | "class_name"
      | "family_id"
      | "student_status"
  ) {
    setSortDirection((current) =>
      sortBy === field ? (current === "asc" ? "desc" : "asc") : "asc"
    );
    setSortBy(field);
    setPage(1);
  }

  function sortHeading(
    label: string,
    field:
      | "admission_number"
      | "full_name"
      | "roll_number"
      | "class_name"
      | "family_id"
      | "student_status"
  ) {
    const active = sortBy === field;
    const Icon = active
      ? sortDirection === "asc"
        ? ArrowUp
        : ArrowDown
      : ArrowUpDown;

    return (
      <button
        type="button"
        onClick={() => toggleSort(field)}
        className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-slate-500 transition-colors hover:text-slate-900"
        aria-label={`Sort by ${label}`}
      >
        {label}
        <Icon size={13} aria-hidden="true" />
      </button>
    );
  }

  const stats = data?.statistics;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <div className="mb-2.5 inline-flex items-center gap-2 rounded-full bg-[#fbf6ea] px-3 py-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FFA928]" />
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8b6b2e]">
                  The Creative Schooling System
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#061D42] sm:text-[28px]">
                Students Management
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Manage student records, admissions, profiles, and printing smoothly.
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                {data?.academic_session ? (
                  <label className="inline-flex min-w-0 items-center gap-2 text-sm text-slate-600">
                    <CalendarDays size={16} className="shrink-0 text-[#b9852e]" />
                    <span className="shrink-0 text-xs font-semibold text-slate-500">
                      Current Academic Session
                    </span>
                    <select
                      aria-label="Select academic session"
                      value={academicSessionId || data.academic_session.id}
                      onChange={(event) => handleSessionChange(event.target.value)}
                      className="max-w-[210px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-[#061D42] outline-none transition-colors focus:border-[#c9a45c]"
                    >
                      {data.filters.academic_sessions.map((session) => (
                        <option key={session.id} value={session.id}>
                          {session.session_name}
                          {session.is_active ? " · Active" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <CalendarDays size={15} className="text-[#b9852e]" />
                    {loading
                      ? "Loading academic session..."
                      : "Academic session unavailable"}
                  </span>
                )}
                <span className="hidden text-xs text-slate-400 sm:inline">
                  {currentDate}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadStudents(page)}
                disabled={loading}
                aria-label="Refresh student data"
                title="Refresh"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#061D42] transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"
              >
                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              </button>

              <button
                type="button"
                onClick={() => void exportCSV()}
                disabled={exporting || !data || data.pagination.total_records === 0}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={15} />
                CSV
              </button>

              <button
                type="button"
                onClick={() => void printDirectory()}
                disabled={!data || data.pagination.total_records === 0}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer size={15} />
                Print
              </button>

              <button
                type="button"
                onClick={openRegistration}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#061D42] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#102d58]"
              >
                <Plus size={16} />
                Add New Student
              </button>
            </div>
          </div>
        </header>

        {error && !data && (
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <AlertCircle size={19} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">Unable to load student data</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void loadStudents(page)}
                className="mt-2 font-bold underline"
              >
                Try Again
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-xl border border-[#e5d6b5] bg-[#fbf8f0] px-4 py-3 text-sm text-[#765b25]"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-1 hover:bg-[#f3ead6]"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <section
          aria-label="Student statistics"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <StatCard
            label="Total Students"
            value={stats?.total ?? null}
            icon={<Users size={20} />}
            color="navy"
            loading={loading && !stats}
            onClick={() => openStatFilter("all")}
          />

          <StatCard
            label="Active Students"
            value={stats?.active ?? null}
            icon={<UserCheck size={20} />}
            color="green"
            loading={loading && !stats}
            onClick={() => openStatFilter("active")}
          />

          <StatCard
            label="Fee Paid"
            value={stats?.fee_paid ?? null}
            format="currency"
            icon={<BookOpen size={20} />}
            color="gold"
            loading={loading && !stats}
            interactive={false}
            onClick={() => undefined}
          />

          <StatCard
            label="Pending Dues"
            value={stats?.pending_dues ?? null}
            format="currency"
            icon={<AlertCircle size={20} />}
            color="slate"
            loading={loading && !stats}
            interactive={false}
            onClick={() => undefined}
          />
        </section>

        <section aria-label="Student directory" className="min-w-0">
            <div className="space-y-5 p-4 sm:p-6 lg:p-7">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#061D42]">
                  Student Directory
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Find and manage student records by session, class, or status.
                </p>
              </div>

              {/* Compact Filters */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Filter size={16} className="text-[#b08a43]" />
                    <h3 className="text-sm font-bold text-[#061D42]">
                      Search & filters
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={resetFilters}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-[#98742f] transition-colors hover:bg-[#fbf6ea] hover:text-[#061D42]"
                  >
                    Clear filters
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="relative min-w-0 lg:col-span-2">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(event) => setSearchInput(event.target.value)}
                      placeholder="Name, ID, roll no. or guardian"
                      aria-label="Search students by name, ID, roll number, or guardian"
                      className={`${directoryControlClass} pl-9 pr-3`}
                    />
                  </div>

                  <select
                    aria-label="Filter by class"
                    value={classId}
                    onChange={(event) => handleClassChange(event.target.value)}
                    className={directoryControlClass}
                  >
                    <option value="">All Classes</option>
                    {(data?.filters.classes || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.class_name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by section"
                    value={sectionId}
                    onChange={(event) => {
                      setSectionId(event.target.value);
                      setPage(1);
                    }}
                    className={directoryControlClass}
                  >
                    <option value="">All Sections</option>
                    {filteredSections.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.section_name}
                      </option>
                    ))}
                  </select>

                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {[
                    ["", "All students"],
                    ["active", "Active"],
                    ["inactive", "Inactive"],
                    ["graduated", "Graduated"],
                    ["withdrawn", "Withdrawn"],
                  ].map(([value, label]) => {
                    const selected = status === value;
                    return (
                      <button
                        key={value || "all"}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setStatus(value);
                          setNewAdmissionsOnly(false);
                          setPage(1);
                        }}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                  <AlertCircle size={19} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold">Unable to load Student Directory</p>
                    <p className="mt-1">{error}</p>
                    <button
                      type="button"
                      onClick={() => void loadStudents(page)}
                      className="mt-2 font-bold underline"
                    >
                      Try Again
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                  <div>
                    <h3 className="font-bold text-[#061D42]">Matching students</h3>
                    <p className="mt-0.5 text-xs text-slate-500" aria-live="polite">
                      {(data?.pagination.total_records ?? 0).toLocaleString()} records
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1050px] text-left">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-5 py-3">{sortHeading("Student", "full_name")}</th>
                        <th className="px-4 py-3">{sortHeading("Class & Section", "class_name")}</th>
                        <th className="px-4 py-3">{sortHeading("Guardian", "family_id")}</th>
                        <th className="px-4 py-3 text-right">Attendance</th>
                        <th className="px-4 py-3">Fee Status</th>
                        <th className="px-4 py-3">{sortHeading("Status", "student_status")}</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loading && (
                        <tr>
                          <td colSpan={7} className="px-5 py-12 text-center">
                            <RefreshCw
                              size={22}
                              className="mx-auto animate-spin text-[#b08a43]"
                            />
                            <p className="mt-2 text-sm text-slate-500">
                              Loading student records...
                            </p>
                          </td>
                        </tr>
                      )}
                      {!loading && !error && data?.students.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-5 py-12 text-center">
                            <p className="font-bold text-[#061D42]">
                              No students found
                            </p>
                            <p className="mt-1 text-sm text-slate-500">
                              Try changing your search or filters.
                            </p>
                          </td>
                        </tr>
                      )}
                      {!loading &&
                        data?.students.map((student) => (
                          <tr
                            key={student.id}
                            className="transition-colors hover:bg-slate-50"
                          >
                            <td className="px-5 py-3">
                              <div className="flex min-w-[210px] items-center gap-3">
                                {student.photo_url ? (
                                  <img
                                    src={student.photo_url}
                                    alt={student.full_name}
                                    className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 object-cover"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                                    {studentInitials(student.full_name)}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900">
                                    {student.full_name || "Unnamed student"}
                                  </p>
                                  <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-slate-500">
                                    {student.admission_number || "No ID"}
                                    {student.enrollment?.roll_number
                                      ? ` · Roll ${student.enrollment.roll_number}`
                                      : ""}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-sm font-medium text-slate-800">
                                {student.class?.class_name || "Unassigned"}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {student.section?.section_name || "No section"}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="max-w-[180px] truncate text-sm font-medium text-slate-800">
                                {student.family?.father_name ||
                                  student.family?.mother_name ||
                                  "Not provided"}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                                <Phone size={12} />
                                {student.family?.father_mobile ||
                                  student.family?.mother_mobile ||
                                  "No contact"}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-medium tabular-nums text-slate-700">
                              {typeof student.attendance_percentage === "number" &&
                              Number.isFinite(student.attendance_percentage)
                                ? `${student.attendance_percentage.toFixed(1)}%`
                                : "—"}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${feeStatusStyle(student.fee_status)}`}
                              >
                                {student.fee_status || "Unavailable"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${statusStyle(student.student_status || "")}`}
                              >
                                {student.student_status || "Unknown"}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => viewStudent(student)}
                                  aria-label={`View ${student.full_name || "student"}`}
                                  title="View"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100"
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => editStudent(student)}
                                  aria-label={`Edit ${student.full_name || "student"}`}
                                  title="Edit"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100"
                                >
                                  <FileText size={15} />
                                </button>
                                <button
                                  type="button"
                                  disabled
                                  aria-label="Delete is unavailable"
                                  title="Student deletion is not supported here"
                                  className="inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-300"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex flex-col justify-between gap-3 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center">
                  <p className="text-xs text-slate-500">
                    Showing{" "}
                    <span className="font-bold text-slate-700">
                      {data && data.pagination.total_records > 0
                        ? (page - 1) * PAGE_SIZE + 1
                        : 0}
                    </span>{" "}
                    to{" "}
                    <span className="font-bold text-slate-700">
                      {Math.min(page * PAGE_SIZE, data?.pagination.total_records ?? 0)}
                    </span>{" "}
                    of{" "}
                    <span className="font-bold text-slate-700">
                      {data?.pagination.total_records ?? 0}
                    </span>{" "}
                    students
                  </p>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                      className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={14} />
                      Previous
                    </button>

                    <span className="px-2 text-xs font-semibold text-slate-600">
                      {page} / {Math.max(data?.pagination.total_pages ?? 0, 1)}
                    </span>

                    <button
                      type="button"
                      disabled={loading || page >= (data?.pagination.total_pages ?? 0)}
                      onClick={() => setPage((current) => current + 1)}
                      className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
        </section>

        {showRegistration && (
          <StudentWorkspaceDialog
            title="Register a New Student"
            onClose={() => setShowRegistration(false)}
            wide
          >
            <div className="p-4 sm:p-6">
              <StudentsRegistrationForm
                onCancel={() => setShowRegistration(false)}
                onSuccess={handleRegistrationSuccess}
              />
            </div>
          </StudentWorkspaceDialog>
        )}

        {/* Student Profile Modal */}
        {selectedStudent && (
          <StudentProfileModal
            student={selectedStudent}
            onClose={() => setSelectedStudent(null)}
            onPrint={(mode) => printStudentRecord(selectedStudent, mode)}
            onEdit={() => {
              setEditingStudent(selectedStudent);
              setSelectedStudent(null);
            }}
          />
        )}

        {/* Student Edit Modal */}
        {editingStudent && (
          <StudentWorkspaceDialog
            title="Edit Student Profile"
            onClose={() => setEditingStudent(null)}
            wide
          >
            <div className="p-4 sm:p-6">
              <StudentsEditForm
                student={editingStudent}
                onCancel={() => setEditingStudent(null)}
                onSuccess={handleEditSuccess}
              />
            </div>
          </StudentWorkspaceDialog>
        )}

        {printMode && (
          <StudentPrintDocument
            mode={printMode}
            students={printStudents}
            student={printStudent}
            academicSession={data?.academic_session || null}
            printDate={currentDate}
            appliedFilters={{
              search,
              academicSessionName: data?.academic_session.session_name || "",
              className:
                data?.filters.classes.find((item) => item.id === classId)
                  ?.class_name || "",
              sectionName:
                data?.filters.sections.find((item) => item.id === sectionId)
                  ?.section_name || "",
              status,
              newAdmissionsOnly,
            }}
          />
        )}

        <p className="pb-2 text-center text-xs text-slate-400">
          The Creative Schooling System™ · Student Management
        </p>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  format = "number",
  icon,
  color,
  loading,
  interactive = true,
  onClick,
}: {
  label: string;
  value: number | null;
  format?: "number" | "currency";
  icon: React.ReactNode;
  color: "navy" | "green" | "slate" | "gold";
  loading: boolean;
  interactive?: boolean;
  onClick: () => void;
}) {
  const styles = {
    navy: "bg-[#edf1f7] text-[#243b5a]",
    green: "bg-emerald-50 text-emerald-700",
    slate: "bg-slate-100 text-slate-600",
    gold: "bg-[#fbf5e8] text-[#a17c35]",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive || loading || value === null}
      aria-label={`Open ${label.toLowerCase()} directory`}
      className="flex min-h-[106px] flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-colors hover:border-[#d8c49a] focus:outline-none focus:ring-2 focus:ring-[#c9a45c]/40 disabled:cursor-wait sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${styles[color]}`}
        >
          {icon}
        </div>
        <span className={`font-bold tabular-nums tracking-tight text-[#061D42] ${
          format === "currency"
            ? "text-lg sm:text-xl"
            : "text-2xl sm:text-[26px]"
        }`}>
          {loading || value === null
            ? "—"
            : format === "currency"
              ? formatCurrency(value)
              : value.toLocaleString()}
        </span>
      </div>

      <p className="mt-3 text-xs font-semibold text-slate-500">{label}</p>
    </button>
  );
}

function StudentWorkspaceDialog({
  title,
  onClose,
  children,
  wide = false,
  sidePanel = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  sidePanel?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [onClose]);

  return (
    <div
      data-prevent-parent-escape
      className={`student-workspace-dialog ${
        sidePanel ? "student-profile-drawer" : ""
      } fixed inset-0 z-[70] flex bg-slate-950/55 ${
        sidePanel
          ? "justify-end p-0"
          : "items-center justify-center p-0 sm:p-4"
      }`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`relative flex h-full w-full flex-col overflow-hidden bg-slate-50 shadow-xl ${
          sidePanel
            ? "max-w-2xl border-l border-slate-200"
            : `sm:rounded-2xl ${wide ? "max-w-[1500px]" : "max-w-4xl"}`
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100"
        >
          <X size={18} />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </section>
    </div>
  );
}

function StudentProfileModal({
  student,
  onClose,
  onPrint,
  onEdit,
}: {
  student: Student;
  onClose: () => void;
  onPrint: (mode: "profile" | "admission" | "id-card") => void;
  onEdit: () => void;
}) {
  const family = student.family;

  return (
    <StudentWorkspaceDialog
      title="Student Profile"
      onClose={onClose}
      sidePanel
    >
      <div className="min-h-full w-full overflow-hidden bg-white">
        <div className="bg-[#14243d] px-5 py-6 text-white sm:px-7">
          <div className="flex flex-col gap-4 pr-8 sm:flex-row sm:items-center">
            {student.photo_url ? (
              <img
                src={student.photo_url}
                alt={student.full_name}
                className="h-20 w-20 rounded-2xl border-2 border-[#d6bd83] object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-[#d6bd83] bg-white/10 text-[#e7cc8f]">
                <UserRound size={36} />
              </div>
            )}

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#e7cc8f]">
                Student Profile
              </p>
              <h2 className="mt-1 text-2xl font-extrabold">{student.full_name}</h2>
              <p className="mt-1 font-mono text-sm text-slate-300">
                Student ID: {student.admission_number}
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-[#f3d48f]">
                Roll Number: {student.enrollment.roll_number || "—"}
              </p>
              <p className="mt-1 text-sm text-slate-200">
                {student.class?.class_name || "Class not assigned"}
                {student.section ? ` · ${student.section.section_name}` : ""}
                {" · "}
                {student.academic_session.session_name}
              </p>
              <span
                className={`mt-3 inline-flex rounded-full border px-3 py-1 text-xs font-bold capitalize ${statusStyle(
                  student.student_status
                )}`}
              >
                {student.student_status}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-6 p-5 sm:p-7">
          <section>
            <SectionHeading icon={<UserRound size={18} />} title="Personal Information" />
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <InfoItem label="Student ID" value={student.admission_number} />
              <InfoItem label="Student Name" value={student.full_name} />
              <InfoItem label="Gender" value={student.gender} capitalize />
              <InfoItem label="Date of Birth" value={formatDate(student.date_of_birth)} />
              <InfoItem
                label="Age"
                value={
                  calculateAge(student.date_of_birth) !== null
                    ? `${calculateAge(student.date_of_birth)} years`
                    : "Not provided"
                }
              />
              <InfoItem label="Blood Group" value={student.blood_group} />
              <InfoItem label="Religion" value={student.religion} />
              <InfoItem label="Admission Date" value={formatDate(student.admission_date)} />
              <InfoItem label="Student Status" value={student.student_status} capitalize />
              <InfoItem label="Address" value={student.address} />
            </div>
          </section>

          <section className="border-t border-slate-100 pt-5">
            <SectionHeading icon={<GraduationCap size={18} />} title="Academic Information" />
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <InfoItem label="Roll Number" value={student.enrollment.roll_number} />
              <InfoItem
                label="Academic Session"
                value={student.academic_session.session_name}
              />
              <InfoItem label="Class" value={student.class?.class_name} />
              <InfoItem label="Section" value={student.section?.section_name} />
              <InfoItem
                label="Enrollment Status"
                value={student.enrollment.enrollment_status}
                capitalize
              />
              <InfoItem
                label="Enrollment Date"
                value={formatDate(student.enrollment.enrollment_date)}
              />
            </div>
          </section>

          <section className="border-t border-slate-100 pt-5">
            <SectionHeading
              icon={<BookOpen size={18} />}
              title="Attendance & Fee Snapshot"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InfoItem
                label="Attendance"
                value={
                  typeof student.attendance_percentage === "number" &&
                  Number.isFinite(student.attendance_percentage)
                    ? `${student.attendance_percentage.toFixed(1)}%`
                    : "Not available"
                }
              />
              <InfoItem
                label="Fee Status"
                value={student.fee_status || "Not available"}
                capitalize
              />
            </div>
            <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
              Fee ledger entries are not included in the current student profile
              response.
            </p>
          </section>

          <section className="border-t border-slate-100 pt-5">
            <SectionHeading icon={<Heart size={18} />} title="Linked Family Information" />
            {family ? (
              <div className="mt-4 space-y-4 rounded-2xl border border-[#e8ddc6] bg-[#fcfaf5] p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {family.photo_url ? (
                    <img
                      src={family.photo_url}
                      alt="Family"
                      className="h-16 w-16 rounded-xl border border-[#e5d6b5] object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-[#f1eadb] text-[#98742f]">
                      <Users size={26} />
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#98742f]">
                      Family ID
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-extrabold text-[#14243d]">
                      {family.family_id}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <FamilyParentCard
                    title="Father Information"
                    name={family.father_name}
                    cnic={family.father_cnic}
                    mobile={family.father_mobile}
                    whatsapp={family.father_whatsapp}
                    address={family.father_address}
                    occupation={family.father_occupation}
                    email={family.father_email}
                  />
                  <FamilyParentCard
                    title="Mother Information"
                    name={family.mother_name}
                    cnic={family.mother_cnic}
                    mobile={family.mother_mobile}
                    whatsapp={family.mother_whatsapp}
                    address={family.mother_address}
                    occupation={family.mother_occupation}
                    email={null}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Linked family information is unavailable.
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Edit Student
          </button>
          <button
            type="button"
            onClick={() => onPrint("profile")}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Print Profile
          </button>
          <button
            type="button"
            onClick={() => onPrint("admission")}
            className="rounded-xl border border-[#e5d6b5] bg-[#fbf8f0] px-4 py-2 text-sm font-bold text-[#98742f] transition-colors hover:bg-[#f3ead6]"
          >
            Print Admission Form
          </button>
          <button
            type="button"
            onClick={() => onPrint("id-card")}
            className="rounded-xl bg-[#14243d] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#203958]"
          >
            Print ID Card
          </button>
        </div>
      </div>
    </StudentWorkspaceDialog>
  );
}

function SectionHeading({
  icon,
  title,
}: {
  icon: React.ReactNode;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f7f0e1] text-[#98742f]">
        {icon}
      </span>
      <h3 className="font-bold text-[#14243d]">{title}</h3>
    </div>
  );
}

function InfoItem({
  label,
  value,
  capitalize = false,
}: {
  label: string;
  value: string | null | undefined;
  capitalize?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p
        className={`mt-1 break-words text-sm font-semibold text-slate-700 ${
          capitalize ? "capitalize" : ""
        }`}
      >
        {displayValue(value)}
      </p>
    </div>
  );
}

function FamilyParentCard({
  title,
  name,
  cnic,
  mobile,
  whatsapp,
  address,
  occupation,
  email,
}: {
  title: string;
  name: string | null;
  cnic: string | null;
  mobile: string | null;
  whatsapp: string | null;
  address: string | null;
  occupation: string | null;
  email: string | null;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h4 className="mb-3 border-b border-slate-100 pb-2 text-sm font-extrabold text-[#14243d]">
        {title}
      </h4>
      <div className="space-y-2.5">
        <FamilyDetail icon={<UserRound size={14} />} label="Name" value={name} />
        <FamilyDetail icon={<Users size={14} />} label="CNIC" value={cnic} />
        <FamilyDetail icon={<Phone size={14} />} label="Mobile" value={mobile} />
        <FamilyDetail icon={<Phone size={14} />} label="WhatsApp" value={whatsapp} />
        {email !== null && (
          <FamilyDetail icon={<Mail size={14} />} label="Email" value={email} />
        )}
        <FamilyDetail
          icon={<BookOpen size={14} />}
          label="Occupation"
          value={occupation}
        />
        <FamilyDetail icon={<MapPin size={14} />} label="Address" value={address} />
      </div>
    </div>
  );
}

function FamilyDetail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 text-[#b08a43]">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <p className="mt-0.5 break-words text-xs font-medium text-slate-700">
          {displayValue(value)}
        </p>
      </div>
    </div>
  );
}

function subscribeToDocument() {
  return () => {};
}

function getDocumentSnapshot() {
  return document.body;
}

function getServerDocumentSnapshot() {
  return null;
}

function PrintField({ label, value }: { label: string; value: string }) {
  return (
    <div className="student-print-field">
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function PrintSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="student-print-section">
      <h2>{title}</h2>
      <dl>{children}</dl>
    </section>
  );
}

function printableStudentFields(student: Student, printDate: string) {
  const family = student.family;

  return (
    <>
      <header className="student-print-header">
        <img src="/logo.png" alt="" className="student-print-logo" />
        <div>
          <p className="student-print-kicker">The Creative Schooling System™</p>
          <h1>Student Record</h1>
          <p>Official student management document</p>
        </div>
        <div className="student-print-date">
          <span>Print date</span>
          <strong>{printDate || "—"}</strong>
        </div>
      </header>
      <section className="student-print-intro">
        {student.photo_url ? (
          <img
            src={student.photo_url}
            alt={`${student.full_name} portrait`}
            className="student-print-photo"
          />
        ) : (
          <div className="student-print-photo student-print-initials">
            {student.full_name
              .split(/\s+/)
              .map((part) => part[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </div>
        )}
        <div>
          <h2>{student.full_name}</h2>
          <p>
            Student ID: <strong>{student.admission_number}</strong>
          </p>
          <p>
            Roll Number: <strong>{student.enrollment.roll_number || "—"}</strong>
          </p>
          <p>
            {student.class?.class_name || "Class not assigned"}
            {student.section ? ` · ${student.section.section_name}` : ""}
            {" · "}
            {student.academic_session.session_name}
          </p>
        </div>
        <span className="student-print-status">{student.student_status}</span>
      </section>
      <PrintSection title="Student Information">
        <PrintField label="Student ID" value={student.admission_number} />
        <PrintField label="First Name" value={student.first_name} />
        <PrintField label="Last Name" value={student.last_name || "—"} />
        <PrintField label="Gender" value={student.gender} />
        <PrintField label="Date of Birth" value={formatDate(student.date_of_birth)} />
        <PrintField
          label="Age"
          value={
            calculateAge(student.date_of_birth) === null
              ? "—"
              : `${calculateAge(student.date_of_birth)} years`
          }
        />
        <PrintField label="Blood Group" value={student.blood_group || "—"} />
        <PrintField label="Religion" value={student.religion || "—"} />
        <PrintField label="Admission Date" value={formatDate(student.admission_date)} />
        <PrintField label="Student Status" value={student.student_status} />
        <PrintField label="Address" value={student.address || "—"} />
      </PrintSection>
      <PrintSection title="Academic Information">
        <PrintField
          label="Roll Number"
          value={student.enrollment.roll_number || "—"}
        />
        <PrintField
          label="Academic Session"
          value={student.academic_session.session_name}
        />
        <PrintField label="Class" value={student.class?.class_name || "Not assigned"} />
        <PrintField
          label="Section"
          value={student.section?.section_name || "Not assigned"}
        />
        <PrintField
          label="Enrollment Status"
          value={student.enrollment.enrollment_status}
        />
        <PrintField
          label="Enrollment Date"
          value={formatDate(student.enrollment.enrollment_date)}
        />
      </PrintSection>
      <PrintSection title="Family Information">
        <PrintField label="Family ID" value={family?.family_id || "—"} />
        <PrintField label="Father Name" value={family?.father_name || "—"} />
        <PrintField label="Father CNIC" value={family?.father_cnic || "—"} />
        <PrintField label="Father Mobile" value={family?.father_mobile || "—"} />
        <PrintField label="Father WhatsApp" value={family?.father_whatsapp || "—"} />
        <PrintField label="Father Email" value={family?.father_email || "—"} />
        <PrintField label="Father Occupation" value={family?.father_occupation || "—"} />
        <PrintField label="Father Address" value={family?.father_address || "—"} />
        <PrintField label="Mother Name" value={family?.mother_name || "—"} />
        <PrintField label="Mother CNIC" value={family?.mother_cnic || "—"} />
        <PrintField label="Mother Mobile" value={family?.mother_mobile || "—"} />
        <PrintField label="Mother WhatsApp" value={family?.mother_whatsapp || "—"} />
        <PrintField label="Mother Occupation" value={family?.mother_occupation || "—"} />
        <PrintField label="Mother Address" value={family?.mother_address || "—"} />
      </PrintSection>
    </>
  );
}

function StudentPrintDocument({
  mode,
  students,
  student,
  academicSession,
  printDate,
  appliedFilters,
}: {
  mode: "directory" | "profile" | "admission" | "id-card";
  students: Student[];
  student: Student | null;
  academicSession: AcademicSession | null;
  printDate: string;
  appliedFilters: {
    search: string;
    academicSessionName: string;
    className: string;
    sectionName: string;
    status: string;
    newAdmissionsOnly: boolean;
  };
}) {
  const printTarget = useSyncExternalStore(
    subscribeToDocument,
    getDocumentSnapshot,
    getServerDocumentSnapshot
  );

  if (!printTarget) return null;

  const filterLabels = [
    appliedFilters.search && `Search: ${appliedFilters.search}`,
    appliedFilters.academicSessionName &&
      `Academic session: ${appliedFilters.academicSessionName}`,
    appliedFilters.className && `Class: ${appliedFilters.className}`,
    appliedFilters.sectionName && `Section: ${appliedFilters.sectionName}`,
    appliedFilters.status && `Status: ${appliedFilters.status}`,
    appliedFilters.newAdmissionsOnly && "New admissions",
  ].filter(Boolean);

  return createPortal(
    <article
      id="student-print-document"
      className={`student-print-document student-print-${mode}`}
      aria-hidden="true"
    >
      {mode === "directory" ? (
        <>
          <header className="student-print-header">
            <img src="/logo.png" alt="" className="student-print-logo" />
            <div>
              <p className="student-print-kicker">The Creative Schooling System™</p>
              <h1>Student Directory</h1>
              <p>Academic Session: {academicSession?.session_name || "—"}</p>
            </div>
            <div className="student-print-date">
              <span>Print date</span>
              <strong>{printDate || "—"}</strong>
            </div>
          </header>
          <p className="student-print-filters">
            Applied filters:{" "}
            {filterLabels.length ? filterLabels.join(" · ") : "None"}
          </p>
          <table className="student-print-table">
            <thead>
              <tr>
                <th>Student ID</th>
                <th>Roll Number</th>
                <th>Student Name</th>
                <th>Academic Session</th>
                <th>Admission Date</th>
                <th>Class</th>
                <th>Section</th>
                <th>Family ID</th>
                <th>Father / Mobile</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {students.map((record) => (
                <tr key={record.id}>
                  <td>{record.admission_number}</td>
                  <td>{record.enrollment.roll_number || "—"}</td>
                  <td>{record.full_name}</td>
                  <td>{record.academic_session.session_name}</td>
                  <td>{formatDate(record.admission_date)}</td>
                  <td>{record.class?.class_name || "—"}</td>
                  <td>{record.section?.section_name || "—"}</td>
                  <td>{record.family?.family_id || "—"}</td>
                  <td>
                    {record.family?.father_name || "—"}
                    {record.family?.father_mobile
                      ? ` · ${record.family.father_mobile}`
                      : ""}
                  </td>
                  <td>{record.student_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : mode === "id-card" && student ? (
        <section className="student-id-card">
          <header>
            <img src="/logo.png" alt="" />
            <div>
              <h1>The Creative Schooling System™</h1>
              <p>STUDENT IDENTIFICATION</p>
            </div>
          </header>
          <div className="student-id-card-body">
            {student.photo_url ? (
              <img src={student.photo_url} alt="" className="student-id-photo" />
            ) : (
              <div className="student-id-photo student-print-initials">
                {student.full_name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <h2>{student.full_name}</h2>
              <p>
                <strong>Student ID:</strong> {student.admission_number}
              </p>
              <p>
                <strong>Roll Number:</strong> {student.enrollment.roll_number || "—"}
              </p>
              <p>
                <strong>Class:</strong> {student.class?.class_name || "—"}
              </p>
              <p>
                <strong>Section:</strong> {student.section?.section_name || "—"}
              </p>
              <p>
                <strong>Session:</strong> {student.academic_session.session_name}
              </p>
            </div>
          </div>
          <footer>Official Student Identification Card</footer>
        </section>
      ) : student ? (
        <>
          {printableStudentFields(student, printDate)}
          {mode === "admission" && (
            <section className="student-print-signatures">
              <div>
                Parent / Guardian Signature <span />
              </div>
              <div>
                Admission Officer Signature <span />
              </div>
              <div>
                Principal Signature <span />
              </div>
              <div>
                Date <span />
              </div>
              <div className="student-print-stamp">Official School Stamp</div>
            </section>
          )}
          <footer className="student-print-footer">
            Confidential · For authorized school administration
          </footer>
        </>
      ) : null}
    </article>,
    printTarget
  );
}