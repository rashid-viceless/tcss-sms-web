"use client";

import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  BriefcaseBusiness,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Download,
  Eye,
  FilterX,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserRoundCheck,
  UserRoundX,
  Users,
  UserRound,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import TeachersRegistrationForm from "./TeachersRegistrationForm";
import TeacherPrintProfile from "./TeacherPrintProfile";
import TeacherSalaryHistory from "./TeacherSalaryHistory";
import {
  calculateAge,
  formatCnicInput,
  normalizePakistaniCnic,
  normalizePakistaniMobile,
} from "@/lib/teacher-details";

type Teacher = {
  id: string;
  user_id: string;
  employee_number: string;
  first_name: string;
  last_name: string | null;
  father_husband_name?: string | null;
  full_name: string;
  gender: string;
  date_of_birth?: string | null;
  phone: string;
  whatsapp_number?: string | null;
  cnic_number?: string | null;
  education?: string | null;
  email: string | null;
  address?: string | null;
  photo_url: string | null;
  department_name: string;
  designation_name: string;
  joining_date: string | null;
  employment_type: string;
  employment_status: string;
  base_salary?: number | string | null;
  account_is_active: boolean;
};

type Statistics = {
  total: number;
  active: number;
  inactive: number;
  permanent: number;
  contract: number;
  new: number;
};

type SortKey =
  | "full_name"
  | "employee_number"
  | "department_name"
  | "designation_name"
  | "joining_date"
  | "employment_type"
  | "employment_status";

const EMPTY_STATISTICS: Statistics = {
  total: 0,
  active: 0,
  inactive: 0,
  permanent: 0,
  contract: 0,
  new: 0,
};

const PAGE_SIZES = [10, 25, 50];
const EMPLOYMENT_TYPES = ["permanent", "contract", "part_time", "temporary"];

function SortButton({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  direction: "asc" | "desc";
  onSort: (key: SortKey) => void;
}) {
  const Icon =
    activeKey !== sortKey
      ? ArrowUpDown
      : direction === "asc"
        ? ArrowUp
        : ArrowDown;

  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className="inline-flex items-center gap-1.5 font-semibold hover:text-[#061D42]"
      aria-label={`Sort by ${label}`}
    >
      {label}
      <Icon size={13} />
    </button>
  );
}

function displayLabel(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date);
}

function toInputDate(value: string | null | undefined) {
  return value ? value.slice(0, 10) : "";
}

function StatusBadge({
  status,
  kind = "employment",
}: {
  status: string | boolean;
  kind?: "employment" | "account";
}) {
  const active =
    typeof status === "boolean"
      ? status
      : status.toLowerCase() === "active";

  const label =
    typeof status === "boolean"
      ? status
        ? "Active"
        : "Inactive"
      : displayLabel(status);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
        active
          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
          : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"
      }`}
      aria-label={`${kind} status: ${label}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {label}
    </span>
  );
}

function TeacherAvatar({
  teacher,
  size = "md",
}: {
  teacher: Teacher;
  size?: "sm" | "md" | "lg";
}) {
  const dimensions =
    size === "lg"
      ? "h-20 w-20 text-xl"
      : size === "sm"
        ? "h-9 w-9 text-xs"
        : "h-11 w-11 text-sm";

  const pixelSize = size === "lg" ? 80 : size === "sm" ? 36 : 44;

  return teacher.photo_url ? (
    <Image
      src={teacher.photo_url}
      alt={`${teacher.full_name} profile`}
      width={pixelSize}
      height={pixelSize}
      unoptimized
      className={`${dimensions} shrink-0 rounded-full object-cover ring-2 ring-white`}
    />
  ) : (
    <span
      aria-label={`${teacher.full_name} profile placeholder`}
      className={`${dimensions} flex shrink-0 items-center justify-center rounded-full bg-blue-50 font-bold text-[#17447A] ring-2 ring-white`}
    >
      {teacher.first_name?.charAt(0).toUpperCase()}
      {teacher.last_name?.charAt(0).toUpperCase()}
    </span>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  description,
}: {
  label: string;
  value: number;
  icon: typeof Users;
  tone: string;
  description: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_4px_18px_rgba(16,35,68,0.04)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#061D42] sm:text-[28px]">
            {value.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{description}</p>
        </div>
        <span className={`rounded-xl p-2.5 ${tone}`}>
          <Icon size={18} />
        </span>
      </div>
    </article>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#17447A] focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50";

export default function TeachersList() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [statistics, setStatistics] = useState(EMPTY_STATISTICS);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [accountStatus, setAccountStatus] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("full_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [showRegistration, setShowRegistration] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);

  const [pendingStatus, setPendingStatus] = useState<{
    teacher: Teacher;
    field: "employment_status" | "account_is_active";
    nextValue: string | boolean;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [editingDob, setEditingDob] = useState("");
  const [educationSelection, setEducationSelection] = useState("");
  const [educationCustom, setEducationCustom] = useState("");
  const [printDate, setPrintDate] = useState("");

  // Teacher photo states
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      300
    );

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!successNotice) return;

    const timer = window.setTimeout(() => setSuccessNotice(""), 5000);

    return () => window.clearTimeout(timer);
  }, [successNotice]);

  useEffect(() => {
    let cancelled = false;

    async function loadTeachers() {
      try {
        const response = await fetch(
          `/api/teachers/list?search=${encodeURIComponent(debouncedSearch)}`,
          { method: "GET", cache: "no-store" }
        );

        const result = (await response.json()) as {
          error?: string;
          teachers?: Teacher[];
          statistics?: Statistics;
        };

        if (!response.ok) {
          throw new Error(result.error || "Unable to load teacher records.");
        }

        if (!cancelled) {
          setTeachers(result.teachers || []);
          setStatistics(result.statistics || EMPTY_STATISTICS);
          setError("");
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load teacher records."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadTeachers();

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, refreshKey]);

  const departments = useMemo(
    () =>
      [...new Set(teachers.map((teacher) => teacher.department_name))]
        .filter((name) => name && name !== "Not Assigned")
        .sort((a, b) => a.localeCompare(b)),
    [teachers]
  );

  const designations = useMemo(
    () =>
      [...new Set(teachers.map((teacher) => teacher.designation_name))]
        .filter((name) => name && name !== "Not Assigned")
        .sort((a, b) => a.localeCompare(b)),
    [teachers]
  );

  const availableEmploymentStatuses = useMemo(
    () =>
      [...new Set(teachers.map((teacher) => teacher.employment_status))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [teachers]
  );

  const filteredTeachers = useMemo(() => {
    const filtered = teachers.filter((teacher) => {
      return (
        (!department || teacher.department_name === department) &&
        (!designation || teacher.designation_name === designation) &&
        (!employmentType || teacher.employment_type === employmentType) &&
        (!employmentStatus ||
          teacher.employment_status.toLowerCase() === employmentStatus) &&
        (!accountStatus ||
          String(teacher.account_is_active) === accountStatus)
      );
    });

    filtered.sort((left, right) => {
      const a = left[sortKey] || "";
      const b = right[sortKey] || "";

      const result = String(a).localeCompare(String(b), undefined, {
        numeric: true,
        sensitivity: "base",
      });

      return sortDirection === "asc" ? result : -result;
    });

    return filtered;
  }, [
    teachers,
    department,
    designation,
    employmentType,
    employmentStatus,
    accountStatus,
    sortKey,
    sortDirection,
  ]);

  const pageCount = Math.max(1, Math.ceil(filteredTeachers.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  const paginatedTeachers = filteredTeachers.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  function resetFilters() {
    setSearch("");
    setDepartment("");
    setDesignation("");
    setEmploymentType("");
    setEmploymentStatus("");
    setAccountStatus("");
    setPage(1);
  }

  function refreshTeachers() {
    setLoading(true);
    setError("");
    setRefreshKey((key) => key + 1);
  }

  async function fetchTeacherDetails(teacher: Teacher) {
    const response = await fetch(`/api/teachers/${teacher.id}`, {
      cache: "no-store",
    });

    const result = (await response.json()) as {
      error?: string;
      teacher?: Teacher;
    };

    if (!response.ok || !result.teacher) {
      throw new Error(result.error || "Unable to load teacher profile.");
    }

    return result.teacher;
  }

  async function openProfile(teacher: Teacher) {
    setSelectedTeacher(teacher);
    setProfileLoading(true);
    setProfileError("");

    try {
      setSelectedTeacher(await fetchTeacherDetails(teacher));
    } catch (loadError) {
      setProfileError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load teacher profile."
      );
    } finally {
      setProfileLoading(false);
    }
  }

  function startEditing(teacher: Teacher) {
    setEditingTeacher(teacher);
    setEditingDob(toInputDate(teacher.date_of_birth));

    setSelectedPhoto(null);
    setPhotoPreview(teacher.photo_url || "");

    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }

    const qualifications = [
      "Matric",
      "Intermediate",
      "Bachelor",
      "Master",
      "MPhil",
      "PhD",
    ];

    const savedEducation = teacher.education || "";

    setEducationSelection(
      qualifications.includes(savedEducation)
        ? savedEducation
        : savedEducation
          ? "Other"
          : ""
    );

    setEducationCustom(
      qualifications.includes(savedEducation) ? "" : savedEducation
    );
  }

  async function openEdit(teacher: Teacher) {
    setProfileLoading(true);
    setActionError("");

    try {
      startEditing(await fetchTeacherDetails(teacher));
    } catch (loadError) {
      setActionError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load teacher details."
      );
    } finally {
      setProfileLoading(false);
    }
  }

  // Select and preview teacher photo
  function handlePhotoSelect(file: File | undefined) {
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setActionError("Please select a JPG, PNG or WEBP image.");
      if (photoInputRef.current) photoInputRef.current.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setActionError("Photo size must not exceed 2 MB.");
      if (photoInputRef.current) photoInputRef.current.value = "";
      return;
    }

    setActionError("");
    setSelectedPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  // Upload or replace teacher photo
  async function uploadTeacherPhoto() {
    if (!editingTeacher || !selectedPhoto) return;

    setPhotoSaving(true);
    setActionError("");

    try {
      const body = new FormData();

      body.append("user_id", editingTeacher.user_id);
      body.append("photo", selectedPhoto);

      const response = await fetch("/api/teachers/photo", {
        method: "POST",
        body,
      });

      const result = (await response.json()) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Unable to upload teacher photo.");
      }

      // Fetch updated teacher details from the database
      const updatedTeacher = await fetchTeacherDetails(editingTeacher);

      setEditingTeacher(updatedTeacher);
      setSelectedPhoto(null);
      setPhotoPreview(updatedTeacher.photo_url || "");

      if (photoInputRef.current) {
        photoInputRef.current.value = "";
      }

      setSuccessNotice("Teacher photo uploaded successfully.");
      setRefreshKey((key) => key + 1);
    } catch (uploadError) {
      setActionError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload teacher photo."
      );
    } finally {
      setPhotoSaving(false);
    }
  }

  // Remove teacher photo
  async function removeTeacherPhoto() {
    if (!editingTeacher || !editingTeacher.photo_url) return;

    const confirmed = window.confirm(
      `Are you sure you want to remove the profile photo of ${editingTeacher.full_name}?`
    );

    if (!confirmed) return;

    setPhotoSaving(true);
    setActionError("");

    try {
      const response = await fetch("/api/teachers/photo", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          user_id: editingTeacher.user_id,
        }),
      });

      const result = (await response.json()) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Unable to remove teacher photo.");
      }

      const updatedTeacher = await fetchTeacherDetails(editingTeacher);

      setEditingTeacher(updatedTeacher);
      setSelectedPhoto(null);
      setPhotoPreview(updatedTeacher.photo_url || "");

      if (photoInputRef.current) {
        photoInputRef.current.value = "";
      }

      setSuccessNotice("Teacher photo removed successfully.");
      setRefreshKey((key) => key + 1);
    } catch (removeError) {
      setActionError(
        removeError instanceof Error
          ? removeError.message
          : "Unable to remove teacher photo."
      );
    } finally {
      setPhotoSaving(false);
    }
  }

  function printProfile() {
    setPrintDate(
      new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date())
    );

    document.body.classList.add("printing-teacher-profile");

    window.setTimeout(() => window.print(), 50);
  }

  useEffect(() => {
    function clearPrintMode() {
      document.body.classList.remove("printing-teacher-profile");
    }

    window.addEventListener("afterprint", clearPrintMode);

    return () => {
      window.removeEventListener("afterprint", clearPrintMode);
      clearPrintMode();
    };
  }, []);

  function changeSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((direction) =>
        direction === "asc" ? "desc" : "asc"
      );
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function exportCsv() {
    const columns: Array<[string, (teacher: Teacher) => string]> = [
      ["Employee Number", (teacher) => teacher.employee_number],
      ["Teacher Name", (teacher) => teacher.full_name],
      ["Profile Photo URL", (teacher) => teacher.photo_url || ""],
      ["Gender", (teacher) => teacher.gender],
      ["Department", (teacher) => teacher.department_name],
      ["Designation", (teacher) => teacher.designation_name],
      ["Phone", (teacher) => teacher.phone],
      ["Email", (teacher) => teacher.email || ""],
      ["Joining Date", (teacher) => teacher.joining_date || ""],
      ["Employment Type", (teacher) => teacher.employment_type],
      ["Employment Status", (teacher) => teacher.employment_status],
      [
        "Account Status",
        (teacher) => (teacher.account_is_active ? "Active" : "Inactive"),
      ],
    ];

    const escape = (value: string) =>
      `"${value.replaceAll('"', '""')}"`;

    const rows = [
      columns.map(([label]) => escape(label)).join(","),
      ...filteredTeachers.map((teacher) =>
        columns.map(([, value]) => escape(value(teacher))).join(",")
      ),
    ];

    const file = new Blob([`\uFEFF${rows.join("\r\n")}`], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = "tcss-teachers.csv";
    anchor.click();

    URL.revokeObjectURL(url);
  }

  async function updateTeacher(
    teacher: Teacher,
    values: Record<string, string | boolean | null>
  ) {
    setSaving(true);
    setActionError("");

    try {
      const response = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error || "Unable to update teacher.");
      }

      setEditingTeacher(null);
      setSelectedTeacher(null);
      setPendingStatus(null);
      setLoading(true);
      setSuccessNotice("Teacher details saved successfully.");
      setRefreshKey((key) => key + 1);
    } catch (updateError) {
      setActionError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update teacher."
      );
    } finally {
      setSaving(false);
    }
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingTeacher) return;

    const formData = new FormData(event.currentTarget);

    const getValue = (name: string) => {
      const value = formData.get(name);
      return typeof value === "string" ? value : "";
    };

    const whatsapp = getValue("whatsapp_number").trim();
    const cnic = getValue("cnic_number").trim();

    if (whatsapp && !normalizePakistaniMobile(whatsapp)) {
      setActionError("Enter a valid Pakistani WhatsApp mobile number.");
      return;
    }

    if (cnic && !normalizePakistaniCnic(cnic)) {
      setActionError("CNIC must be in 00000-0000000-0 format.");
      return;
    }

    if (educationSelection === "Other" && !educationCustom.trim()) {
      setActionError("Enter the custom education qualification.");
      return;
    }

    setActionError("");

    await updateTeacher(editingTeacher, {
      employee_number: getValue("employee_number"),
      first_name: getValue("first_name"),
      last_name: getValue("last_name"),
      father_husband_name: getValue("father_husband_name"),
      gender: getValue("gender"),
      date_of_birth: editingDob || null,
      phone: getValue("phone"),
      whatsapp_number: whatsapp || null,
      cnic_number: cnic ? normalizePakistaniCnic(cnic) : null,
      address: getValue("address"),
      joining_date: getValue("joining_date") || null,
      employment_type: getValue("employment_type"),
      education:
        educationSelection === "Other"
          ? educationCustom.trim()
          : educationSelection,
      base_salary: getValue("base_salary"),
    });
  }

  async function confirmStatusChange() {
    if (!pendingStatus) return;

    await updateTeacher(pendingStatus.teacher, {
      [pendingStatus.field]: pendingStatus.nextValue,
    });
  }

  return (
    <main className="min-h-full bg-[#F4F6FA] text-slate-800">
      {selectedTeacher &&
        !profileLoading &&
        !profileError &&
        selectedTeacher.cnic_number !== undefined && (
          <TeacherPrintProfile
            teacher={selectedTeacher}
            printDate={printDate}
          />
        )}

      <header className="border-b border-slate-200 bg-white px-5 py-5 pr-16 sm:px-8 sm:py-6 sm:pr-20">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
              <span>People</span>
              <span>/</span>
              <span className="text-[#17447A]">Teacher directory</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#061D42] sm:text-[30px]">
              Teacher Management
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Manage educator records, employment and account access.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <ArrowLeft size={16} />
              Dashboard
            </Link>

            <button
              type="button"
              onClick={() => {
                setActionError("");
                setShowRegistration(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#12366D] focus:outline-none focus:ring-4 focus:ring-blue-100"
            >
              <Plus size={17} />
              Add Teacher
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8">
        {successNotice && (
          <p
            role="status"
            className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            {successNotice}
          </p>
        )}

        <section
          aria-label="Teacher statistics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6"
        >
          <StatCard
            label="Total teachers"
            value={statistics.total}
            icon={Users}
            tone="bg-blue-50 text-blue-700"
            description="All registered educator records"
          />

          <StatCard
            label="Active"
            value={statistics.active}
            icon={UserRoundCheck}
            tone="bg-emerald-50 text-emerald-700"
            description="Currently employed"
          />

          <StatCard
            label="Inactive"
            value={statistics.inactive}
            icon={UserRoundX}
            tone="bg-slate-100 text-slate-600"
            description="Not currently employed"
          />

          <StatCard
            label="Permanent"
            value={statistics.permanent}
            icon={ShieldCheck}
            tone="bg-violet-50 text-violet-700"
            description="Permanent employment"
          />

          <StatCard
            label="Contract"
            value={statistics.contract}
            icon={BriefcaseBusiness}
            tone="bg-amber-50 text-amber-700"
            description="Contract employment"
          />

          <StatCard
            label="New teachers"
            value={statistics.new}
            icon={CalendarDays}
            tone="bg-cyan-50 text-cyan-700"
            description="Joined within the last 30 days"
          />
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_6px_24px_rgba(16,35,68,0.05)]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
            <div>
              <h2 className="text-base font-bold text-[#061D42]">
                Teacher directory
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Search, filter and review registered teachers.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportCsv}
                disabled={filteredTeachers.length === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download size={15} />
                Export CSV
              </button>

              <button
                type="button"
                onClick={refreshTeachers}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={loading ? "animate-spin" : ""}
                />
                Refresh
              </button>
            </div>
          </div>

          <div className="space-y-4 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
              <Search size={15} />
              <span>Search and filters</span>

              {(department ||
                designation ||
                employmentType ||
                employmentStatus ||
                accountStatus ||
                search) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#17447A] hover:bg-blue-50"
                >
                  <FilterX size={14} />
                  Reset filters
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-6">
              <label className="relative sm:col-span-2 xl:col-span-2">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                    setLoading(true);
                  }}
                  placeholder="Name, employee no., email or phone"
                  aria-label="Search teachers by name, employee number, email or phone"
                  className={`${inputClass} pl-9`}
                />
              </label>

              <select
                value={department}
                onChange={(event) => {
                  setDepartment(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by department"
                className={inputClass}
              >
                <option value="">All departments</option>
                {departments.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={designation}
                onChange={(event) => {
                  setDesignation(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by designation"
                className={inputClass}
              >
                <option value="">All designations</option>
                {designations.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={employmentType}
                onChange={(event) => {
                  setEmploymentType(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by employment type"
                className={inputClass}
              >
                <option value="">All employment types</option>
                {EMPLOYMENT_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {displayLabel(item)}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-6 xl:grid-cols-4">
                <select
                  value={employmentStatus}
                  onChange={(event) => {
                    setEmploymentStatus(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by employment status"
                  className={inputClass}
                >
                  <option value="">All employment statuses</option>
                  {availableEmploymentStatuses.map((item) => (
                    <option key={item} value={item}>
                      {displayLabel(item)}
                    </option>
                  ))}
                </select>

                <select
                  value={accountStatus}
                  onChange={(event) => {
                    setAccountStatus(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by account status"
                  className={inputClass}
                >
                  <option value="">All account statuses</option>
                  <option value="true">Active account</option>
                  <option value="false">Inactive account</option>
                </select>

                <div className="hidden xl:block xl:col-span-2" />
              </div>
            </div>
          </div>

          {error ? (
            <div className="m-5 rounded-xl border border-red-100 bg-red-50 p-5 sm:m-6">
              <p role="alert" className="text-sm font-semibold text-red-800">
                Could not load teachers
              </p>

              <p className="mt-1 text-sm text-red-700">{error}</p>

              <button
                type="button"
                onClick={refreshTeachers}
                className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
              >
                Try again
              </button>
            </div>
          ) : loading ? (
            <div
              className="space-y-3 p-5 sm:p-6"
              aria-label="Loading teachers"
            >
              {[0, 1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="h-[58px] animate-pulse rounded-xl bg-slate-100"
                />
              ))}
            </div>
          ) : filteredTeachers.length === 0 ? (
            <div className="px-5 py-16 text-center sm:px-8">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#17447A]">
                <CircleUserRound size={27} />
              </span>

              <h3 className="mt-4 text-base font-bold text-[#061D42]">
                {teachers.length === 0
                  ? "No teachers registered yet"
                  : "No matching teachers"}
              </h3>

              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                {teachers.length === 0
                  ? "Add a teacher to create your first directory record."
                  : "Try a different search or reset your filters to see more results."}
              </p>

              {teachers.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setShowRegistration(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#12366D]"
                >
                  <Plus size={16} />
                  Add Teacher
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FilterX size={16} />
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1150px] text-left text-sm">
                  <thead className="bg-white text-[11px] uppercase tracking-wide text-slate-400">
                    <tr className="border-b border-slate-100">
                      <th className="px-5 py-3.5 font-semibold sm:px-6">
                        <SortButton
                          label="Teacher"
                          sortKey="full_name"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Employee no."
                          sortKey="employee_number"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Department"
                          sortKey="department_name"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Designation"
                          sortKey="designation_name"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">Contact</th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Joining date"
                          sortKey="joining_date"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Type"
                          sortKey="employment_type"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">
                        <SortButton
                          label="Employment"
                          sortKey="employment_status"
                          activeKey={sortKey}
                          direction={sortDirection}
                          onSort={changeSort}
                        />
                      </th>

                      <th className="px-4 py-3.5">Account</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {paginatedTeachers.map((teacher) => (
                      <tr
                        key={teacher.id}
                        className="group transition hover:bg-slate-50/80"
                      >
                        <td className="px-5 py-3.5 sm:px-6">
                          <button
                            type="button"
                            onClick={() => void openProfile(teacher)}
                            className="flex items-center gap-3 text-left"
                          >
                            <TeacherAvatar teacher={teacher} />

                            <span>
                              <span className="block max-w-[190px] truncate font-semibold text-[#102B50] group-hover:text-[#17447A]">
                                {teacher.full_name}
                              </span>

                              <span className="mt-0.5 block text-xs capitalize text-slate-400">
                                {teacher.gender}
                              </span>
                            </span>
                          </button>
                        </td>

                        <td className="px-4 py-3.5 font-medium text-slate-600">
                          {teacher.employee_number}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {teacher.department_name}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {teacher.designation_name}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <Phone size={12} className="text-slate-400" />
                            {teacher.phone}
                          </div>

                          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                            <Mail size={12} />
                            <span className="max-w-[155px] truncate">
                              {teacher.email || "No email"}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {formatDate(teacher.joining_date)}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600">
                          {displayLabel(teacher.employment_type)}
                        </td>

                        <td className="px-4 py-3.5">
                          <StatusBadge status={teacher.employment_status} />
                        </td>

                        <td className="px-4 py-3.5">
                          <StatusBadge
                            status={teacher.account_is_active}
                            kind="account"
                          />
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              title="View profile"
                              aria-label={`View ${teacher.full_name} profile`}
                              onClick={() => void openProfile(teacher)}
                              className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-[#17447A]"
                            >
                              <Eye size={16} />
                            </button>

                            <button
                              type="button"
                              title="Edit teacher"
                              aria-label={`Edit ${teacher.full_name}`}
                              onClick={() => void openEdit(teacher)}
                              className="rounded-lg p-2 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              title={
                                teacher.employment_status.toLowerCase() ===
                                "active"
                                  ? "Deactivate employment"
                                  : "Activate employment"
                              }
                              aria-label={`${
                                teacher.employment_status.toLowerCase() ===
                                "active"
                                  ? "Deactivate"
                                  : "Activate"
                              } ${teacher.full_name}`}
                              onClick={() => {
                                setActionError("");

                                setPendingStatus({
                                  teacher,
                                  field: "employment_status",
                                  nextValue:
                                    teacher.employment_status.toLowerCase() ===
                                    "active"
                                      ? "inactive"
                                      : "active",
                                });
                              }}
                              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-[#061D42]"
                            >
                              <ShieldCheck size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 text-xs text-slate-500 sm:px-6">
                <p>
                  Showing{" "}
                  {filteredTeachers.length === 0
                    ? 0
                    : (currentPage - 1) * pageSize + 1}
                  –{Math.min(currentPage * pageSize, filteredTeachers.length)}{" "}
                  of {filteredTeachers.length} teachers
                </p>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2">
                    Rows

                    <select
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        setPage(1);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#17447A]"
                      aria-label="Rows per page"
                    >
                      {PAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPage((current) => Math.max(1, current - 1))
                      }
                      disabled={currentPage <= 1}
                      aria-label="Previous page"
                      className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={16} />
                    </button>

                    <span className="min-w-[66px] text-center font-medium text-slate-600">
                      Page {currentPage} of {pageCount}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setPage((current) => Math.min(pageCount, current + 1))
                      }
                      disabled={currentPage >= pageCount}
                      aria-label="Next page"
                      className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>

      {showRegistration && (
        <TeachersRegistrationForm
          onClose={() => setShowRegistration(false)}
          onRegistered={() => {
            setSuccessNotice(
              "Teacher record saved. The directory has been refreshed."
            );

            setLoading(true);
            setRefreshKey((key) => key + 1);
          }}
        />
      )}

      {selectedTeacher && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm sm:p-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="teacher-profile-title"
            className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl"
          >
            <div className="relative overflow-hidden bg-[#061D42] px-6 py-7 text-white sm:px-8">
              <div className="absolute right-4 top-4 flex gap-2">
                <button
                  type="button"
                  onClick={printProfile}
                  disabled={
                    profileLoading ||
                    Boolean(profileError) ||
                    selectedTeacher.cnic_number === undefined
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={15} />
                  Print Profile
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedTeacher(null);
                    setProfileError("");
                  }}
                  aria-label="Close teacher profile"
                  className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <TeacherAvatar teacher={selectedTeacher} size="lg" />

                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-200">
                    Employee profile
                  </p>

                  <h2
                    id="teacher-profile-title"
                    className="mt-1 text-2xl font-bold"
                  >
                    {selectedTeacher.full_name}
                  </h2>

                  <p className="mt-1 text-sm text-blue-100">
                    {selectedTeacher.designation_name} ·{" "}
                    {selectedTeacher.department_name}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <StatusBadge status={selectedTeacher.employment_status} />

                    <StatusBadge
                      status={selectedTeacher.account_is_active}
                      kind="account"
                    />

                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white">
                      {selectedTeacher.employee_number}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {profileLoading && (
              <p
                role="status"
                className="border-b border-slate-100 bg-blue-50 px-6 py-3 text-sm text-blue-800"
              >
                Loading protected teacher details…
              </p>
            )}

            {profileError && (
              <p
                role="alert"
                className="border-b border-red-100 bg-red-50 px-6 py-3 text-sm text-red-700"
              >
                {profileError}
              </p>
            )}

            <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-8">
              <section>
                <ProfileSectionHeading
                  icon={UserRound}
                  title="Personal information"
                />

                <dl className="space-y-3">
                  <ProfileField
                    label="Father / Husband Name"
                    value={selectedTeacher.father_husband_name || "—"}
                  />

                  <ProfileField
                    label="Gender"
                    value={displayLabel(selectedTeacher.gender)}
                  />

                  <ProfileField
                    label="Date of birth"
                    value={formatDate(selectedTeacher.date_of_birth)}
                  />

                  <ProfileField
                    label="Age"
                    value={
                      calculateAge(selectedTeacher.date_of_birth) === null
                        ? "—"
                        : `${calculateAge(selectedTeacher.date_of_birth)} years`
                    }
                  />

                  <ProfileField
                    label="CNIC Number"
                    value={
                      profileLoading
                        ? "Loading…"
                        : selectedTeacher.cnic_number || "—"
                    }
                  />

                  <ProfileField
                    label="Education"
                    value={selectedTeacher.education || "—"}
                  />

                  <ProfileField
                    label="Employee number"
                    value={selectedTeacher.employee_number}
                  />
                </dl>
              </section>

              <section>
                <ProfileSectionHeading
                  icon={MessageCircle}
                  title="Contact information"
                />

                <dl className="space-y-3">
                  <ProfileField
                    label="Phone Number"
                    value={selectedTeacher.phone}
                  />

                  <ProfileField
                    label="WhatsApp Number"
                    value={selectedTeacher.whatsapp_number || "—"}
                  />

                  <ProfileField
                    label="Email"
                    value={selectedTeacher.email || "—"}
                  />

                  <ProfileField
                    label="Address"
                    value={selectedTeacher.address || "—"}
                  />
                </dl>
              </section>

              <section className="sm:col-span-2">
                <ProfileSectionHeading
                  icon={Building2}
                  title="Employment information"
                />

                <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                  <ProfileField
                    label="Employee Number"
                    value={selectedTeacher.employee_number}
                  />

                  <ProfileField
                    label="Department"
                    value={selectedTeacher.department_name}
                  />

                  <ProfileField
                    label="Designation"
                    value={selectedTeacher.designation_name}
                  />

                  <ProfileField
                    label="Employment type"
                    value={displayLabel(selectedTeacher.employment_type)}
                  />

                  <ProfileField
                    label="Joining date"
                    value={formatDate(selectedTeacher.joining_date)}
                  />

                  <ProfileField
                    label="Employment status"
                    value={displayLabel(selectedTeacher.employment_status)}
                  />

                  {selectedTeacher.base_salary !== null &&
                    selectedTeacher.base_salary !== undefined && (
                      <ProfileField
                        label="Monthly salary"
                        value={`PKR ${Number(
                          selectedTeacher.base_salary
                        ).toLocaleString()}`}
                      />
                    )}
                </div>
              </section>
            </div>

            {selectedTeacher.cnic_number !== undefined && (
              <div className="px-6 pb-6 sm:px-8">
                <TeacherSalaryHistory
                  staffId={selectedTeacher.id}
                  employeeNumber={selectedTeacher.employee_number}
                  employeeName={selectedTeacher.full_name}
                  designation={selectedTeacher.designation_name}
                  photoUrl={selectedTeacher.photo_url}
                />
              </div>
            )}

            {actionError && (
              <p role="alert" className="px-6 pb-3 text-sm text-red-700">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 py-4 sm:px-8">
              <button
                type="button"
                onClick={() => {
                  startEditing(selectedTeacher);
                  setSelectedTeacher(null);
                  setActionError("");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#12366D]"
              >
                <Pencil size={15} />
                Edit details
              </button>

              <button
                type="button"
                onClick={() =>
                  setPendingStatus({
                    teacher: selectedTeacher,
                    field: "account_is_active",
                    nextValue: !selectedTeacher.account_is_active,
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {selectedTeacher.account_is_active
                  ? "Deactivate account"
                  : "Activate account"}
              </button>
            </div>
          </section>
        </div>
      )}

      {editingTeacher && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm sm:p-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-teacher-title"
            className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl"
          >
            <form onSubmit={submitEdit}>
              <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5 sm:px-8">
                <div>
                  <h2
                    id="edit-teacher-title"
                    className="text-xl font-bold text-[#061D42]"
                  >
                    Edit teacher
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Update employment and contact details for{" "}
                    {editingTeacher.full_name}.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingTeacher(null);
                    setSelectedPhoto(null);
                    setPhotoPreview("");
                    setActionError("");
                  }}
                  aria-label="Close edit form"
                  className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Teacher Photo Management */}
              <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-6 sm:px-8">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <div className="flex shrink-0 justify-center sm:justify-start">
                    {photoPreview ? (
                      <Image
                        src={photoPreview}
                        alt={`${editingTeacher.full_name} profile preview`}
                        width={112}
                        height={112}
                        unoptimized
                        className="h-28 w-28 rounded-full border-4 border-white object-cover shadow-md ring-1 ring-slate-200"
                      />
                    ) : (
                      <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-white bg-blue-100 text-3xl font-bold text-[#17447A] shadow-md ring-1 ring-slate-200">
                        {editingTeacher.first_name?.charAt(0).toUpperCase()}
                        {editingTeacher.last_name?.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <h3 className="text-sm font-bold text-[#061D42]">
                      Teacher Profile Photo
                    </h3>

                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Upload a clear photograph. Supported formats: JPG, PNG
                      and WEBP. Maximum file size: 2 MB.
                    </p>

                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(event) =>
                        handlePhotoSelect(event.target.files?.[0])
                      }
                    />

                    <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={photoSaving}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#12366D] disabled:opacity-50"
                      >
                        <Camera size={15} />
                        {photoPreview ? "Change Photo" : "Choose Photo"}
                      </button>

                      {selectedPhoto && (
                        <button
                          type="button"
                          onClick={() => void uploadTeacherPhoto()}
                          disabled={photoSaving}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {photoSaving ? (
                            <RefreshCw size={15} className="animate-spin" />
                          ) : (
                            <Upload size={15} />
                          )}
                          {photoSaving ? "Uploading..." : "Upload Photo"}
                        </button>
                      )}

                      {editingTeacher.photo_url && !selectedPhoto && (
                        <button
                          type="button"
                          onClick={() => void removeTeacherPhoto()}
                          disabled={photoSaving}
                          className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={15} />
                          Remove Photo
                        </button>
                      )}

                      {selectedPhoto && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPhoto(null);
                            setPhotoPreview(editingTeacher.photo_url || "");
                            if (photoInputRef.current) {
                              photoInputRef.current.value = "";
                            }
                            setActionError("");
                          }}
                          disabled={photoSaving}
                          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                        >
                          <X size={15} />
                          Cancel Selection
                        </button>
                      )}
                    </div>

                    {selectedPhoto && (
                      <p className="mt-2 text-xs font-medium text-emerald-700">
                        Selected: {selectedPhoto.name}
                      </p>
                    )}

                    {photoSaving && (
                      <p className="mt-2 text-xs text-blue-700">
                        Please wait. Updating teacher photo...
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 p-6 sm:grid-cols-2 sm:p-8">
                <Field label="Employee number *">
                  <input
                    name="employee_number"
                    required
                    maxLength={50}
                    defaultValue={editingTeacher.employee_number}
                    className={inputClass}
                  />
                </Field>

                <Field label="First name *">
                  <input
                    name="first_name"
                    required
                    maxLength={100}
                    defaultValue={editingTeacher.first_name}
                    className={inputClass}
                  />
                </Field>

                <Field label="Last name">
                  <input
                    name="last_name"
                    maxLength={100}
                    defaultValue={editingTeacher.last_name || ""}
                    className={inputClass}
                  />
                </Field>

                <Field label="Father / Husband Name *">
                  <input
                    name="father_husband_name"
                    required
                    maxLength={200}
                    defaultValue={editingTeacher.father_husband_name || ""}
                    className={inputClass}
                  />
                </Field>

                <Field label="Gender *">
                  <select
                    name="gender"
                    required
                    defaultValue={editingTeacher.gender}
                    className={inputClass}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </Field>

                <Field label="Date of birth">
                  <input
                    type="date"
                    value={editingDob}
                    onChange={(event) => setEditingDob(event.target.value)}
                    className={inputClass}
                  />
                </Field>

                <Field label="Age (automatic)">
                  <input
                    readOnly
                    value={
                      calculateAge(editingDob) === null
                        ? ""
                        : `${calculateAge(editingDob)} years`
                    }
                    placeholder="Calculated from date of birth"
                    className={`${inputClass} bg-slate-50 text-slate-500`}
                  />
                </Field>

                <Field label="CNIC Number">
                  <input
                    name="cnic_number"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={15}
                    defaultValue={editingTeacher.cnic_number || ""}
                    onChange={(event) => {
                      event.currentTarget.value = formatCnicInput(
                        event.currentTarget.value
                      );
                    }}
                    placeholder="00000-0000000-0"
                    className={inputClass}
                  />
                </Field>

                <Field label="Education">
                  <select
                    value={educationSelection}
                    onChange={(event) =>
                      setEducationSelection(event.target.value)
                    }
                    className={inputClass}
                  >
                    <option value="">Select qualification</option>
                    <option value="Matric">Matric</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Bachelor">Bachelor</option>
                    <option value="Master">Master</option>
                    <option value="MPhil">MPhil</option>
                    <option value="PhD">PhD</option>
                    <option value="Other">Other</option>
                  </select>
                </Field>

                {educationSelection === "Other" && (
                  <Field label="Other qualification">
                    <input
                      value={educationCustom}
                      onChange={(event) =>
                        setEducationCustom(event.target.value)
                      }
                      required
                      maxLength={100}
                      placeholder="Enter qualification"
                      className={inputClass}
                    />
                  </Field>
                )}

                <Field label="Phone *">
                  <input
                    name="phone"
                    required
                    type="tel"
                    maxLength={30}
                    defaultValue={editingTeacher.phone}
                    className={inputClass}
                  />
                </Field>

                <Field label="WhatsApp Number">
                  <input
                    name="whatsapp_number"
                    type="tel"
                    maxLength={30}
                    defaultValue={editingTeacher.whatsapp_number || ""}
                    placeholder="03XXXXXXXXX or +923XXXXXXXXX"
                    className={inputClass}
                  />
                </Field>

                <Field label="Email address (managed by the sign-in account)">
                  <input
                    value={editingTeacher.email || ""}
                    readOnly
                    className={inputClass}
                  />
                </Field>

                <Field label="Joining date">
                  <input
                    name="joining_date"
                    type="date"
                    defaultValue={toInputDate(editingTeacher.joining_date)}
                    className={inputClass}
                  />
                </Field>

                <Field label="Department">
                  <input
                    value={editingTeacher.department_name}
                    readOnly
                    className={inputClass}
                  />
                </Field>

                <Field label="Designation">
                  <input
                    value={editingTeacher.designation_name}
                    readOnly
                    className={inputClass}
                  />
                </Field>

                <Field label="Employment type *">
                  <select
                    name="employment_type"
                    required
                    defaultValue={editingTeacher.employment_type}
                    className={inputClass}
                  >
                    {EMPLOYMENT_TYPES.map((item) => (
                      <option key={item} value={item}>
                        {displayLabel(item)}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Employment status">
                  <input
                    readOnly
                    value={displayLabel(editingTeacher.employment_status)}
                    className={`${inputClass} bg-slate-50 text-slate-500`}
                  />
                </Field>

                <Field label="Monthly base salary (PKR) *">
                  <input
                    name="base_salary"
                    required
                    type="number"
                    min="0"
                    max="1000000000"
                    step="0.01"
                    defaultValue={editingTeacher.base_salary ?? 0}
                    className={inputClass}
                  />
                </Field>

                <Field label="Residential address">
                  <textarea
                    name="address"
                    rows={2}
                    maxLength={1000}
                    defaultValue={editingTeacher.address || ""}
                    className={`${inputClass} resize-y`}
                  />
                </Field>
              </div>

              {actionError && (
                <p
                  role="alert"
                  className="px-6 pb-2 text-sm text-red-700 sm:px-8"
                >
                  {actionError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4 sm:px-8">
                <button
                  type="button"
                  onClick={() => {
                    setEditingTeacher(null);
                    setSelectedPhoto(null);
                    setPhotoPreview("");
                    setActionError("");
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving || photoSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#12366D] disabled:opacity-50"
                >
                  {saving && (
                    <RefreshCw size={15} className="animate-spin" />
                  )}
                  Save changes
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {pendingStatus && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="teacher-status-title"
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <ShieldCheck size={22} />
            </span>

            <h2
              id="teacher-status-title"
              className="mt-4 text-lg font-bold text-[#061D42]"
            >
              Confirm status change
            </h2>

            <p className="mt-2 text-sm leading-6 text-slate-500">
              {pendingStatus.field === "account_is_active"
                ? `This will ${
                    pendingStatus.nextValue ? "restore" : "suspend"
                  } account access for ${pendingStatus.teacher.full_name}.`
                : `This will set ${pendingStatus.teacher.full_name}'s employment status to ${pendingStatus.nextValue}.`}
              {" "}
              Teacher records are retained and are never deleted.
            </p>

            {actionError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {actionError}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingStatus(null);
                  setActionError("");
                }}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void confirmStatusChange()}
                disabled={saving}
                className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#12366D] disabled:opacity-50"
              >
                {saving ? "Updating..." : "Confirm"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-slate-700">
        {value}
      </dd>
    </div>
  );
}

function ProfileSectionHeading({
  icon: Icon,
  title,
}: {
  icon: typeof UserRound;
  title: string;
}) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
      <Icon size={15} className="text-[#17447A]" />
      {title}
    </h3>
  );
}