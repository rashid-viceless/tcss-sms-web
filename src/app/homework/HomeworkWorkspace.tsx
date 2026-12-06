"use client";

import {
  Archive,
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileText,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type AcademicSession = {
  id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
};

type SchoolClass = {
  id: string;
  academic_session_id: string;
  class_name: string;
  class_order: number;
};

type Section = { id: string; class_id: string; section_name: string };
type Subject = { id: string; subject_name: string; subject_code: string | null };
type ClassSubject = {
  academic_session_id: string;
  class_id: string;
  subject_id: string;
};
type TeacherAllocation = {
  academic_session_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
};
type AssignmentStatus = "draft" | "published" | "archived";
type HomeworkAssignment = {
  id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  title: string;
  instructions: string;
  assigned_date: string;
  due_date: string;
  max_marks: number;
  status: AssignmentStatus;
  created_at?: string | null;
  updated_at?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  can_manage?: boolean;
  session?: AcademicSession | null;
  class?: SchoolClass | null;
  section?: Section | null;
  subject?: Subject | null;
};

type HomeworkResponse = {
  assignments?: HomeworkAssignment[];
  sessions?: AcademicSession[];
  classes?: SchoolClass[];
  sections?: Section[];
  subjects?: Subject[];
  class_subjects?: ClassSubject[];
  teacher_allocations?: TeacherAllocation[];
  can_manage?: boolean;
  actor_roles?: string[];
  message?: string;
  error?: string;
};

type HomeworkForm = {
  academic_session_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  title: string;
  instructions: string;
  assigned_date: string;
  due_date: string;
  max_marks: string;
  status: "draft" | "published";
};

type WorkspaceData = {
  assignments: HomeworkAssignment[];
  sessions: AcademicSession[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  teacherAllocations: TeacherAllocation[];
  canManage: boolean;
  actorRoles: string[];
};

type DialogState =
  | { kind: "form"; assignment: HomeworkAssignment | null }
  | { kind: "details"; assignment: HomeworkAssignment }
  | { kind: "archive"; assignment: HomeworkAssignment }
  | { kind: "delete"; assignment: HomeworkAssignment }
  | null;

const emptyData: WorkspaceData = {
  assignments: [],
  sessions: [],
  classes: [],
  sections: [],
  subjects: [],
  classSubjects: [],
  teacherAllocations: [],
  canManage: false,
  actorRoles: [],
};

const emptyForm: HomeworkForm = {
  academic_session_id: "",
  class_id: "",
  section_id: "",
  subject_id: "",
  title: "",
  instructions: "",
  assigned_date: "",
  due_date: "",
  max_marks: "",
  status: "draft",
};

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readResponse(response: Response): Promise<HomeworkResponse> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("The homework service returned an unreadable response.");
  }

  if (!isRecord(body)) {
    throw new Error("The homework service returned an invalid response.");
  }

  const payload = body as HomeworkResponse;
  if (!response.ok) {
    throw new Error(
      payload.error ||
        (response.status === 401
          ? "Your session has expired. Please sign in again."
          : response.status === 403
            ? "You do not have permission to perform this action."
            : "The homework request could not be completed.")
    );
  }

  return payload;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusLabel(status: AssignmentStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function StatusBadge({ status }: { status: AssignmentStatus }) {
  const styles: Record<AssignmentStatus, string> = {
    draft: "bg-slate-100 text-slate-600 ring-slate-200",
    published: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    archived: "bg-amber-50 text-amber-800 ring-amber-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${styles[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}

function DialogFrame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function trapFocus(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable?.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm sm:p-6"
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
        onKeyDown={trapFocus}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-7">
          <h2 className="pr-4 text-lg font-extrabold text-[#061D42] sm:text-xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#FFA928]"
            aria-label={`Close ${title}`}
          >
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </section>
    </div>
  );
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs font-bold text-slate-600">
      {label}
      {required ? <span className="ml-1 text-rose-600" aria-hidden="true">*</span> : null}
      {children}
    </label>
  );
}

export default function HomeworkWorkspace() {
  const router = useRouter();
  const [data, setData] = useState<WorkspaceData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [form, setForm] = useState<HomeworkForm>(emptyForm);
  const [formError, setFormError] = useState("");
  const [sessionFilter, setSessionFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const requestId = useRef(0);
  const canCreate =
    data.canManage || data.actorRoles.includes("TEACHER");

  const loadData = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");

    try {
      const payload = await readResponse(
        await fetch("/api/homework", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
      );
      if (currentRequest !== requestId.current) return;

      setData({
        assignments: Array.isArray(payload.assignments) ? payload.assignments : [],
        sessions: Array.isArray(payload.sessions) ? payload.sessions : [],
        classes: Array.isArray(payload.classes) ? payload.classes : [],
        sections: Array.isArray(payload.sections) ? payload.sections : [],
        subjects: Array.isArray(payload.subjects) ? payload.subjects : [],
        classSubjects: Array.isArray(payload.class_subjects)
          ? payload.class_subjects
          : [],
        teacherAllocations: Array.isArray(payload.teacher_allocations)
          ? payload.teacher_allocations
          : [],
        canManage: payload.can_manage === true,
        actorRoles: Array.isArray(payload.actor_roles) ? payload.actor_roles : [],
      });
      setLoaded(true);
    } catch (loadError) {
      if (currentRequest !== requestId.current) return;
      console.error("Homework load error:", loadError);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load homework assignments."
      );
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadData);
    return () => {
      requestId.current += 1;
    };
  }, [loadData]);

  const filterClasses = useMemo(
    () =>
      data.classes.filter(
        (item) =>
          !sessionFilter || item.academic_session_id === sessionFilter
      ),
    [data.classes, sessionFilter]
  );

  const filterSections = useMemo(
    () =>
      data.sections.filter(
        (item) => !classFilter || item.class_id === classFilter
      ),
    [classFilter, data.sections]
  );

  const filterSubjects = useMemo(() => {
    const matching = data.classSubjects.filter(
      (item) =>
        (!sessionFilter || item.academic_session_id === sessionFilter) &&
        (!classFilter || item.class_id === classFilter)
    );
    const subjectIds = new Set(matching.map((item) => item.subject_id));
    return data.subjects.filter((item) => subjectIds.has(item.id));
  }, [classFilter, data.classSubjects, data.subjects, sessionFilter]);

  const formSessions = useMemo(() => {
    if (data.canManage) return data.sessions;
    const allowedSessionIds = new Set(
      data.teacherAllocations.map((item) => item.academic_session_id)
    );
    return data.sessions.filter((item) => allowedSessionIds.has(item.id));
  }, [data.canManage, data.sessions, data.teacherAllocations]);

  const formClasses = useMemo(
    () => {
      const allowedClassIds = new Set(
        data.teacherAllocations
          .filter((item) => item.academic_session_id === form.academic_session_id)
          .map((item) => item.class_id)
      );
      return data.classes.filter(
        (item) =>
          item.academic_session_id === form.academic_session_id &&
          (data.canManage || allowedClassIds.has(item.id))
      );
    },
    [
      data.canManage,
      data.classes,
      data.teacherAllocations,
      form.academic_session_id,
    ]
  );

  const formSections = useMemo(
    () => {
      const allowedSectionIds = new Set(
        data.teacherAllocations
          .filter(
            (item) =>
              item.academic_session_id === form.academic_session_id &&
              item.class_id === form.class_id
          )
          .map((item) => item.section_id)
      );
      return data.sections.filter(
        (item) =>
          item.class_id === form.class_id &&
          (data.canManage || allowedSectionIds.has(item.id))
      );
    },
    [
      data.canManage,
      data.sections,
      data.teacherAllocations,
      form.academic_session_id,
      form.class_id,
    ]
  );

  const formSubjects = useMemo(() => {
    const validSubjectIds = new Set(
      data.classSubjects
        .filter(
          (item) =>
            item.academic_session_id === form.academic_session_id &&
            item.class_id === form.class_id
        )
        .map((item) => item.subject_id)
    );

    if (!data.canManage) {
      const allowedSubjectIds = new Set(
        data.teacherAllocations
          .filter(
            (item) =>
              item.academic_session_id === form.academic_session_id &&
              item.class_id === form.class_id &&
              (!form.section_id || item.section_id === form.section_id)
          )
          .map((item) => item.subject_id)
      );
      for (const id of validSubjectIds) {
        if (!allowedSubjectIds.has(id)) validSubjectIds.delete(id);
      }
    }

    const options = data.subjects.filter((item) => validSubjectIds.has(item.id));
    if (
      form.subject_id &&
      !options.some((item) => item.id === form.subject_id)
    ) {
      const current = data.subjects.find((item) => item.id === form.subject_id);
      if (current) options.push(current);
    }
    return options;
  }, [
    data.canManage,
    data.classSubjects,
    data.subjects,
    data.teacherAllocations,
    form.academic_session_id,
    form.class_id,
    form.section_id,
    form.subject_id,
  ]);

  const filteredAssignments = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return data.assignments.filter((item) => {
      if (sessionFilter && item.academic_session_id !== sessionFilter) return false;
      if (classFilter && item.class_id !== classFilter) return false;
      if (sectionFilter && item.section_id !== sectionFilter) return false;
      if (subjectFilter && item.subject_id !== subjectFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      return !term || item.title.toLocaleLowerCase().includes(term);
    });
  }, [
    classFilter,
    data.assignments,
    search,
    sectionFilter,
    sessionFilter,
    statusFilter,
    subjectFilter,
  ]);

  const statistics = useMemo(
    () => [
      {
        label: "Total assignments",
        value: data.assignments.length,
        icon: ClipboardList,
        iconClass: "bg-blue-50 text-[#061D42]",
      },
      {
        label: "Published",
        value: data.assignments.filter((item) => item.status === "published").length,
        icon: CheckCircle2,
        iconClass: "bg-emerald-50 text-emerald-700",
      },
      {
        label: "Drafts",
        value: data.assignments.filter((item) => item.status === "draft").length,
        icon: FileText,
        iconClass: "bg-slate-100 text-slate-600",
      },
      {
        label: "Archived",
        value: data.assignments.filter((item) => item.status === "archived").length,
        icon: Archive,
        iconClass: "bg-amber-50 text-amber-700",
      },
    ],
    [data.assignments]
  );

  const activeFilters = Boolean(
    sessionFilter || classFilter || sectionFilter || subjectFilter || statusFilter || search
  );

  function updateForm(field: keyof HomeworkForm, value: string) {
    setForm((current) => {
      if (field === "academic_session_id") {
        return {
          ...current,
          academic_session_id: value,
          class_id: "",
          section_id: "",
          subject_id: "",
        };
      }
      if (field === "class_id") {
        return { ...current, class_id: value, section_id: "", subject_id: "" };
      }
      if (field === "section_id") {
        return { ...current, section_id: value, subject_id: "" };
      }
      return { ...current, [field]: value };
    });
    setFormError("");
  }

  function openCreate() {
    const activeSession = data.sessions.find((item) => item.is_active);
    setForm({
      ...emptyForm,
      academic_session_id: activeSession?.id || "",
      status: "draft",
    });
    setFormError("");
    setDialog({ kind: "form", assignment: null });
  }

  function openEdit(assignment: HomeworkAssignment) {
    setForm({
      academic_session_id: assignment.academic_session_id,
      class_id: assignment.class_id,
      section_id: assignment.section_id || "",
      subject_id: assignment.subject_id,
      title: assignment.title,
      instructions: assignment.instructions,
      assigned_date: assignment.assigned_date.slice(0, 10),
      due_date: assignment.due_date.slice(0, 10),
      max_marks: String(assignment.max_marks),
      status: assignment.status === "published" ? "published" : "draft",
    });
    setFormError("");
    setDialog({ kind: "form", assignment });
  }

  function validateForm() {
    if (
      !form.academic_session_id ||
      !form.class_id ||
      !form.subject_id ||
      !form.title.trim() ||
      !form.instructions.trim() ||
      !form.assigned_date ||
      !form.due_date ||
      !form.max_marks
    ) {
      return "Complete all required fields before saving.";
    }
    if (form.title.trim().length > 200) {
      return "The homework title must be 200 characters or fewer.";
    }
    if (form.instructions.trim().length > 10000) {
      return "Instructions must be 10,000 characters or fewer.";
    }
    if (form.due_date < form.assigned_date) {
      return "The due date cannot be earlier than the assigned date.";
    }
    const marks = Number(form.max_marks);
    if (!Number.isFinite(marks) || marks <= 0 || marks > 100000) {
      return "Maximum marks must be greater than zero and no more than 100,000.";
    }
    if (form.section_id && !formSections.some((item) => item.id === form.section_id)) {
      return "Choose a section that belongs to the selected class.";
    }
    if (!formSubjects.some((item) => item.id === form.subject_id)) {
      return "Choose a subject assigned to the selected class and session.";
    }
    if (
      !data.canManage &&
      !data.teacherAllocations.some(
        (item) =>
          item.academic_session_id === form.academic_session_id &&
          item.class_id === form.class_id &&
          item.section_id === form.section_id &&
          item.subject_id === form.subject_id
      )
    ) {
      return "This class, section, and subject are not in your teacher allocations.";
    }
    return "";
  }

  async function saveAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || dialog?.kind !== "form") return;

    const validationMessage = validateForm();
    if (validationMessage) {
      setFormError(validationMessage);
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const assignment = dialog.assignment;
      const response = await fetch(
        assignment
          ? `/api/homework/${encodeURIComponent(assignment.id)}`
          : "/api/homework",
        {
          method: assignment ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            academic_session_id: form.academic_session_id,
            class_id: form.class_id,
            section_id: form.section_id || null,
            subject_id: form.subject_id,
            title: form.title.trim(),
            instructions: form.instructions.trim(),
            assigned_date: form.assigned_date,
            due_date: form.due_date,
            max_marks: Number(form.max_marks),
            status: form.status,
          }),
        }
      );
      const payload = await readResponse(response);
      setDialog(null);
      await loadData();
      setSuccess(payload.message || "Homework assignment saved successfully.");
    } catch (saveError) {
      console.error("Homework save error:", saveError);
      setFormError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the homework assignment."
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(assignment: HomeworkAssignment, status: "archived") {
    if (saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/homework/${encodeURIComponent(assignment.id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            academic_session_id: assignment.academic_session_id,
            class_id: assignment.class_id,
            section_id: assignment.section_id,
            subject_id: assignment.subject_id,
            title: assignment.title,
            instructions: assignment.instructions,
            assigned_date: assignment.assigned_date.slice(0, 10),
            due_date: assignment.due_date.slice(0, 10),
            max_marks: assignment.max_marks,
            status,
          }),
        }
      );
      const payload = await readResponse(response);
      setDialog(null);
      await loadData();
      setSuccess(payload.message || "Homework assignment archived.");
    } catch (actionError) {
      console.error("Homework archive error:", actionError);
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Unable to archive the homework assignment."
      );
      setDialog(null);
    } finally {
      setSaving(false);
    }
  }

  async function deleteAssignment(assignment: HomeworkAssignment) {
    if (saving || !data.canManage) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/homework/${encodeURIComponent(assignment.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        }
      );
      const payload = await readResponse(response);
      setDialog(null);
      await loadData();
      setSuccess(payload.message || "Homework assignment deleted.");
    } catch (deleteError) {
      console.error("Homework delete error:", deleteError);
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete the homework assignment."
      );
      setDialog(null);
    } finally {
      setSaving(false);
    }
  }

  function clearFilters() {
    setSessionFilter("");
    setClassFilter("");
    setSectionFilter("");
    setSubjectFilter("");
    setStatusFilter("");
    setSearch("");
  }

  function renderActions(assignment: HomeworkAssignment, compact = false) {
    const buttonClass =
      "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#061D42] focus:outline-none focus:ring-2 focus:ring-[#FFA928]";
    return (
      <div className={`flex items-center gap-1.5 ${compact ? "flex-wrap" : ""}`}>
        <button
          type="button"
          onClick={() => setDialog({ kind: "details", assignment })}
          className={buttonClass}
          aria-label={`View details for ${assignment.title}`}
          title="View details"
        >
          <Eye size={15} /> <span className={compact ? "" : "sr-only"}>View</span>
        </button>
        {assignment.can_manage ? (
          <>
            <button
              type="button"
              onClick={() => openEdit(assignment)}
              className={buttonClass}
              aria-label={`Edit ${assignment.title}`}
              title="Edit"
            >
              <Pencil size={15} /> <span className={compact ? "" : "sr-only"}>Edit</span>
            </button>
            {assignment.status !== "archived" ? (
              <button
                type="button"
                onClick={() => setDialog({ kind: "archive", assignment })}
                className={buttonClass}
                aria-label={`Archive ${assignment.title}`}
                title="Archive"
              >
                <Archive size={15} />{" "}
                <span className={compact ? "" : "sr-only"}>Archive</span>
              </button>
            ) : null}
          </>
        ) : null}
        {data.canManage ? (
          <button
            type="button"
            onClick={() => setDialog({ kind: "delete", assignment })}
            className={`${buttonClass} text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700`}
            aria-label={`Delete ${assignment.title}`}
            title="Delete"
          >
            <Trash2 size={15} /> <span className={compact ? "" : "sr-only"}>Delete</span>
          </button>
        ) : null}
      </div>
    );
  }

  const filterSelectClass =
    "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-[1500px]">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="mt-1 rounded-xl border border-slate-200 bg-white p-2.5 text-[#061D42] shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#FFA928]"
              aria-label="Back to dashboard"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#B7791F]">
                Academic Management
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#061D42] sm:text-3xl">
                Homework Management
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-500">
                Create, organize, and track classroom assignments across your academic sessions.
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#061D42] shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
            >
              {loading ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <RefreshCw size={16} />
              )}
              Refresh
            </button>
            {canCreate ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-[#FFA928] focus:ring-offset-2 sm:flex-none"
              >
                <Plus size={17} /> Create Homework
              </button>
            ) : null}
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">Homework request failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
            {!loaded ? (
              <button
                type="button"
                onClick={() => void loadData()}
                className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {success ? (
          <div
            role="status"
            className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
          >
            <CheckCircle2 size={17} />
            <span>{success}</span>
            <button
              type="button"
              onClick={() => setSuccess("")}
              className="ml-auto rounded p-1 hover:bg-emerald-100"
              aria-label="Dismiss success message"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}

        <section
          aria-label="Homework assignment statistics"
          className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
        >
          {!loaded && loading
            ? Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="h-[104px] animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  aria-hidden="true"
                >
                  <div className="h-3 w-24 rounded bg-slate-100" />
                  <div className="mt-4 h-7 w-12 rounded bg-slate-100" />
                </div>
              ))
            : loaded
              ? statistics.map(({ label, value, icon: Icon, iconClass }) => (
                <article
                  key={label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 sm:text-sm">
                        {label}
                      </p>
                      <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#061D42] sm:text-3xl">
                        {value.toLocaleString()}
                      </p>
                    </div>
                    <span className={`rounded-xl p-2.5 ${iconClass}`}>
                      <Icon size={19} />
                    </span>
                  </div>
                </article>
                ))
              : null}
        </section>

        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-[#B7791F]">
              <Search size={16} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-[#061D42]">Find assignments</h2>
              <p className="text-xs text-slate-500">Combine filters to narrow the directory.</p>
            </div>
            {activeFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#061D42] hover:bg-slate-100"
              >
                Clear filters
              </button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <label className="text-xs font-bold text-slate-600">
              Academic session
              <select
                className={filterSelectClass}
                value={sessionFilter}
                onChange={(event) => {
                  setSessionFilter(event.target.value);
                  setClassFilter("");
                  setSectionFilter("");
                  setSubjectFilter("");
                }}
              >
                <option value="">All sessions</option>
                {formSessions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.session_name}{item.is_active ? " (Active)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Class
              <select
                className={filterSelectClass}
                value={classFilter}
                onChange={(event) => {
                  setClassFilter(event.target.value);
                  setSectionFilter("");
                  setSubjectFilter("");
                }}
              >
                <option value="">All classes</option>
                {filterClasses.map((item) => (
                  <option key={item.id} value={item.id}>{item.class_name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Section
              <select
                className={filterSelectClass}
                value={sectionFilter}
                disabled={!classFilter}
                onChange={(event) => setSectionFilter(event.target.value)}
              >
                <option value="">All sections</option>
                {filterSections.map((item) => (
                  <option key={item.id} value={item.id}>{item.section_name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Subject
              <select
                className={filterSelectClass}
                value={subjectFilter}
                onChange={(event) => setSubjectFilter(event.target.value)}
              >
                <option value="">All subjects</option>
                {filterSubjects.map((item) => (
                  <option key={item.id} value={item.id}>{item.subject_name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Assignment status
              <select
                className={filterSelectClass}
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Homework title
              <span className="relative mt-1.5 block">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search title"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm font-normal text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20"
                />
              </span>
            </label>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-base font-extrabold text-[#061D42]">Homework directory</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {loading && !loaded
                  ? "Loading assignments…"
                  : `${filteredAssignments.length} ${filteredAssignments.length === 1 ? "assignment" : "assignments"} found`}
              </p>
            </div>
            {loading && loaded ? (
              <LoaderCircle size={18} className="animate-spin text-slate-400" aria-label="Refreshing" />
            ) : null}
          </div>

          {loading && !loaded ? (
            <div className="space-y-3 p-4 sm:p-5" aria-label="Loading assignments">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : !loaded && error ? (
            <div className="px-5 py-14 text-center">
              <AlertCircle size={28} className="mx-auto text-rose-400" />
              <p className="mt-3 font-bold text-[#061D42]">Assignments could not be loaded</p>
              <p className="mt-1 text-sm text-slate-500">Use Retry above to try again.</p>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <BookOpen size={25} />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#061D42]">
                {data.assignments.length
                  ? "No assignments match these filters"
                  : "No homework assignments yet"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                {data.assignments.length
                  ? "Try changing the filters or clear them to see all assignments."
                  : "Homework assignments created for your permitted classes will appear here."}
              </p>
              {data.assignments.length && activeFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 rounded-lg bg-[#061D42] px-4 py-2 text-sm font-bold text-white hover:bg-blue-900"
                >
                  Clear filters
                </button>
              ) : canCreate && !data.assignments.length ? (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2 text-sm font-bold text-white hover:bg-blue-900"
                >
                  <Plus size={16} /> Create Homework
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[1120px] text-left">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Assignment title</th>
                      <th className="px-4 py-3.5">Subject</th>
                      <th className="px-4 py-3.5">Class / section</th>
                      <th className="px-4 py-3.5">Academic session</th>
                      <th className="px-4 py-3.5">Assigned date</th>
                      <th className="px-4 py-3.5">Due date</th>
                      <th className="px-4 py-3.5 text-right">Marks</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssignments.map((assignment) => (
                      <tr key={assignment.id} className="transition hover:bg-slate-50/70">
                        <td className="max-w-[250px] px-5 py-4">
                          <p className="truncate text-sm font-bold text-[#061D42]">{assignment.title}</p>
                          <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                            {assignment.instructions}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-600">
                          {assignment.subject?.subject_name || "Unavailable"}
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-600">
                          <span className="font-semibold text-slate-700">
                            {assignment.class?.class_name || "Unavailable"}
                          </span>
                          <span className="block text-xs text-slate-400">
                            {assignment.section?.section_name || "All sections"}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-600">
                          {assignment.session?.session_name || "Unavailable"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">
                          {formatDate(assignment.assigned_date)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">
                          {formatDate(assignment.due_date)}
                        </td>
                        <td className="px-4 py-4 text-right text-sm font-bold text-[#061D42]">
                          {assignment.max_marks}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={assignment.status} />
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end">
                            {renderActions(assignment)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-slate-100 lg:hidden">
                {filteredAssignments.map((assignment) => (
                  <article key={assignment.id} className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-extrabold text-[#061D42]">
                          {assignment.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {assignment.subject?.subject_name || "Unavailable subject"} ·{" "}
                          {assignment.class?.class_name || "Unavailable class"}
                          {assignment.section?.section_name
                            ? ` · ${assignment.section.section_name}`
                            : ""}
                        </p>
                      </div>
                      <StatusBadge status={assignment.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      <p className="text-slate-500">
                        Session{" "}
                        <span className="font-semibold text-slate-700">
                          {assignment.session?.session_name || "Unavailable"}
                        </span>
                      </p>
                      <p className="text-slate-500">
                        Marks{" "}
                        <span className="font-semibold text-slate-700">{assignment.max_marks}</span>
                      </p>
                      <p className="text-slate-500">
                        Assigned{" "}
                        <span className="font-semibold text-slate-700">
                          {formatDate(assignment.assigned_date)}
                        </span>
                      </p>
                      <p className="text-slate-500">
                        Due{" "}
                        <span className="font-semibold text-slate-700">
                          {formatDate(assignment.due_date)}
                        </span>
                      </p>
                    </div>
                    <div className="mt-3">{renderActions(assignment, true)}</div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
        <p className="mt-5 text-center text-[11px] text-slate-400">
          The Creative Schooling System™ · A Project of RHB Group
        </p>
      </div>

      {dialog?.kind === "form" ? (
        <DialogFrame
          title={dialog.assignment ? "Edit Homework" : "Create Homework"}
          onClose={() => {
            if (!saving) setDialog(null);
          }}
        >
          <form onSubmit={saveAssignment} className="space-y-5 px-5 py-5 sm:px-7">
            <p className="text-sm text-slate-500">
              Fields marked with <span className="font-bold text-rose-600">*</span> are required.
            </p>
            {formError ? (
              <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                <AlertCircle size={17} className="mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            ) : null}
            {!data.canManage && data.teacherAllocations.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                No teacher-subject allocations are available for your account. Contact an administrator to review your allocations.
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Academic session" required>
                <select
                  required
                  className={inputClass}
                  value={form.academic_session_id}
                  onChange={(event) => updateForm("academic_session_id", event.target.value)}
                >
                  <option value="">Select academic session</option>
                  {data.sessions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.session_name}{item.is_active ? " (Active)" : ""}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Class" required>
                <select
                  required
                  className={inputClass}
                  value={form.class_id}
                  disabled={!form.academic_session_id}
                  onChange={(event) => updateForm("class_id", event.target.value)}
                >
                  <option value="">Select class</option>
                  {formClasses.map((item) => (
                    <option key={item.id} value={item.id}>{item.class_name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Section" required={!data.canManage}>
                <select
                  required={!data.canManage}
                  className={inputClass}
                  value={form.section_id}
                  disabled={!form.class_id}
                  onChange={(event) => updateForm("section_id", event.target.value)}
                >
                  <option value="">
                    {data.canManage ? "All sections (optional)" : "Select section"}
                  </option>
                  {formSections.map((item) => (
                    <option key={item.id} value={item.id}>{item.section_name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Subject" required>
                <select
                  required
                  className={inputClass}
                  value={form.subject_id}
                  disabled={!form.class_id}
                  onChange={(event) => updateForm("subject_id", event.target.value)}
                >
                  <option value="">Select subject</option>
                  {formSubjects.map((item) => (
                    <option key={item.id} value={item.id}>{item.subject_name}</option>
                  ))}
                </select>
              </FormField>
            </div>
            <FormField label="Homework title" required>
              <input
                required
                maxLength={200}
                className={inputClass}
                value={form.title}
                onChange={(event) => updateForm("title", event.target.value)}
                placeholder="e.g. Fractions practice"
              />
            </FormField>
            <FormField label="Instructions / description" required>
              <textarea
                required
                maxLength={10000}
                rows={4}
                className={`${inputClass} resize-y`}
                value={form.instructions}
                onChange={(event) => updateForm("instructions", event.target.value)}
                placeholder="Describe the work students should complete."
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Assigned date" required>
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={form.assigned_date}
                  onChange={(event) => updateForm("assigned_date", event.target.value)}
                />
              </FormField>
              <FormField label="Due date" required>
                <input
                  type="date"
                  required
                  min={form.assigned_date || undefined}
                  className={inputClass}
                  value={form.due_date}
                  onChange={(event) => updateForm("due_date", event.target.value)}
                />
              </FormField>
              <FormField label="Maximum marks" required>
                <input
                  type="number"
                  required
                  min="0.01"
                  max="100000"
                  step="any"
                  className={inputClass}
                  value={form.max_marks}
                  onChange={(event) => updateForm("max_marks", event.target.value)}
                  placeholder="e.g. 20"
                />
              </FormField>
            </div>
            <FormField label="Assignment status" required>
              <select
                required
                className={inputClass}
                value={form.status}
                onChange={(event) =>
                  updateForm("status", event.target.value as HomeworkForm["status"])
                }
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </FormField>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDialog(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {saving ? "Saving…" : dialog.assignment ? "Save changes" : "Create assignment"}
              </button>
            </div>
          </form>
        </DialogFrame>
      ) : null}

      {dialog?.kind === "details" ? (
        <DialogFrame
          title="Homework details"
          onClose={() => setDialog(null)}
        >
          <article id="homework-print-card" className="space-y-6 p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#B7791F]">
                  The Creative Schooling System™
                </p>
                <h3 className="mt-2 text-2xl font-extrabold text-[#061D42]">
                  {dialog.assignment.title}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {dialog.assignment.subject?.subject_name || "Unavailable subject"}
                </p>
              </div>
              <StatusBadge status={dialog.assignment.status} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["Academic session", dialog.assignment.session?.session_name || "Unavailable"],
                [
                  "Class and section",
                  `${dialog.assignment.class?.class_name || "Unavailable"} · ${dialog.assignment.section?.section_name || "All sections"}`,
                ],
                ["Assigned date", formatDate(dialog.assignment.assigned_date)],
                ["Due date", formatDate(dialog.assignment.due_date)],
                ["Maximum marks", String(dialog.assignment.max_marks)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
                  <p className="mt-1 text-sm font-semibold text-[#061D42]">{value}</p>
                </div>
              ))}
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Instructions</h4>
              <p className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-100 bg-white p-4 text-sm leading-6 text-slate-700">
                {dialog.assignment.instructions}
              </p>
            </div>
            <div className="grid gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500 sm:grid-cols-2">
              <p>Created: {formatDateTime(dialog.assignment.created_at)}</p>
              <p>Last updated: {formatDateTime(dialog.assignment.updated_at)}</p>
            </div>
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-[#061D42] hover:bg-slate-50"
              >
                <FileText size={16} /> Print details
              </button>
            </div>
          </article>
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #homework-print-card, #homework-print-card * { visibility: visible !important; }
              #homework-print-card {
                position: absolute !important; inset: 0 !important; width: 100% !important;
                padding: 20px !important; background: white !important;
              }
              #homework-print-card .no-print { display: none !important; }
            }
          `}</style>
        </DialogFrame>
      ) : null}

      {dialog?.kind === "archive" ? (
        <DialogFrame title="Archive homework" onClose={() => !saving && setDialog(null)}>
          <div className="p-5 sm:p-7">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <Archive size={22} />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-[#061D42]">Archive this assignment?</h3>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              <span className="font-bold text-slate-700">{dialog.assignment.title}</span> will be marked archived. This keeps the record and does not delete student work.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void changeStatus(dialog.assignment, "archived")}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Archive size={16} />}
                Archive assignment
              </button>
            </div>
          </div>
        </DialogFrame>
      ) : null}

      {dialog?.kind === "delete" ? (
        <DialogFrame title="Delete homework" onClose={() => !saving && setDialog(null)}>
          <div className="p-5 sm:p-7">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
              <Trash2 size={22} />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-[#061D42]">Delete this assignment?</h3>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              <span className="font-bold text-slate-700">{dialog.assignment.title}</span> will be permanently removed if the backend permits it. Assignments with student submissions must be archived instead.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void deleteAssignment(dialog.assignment)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
                Delete assignment
              </button>
            </div>
          </div>
        </DialogFrame>
      ) : null}

      <span className="sr-only" aria-live="polite">
        {loading ? "Loading homework assignments" : `${filteredAssignments.length} assignments displayed`}
      </span>
    </main>
  );
}
