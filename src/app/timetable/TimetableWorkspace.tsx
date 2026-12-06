"use client";

import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Check,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
type Period = {
  id: string;
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  is_break: boolean;
};
type Weekday = { id: string; day_name: string; day_order: number; is_school_day: boolean };
type Subject = { id: string; subject_name: string; subject_code: string | null };
type Teacher = {
  id: string;
  employee_number: string | null;
  full_name: string;
  department_name: string | null;
  designation_name: string | null;
};
type Room = {
  id: string;
  room_name: string;
  room_type: string;
  capacity: number | null;
  is_active: boolean;
};
type TeacherAllocation = {
  id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  staff_id: string;
  subject_id: string;
};
type TimetableEntry = {
  id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  weekday_id: string;
  period_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  room_id: string | null;
  created_at: string;
  class_name: string | null;
  section_name: string | null;
  period: Period | null;
  weekday: Weekday | null;
  subject: Subject | null;
  teacher: Teacher | null;
  room: Room | null;
};
type EntryForm = {
  academic_session_id: string;
  class_id: string;
  section_id: string;
  weekday_id: string;
  period_id: string;
  subject_id: string;
  teacher_id: string;
  room_id: string;
};
type Payload = {
  error?: string;
  message?: string;
  sessions?: AcademicSession[];
  active_session?: AcademicSession | null;
  selected_session_id?: string;
  classes?: SchoolClass[];
  sections?: Section[];
  periods?: Period[];
  weekdays?: Weekday[];
  rooms?: Room[];
  subjects?: Subject[];
  class_subjects?: { id: string; class_id: string; subject_id: string }[];
  teacher_allocations?: TeacherAllocation[];
  teachers?: Teacher[];
  entries?: TimetableEntry[];
  can_manage?: boolean;
};

const emptyForm: EntryForm = {
  academic_session_id: "",
  class_id: "",
  section_id: "",
  weekday_id: "",
  period_id: "",
  subject_id: "",
  teacher_id: "",
  room_id: "",
};

async function readResponse(response: Response): Promise<Payload> {
  const payload: Payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Timetable request failed.");
  return payload;
}

function timeLabel(value: string) {
  return value.slice(0, 5);
}

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export default function TimetableWorkspace() {
  const router = useRouter();
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classSubjects, setClassSubjects] = useState<Payload["class_subjects"]>([]);
  const [teacherAllocations, setTeacherAllocations] = useState<TeacherAllocation[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [weekdayFilter, setWeekdayFilter] = useState("");
  const [search, setSearch] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState<EntryForm>(emptyForm);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<TimetableEntry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const requestId = useRef(0);

  const loadData = useCallback(async (selectedSessionId = "") => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const query = selectedSessionId
        ? `?session_id=${encodeURIComponent(selectedSessionId)}`
        : "";
      const payload = await readResponse(
        await fetch(`/api/timetable${query}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
      );
      if (currentRequest !== requestId.current) return;
      const nextSessionId =
        selectedSessionId ||
        payload.selected_session_id ||
        payload.active_session?.id ||
        "";
      setSessions(payload.sessions || []);
      setClasses(payload.classes || []);
      setSections(payload.sections || []);
      setPeriods(payload.periods || []);
      setWeekdays(payload.weekdays || []);
      setRooms(payload.rooms || []);
      setSubjects(payload.subjects || []);
      setClassSubjects(payload.class_subjects || []);
      setTeacherAllocations(payload.teacher_allocations || []);
      setTeachers(payload.teachers || []);
      setEntries(payload.entries || []);
      setCanManage(payload.can_manage === true);
      setSessionId(nextSessionId);
      setClassId("");
      setSectionId("");
      setWeekdayFilter("");
      setForm(emptyForm);
      setEditing(null);
      setFormOpen(false);
    } catch (loadError) {
      if (currentRequest !== requestId.current) return;
      console.error("Timetable load error:", loadError);
      setError(
        loadError instanceof Error ? loadError.message : "Unable to load the timetable."
      );
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
    return () => {
      requestId.current += 1;
    };
  }, [loadData]);

  const classSections = useMemo(
    () => sections.filter((section) => section.class_id === classId),
    [classId, sections]
  );
  const formClasses = useMemo(
    () => classes.filter((item) => item.academic_session_id === form.academic_session_id),
    [classes, form.academic_session_id]
  );
  const formSections = useMemo(
    () => sections.filter((item) => item.class_id === form.class_id),
    [form.class_id, sections]
  );
  const formSubjects = useMemo(() => {
    const assigned = new Set(
      (classSubjects || [])
        .filter((item) => item.class_id === form.class_id)
        .map((item) => item.subject_id)
    );
    return subjects.filter((item) => assigned.has(item.id));
  }, [classSubjects, form.class_id, subjects]);
  const formTeachers = useMemo(() => {
    if (!form.class_id || !form.section_id || !form.subject_id) return [];
    const eligibleStaffIds = new Set(
      teacherAllocations
        .filter(
          (allocation) =>
            allocation.academic_session_id === form.academic_session_id &&
            allocation.class_id === form.class_id &&
            allocation.section_id === form.section_id &&
            allocation.subject_id === form.subject_id
        )
        .map((allocation) => allocation.staff_id)
    );
    return teachers.filter((teacher) => eligibleStaffIds.has(teacher.id));
  }, [
    form.academic_session_id,
    form.class_id,
    form.section_id,
    form.subject_id,
    teacherAllocations,
    teachers,
  ]);
  const selectedPeriod = periods.find((period) => period.id === form.period_id) || null;
  const visibleWeekdays = weekdayFilter
    ? weekdays.filter((day) => day.id === weekdayFilter)
    : weekdays;
  const visibleEntries = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      if (entry.academic_session_id !== sessionId) return false;
      if (classId && entry.class_id !== classId) return false;
      if (sectionId && entry.section_id !== sectionId) return false;
      if (weekdayFilter && entry.weekday_id !== weekdayFilter) return false;
      if (!term) return true;
      return [
        entry.subject?.subject_name,
        entry.teacher?.full_name,
        entry.teacher?.employee_number,
        entry.teacher?.department_name,
        entry.room?.room_name,
        entry.period?.period_name,
        entry.weekday?.day_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [classId, entries, search, sectionId, sessionId, weekdayFilter]);

  function openNew(dayId = "", periodId = "") {
    setEditing(null);
    setForm({
      ...emptyForm,
      academic_session_id: sessionId,
      class_id: classId,
      section_id: sectionId,
      weekday_id: dayId,
      period_id: periodId,
    });
    setFormOpen(true);
    setError("");
    setSuccess("");
  }

  function openEdit(entry: TimetableEntry) {
    setEditing(entry);
    setForm({
      academic_session_id: entry.academic_session_id,
      class_id: entry.class_id,
      section_id: entry.section_id,
      weekday_id: entry.weekday_id,
      period_id: entry.period_id,
      subject_id: entry.subject_id || "",
      teacher_id: entry.teacher_id || "",
      room_id: entry.room_id || "",
    });
    setFormOpen(true);
    setError("");
    setSuccess("");
  }

  function updateForm(field: keyof EntryForm, value: string) {
    if (field === "academic_session_id") {
      if (!value) {
        setForm(emptyForm);
        return;
      }
      void loadFormSession(value);
      return;
    }
    setForm((current) => {
      if (field === "class_id") {
        return { ...current, class_id: value, section_id: "", subject_id: "", teacher_id: "" };
      }
      if (field === "section_id") {
        return { ...current, section_id: value, teacher_id: "" };
      }
      if (field === "period_id") {
        const period = periods.find((item) => item.id === value);
        return {
          ...current,
          period_id: value,
          subject_id: period?.is_break ? "" : current.subject_id,
          teacher_id: period?.is_break ? "" : current.teacher_id,
        };
      }
      if (field === "subject_id") return { ...current, subject_id: value, teacher_id: "" };
      return { ...current, [field]: value };
    });
    setError("");
  }

  async function loadFormSession(value: string) {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const payload = await readResponse(
        await fetch(`/api/timetable?session_id=${encodeURIComponent(value)}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
      );
      if (currentRequest !== requestId.current) return;
      setSessions(payload.sessions || []);
      setClasses(payload.classes || []);
      setSections(payload.sections || []);
      setPeriods(payload.periods || []);
      setWeekdays(payload.weekdays || []);
      setRooms(payload.rooms || []);
      setSubjects(payload.subjects || []);
      setClassSubjects(payload.class_subjects || []);
      setTeacherAllocations(payload.teacher_allocations || []);
      setTeachers(payload.teachers || []);
      setEntries(payload.entries || []);
      setCanManage(payload.can_manage === true);
      setSessionId(value);
      setClassId("");
      setSectionId("");
      setWeekdayFilter("");
      setForm((current) => ({
        ...emptyForm,
        academic_session_id: value,
        weekday_id: current.weekday_id,
        period_id: current.period_id,
      }));
    } catch (loadError) {
      if (currentRequest !== requestId.current) return;
      console.error("Timetable session load error:", loadError);
      setError(
        loadError instanceof Error ? loadError.message : "Unable to load the selected session."
      );
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }

  async function saveEntry() {
    if (
      saving ||
      !form.academic_session_id ||
      !form.class_id ||
      !form.section_id ||
      !form.weekday_id ||
      !form.period_id
    ) {
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        editing ? `/api/timetable/${encodeURIComponent(editing.id)}` : "/api/timetable",
        {
          method: editing ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...form,
            subject_id: form.subject_id || null,
            teacher_id: form.teacher_id || null,
            room_id: form.room_id || null,
          }),
        }
      );
      const result = await readResponse(response);
      const savedSessionId = form.academic_session_id;
      const savedClassId = form.class_id;
      const savedSectionId = form.section_id;
      setSessionId(savedSessionId);
      setSuccess(result.message || "Timetable entry saved.");
      setFormOpen(false);
      await loadData(savedSessionId);
      setClassId(savedClassId);
      setSectionId(savedSectionId);
    } catch (saveError) {
      console.error("Timetable save error:", saveError);
      setError(
        saveError instanceof Error ? saveError.message : "Unable to save the timetable entry."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry() {
    if (!deleteCandidate || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/timetable/${encodeURIComponent(deleteCandidate.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        }
      );
      const result = await readResponse(response);
      setDeleteCandidate(null);
      setSuccess(result.message || "Timetable entry removed.");
      await loadData(sessionId);
      setClassId(classId);
      setSectionId(sectionId);
    } catch (removeError) {
      console.error("Timetable removal error:", removeError);
      setError(
        removeError instanceof Error ? removeError.message : "Unable to remove the timetable entry."
      );
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const rows = [
      ["Academic Session", "Class", "Section", "Weekday", "Period", "Start Time", "End Time", "Subject", "Teacher", "Employee Number", "Room"],
      ...visibleEntries.map((entry) => [
        sessions.find((item) => item.id === entry.academic_session_id)?.session_name || "",
        classes.find((item) => item.id === entry.class_id)?.class_name || "",
        sections.find((item) => item.id === entry.section_id)?.section_name || "",
        entry.weekday?.day_name || "",
        entry.period?.period_name || "",
        entry.period ? timeLabel(entry.period.start_time) : "",
        entry.period ? timeLabel(entry.period.end_time) : "",
        entry.subject?.subject_name || (entry.period?.is_break ? "Break" : ""),
        entry.teacher?.full_name || "",
        entry.teacher?.employee_number || "",
        entry.room?.room_name || "",
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => escapeCsv(String(cell))).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `timetable-${sessionId || "session"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const inputClass =
    "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-[1500px]">
        <div className="timetable-no-print mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="mt-1 rounded-lg border border-slate-200 bg-white p-2 text-[#061D42] transition hover:bg-slate-50"
              aria-label="Back to dashboard"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#B7791F]">
                Academic Management
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-[#061D42] sm:text-3xl">
                Class Timetable
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Review and manage the saved schedule for each class and section.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#061D42] hover:bg-slate-50">
              <Printer size={16} /> Print
            </button>
            <button type="button" onClick={exportCsv} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-50">
              <Download size={16} /> Export CSV
            </button>
            {canManage && (
              <button type="button" onClick={() => openNew()} className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900">
                <Plus size={16} /> Add Entry
              </button>
            )}
          </div>
        </div>

        <section className="timetable-no-print mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-bold text-slate-600">
            Academic Session
            <select
              className={inputClass}
              value={sessionId}
              disabled={loading}
              onChange={(event) => {
                setSessionId(event.target.value);
                setClassId("");
                setSectionId("");
                setWeekdayFilter("");
                setSuccess("");
                void loadData(event.target.value);
              }}
            >
              <option value="">Select session</option>
              {sessions.map((item) => <option key={item.id} value={item.id}>{item.session_name}{item.is_active ? " (Active)" : ""}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">
            Class
            <select
              className={inputClass}
              value={classId}
              disabled={!sessionId || loading}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
              }}
            >
              <option value="">All classes</option>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">
            Section
            <select
              className={inputClass}
              value={sectionId}
              disabled={!classId}
              onChange={(event) => setSectionId(event.target.value)}
            >
              <option value="">All sections</option>
              {classSections.map((item) => <option key={item.id} value={item.id}>{item.section_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">
            Weekday
            <select
              className={inputClass}
              value={weekdayFilter}
              onChange={(event) => setWeekdayFilter(event.target.value)}
            >
              <option value="">All school days</option>
              {weekdays.map((item) => <option key={item.id} value={item.id}>{item.day_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">
            Search timetable
            <span className="relative mt-1.5 block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm font-normal outline-none focus:border-[#FFA928]"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Subject, teacher, room..."
              />
            </span>
          </label>
        </section>

        {error && (
          <div role="alert" className="timetable-no-print mb-4 flex gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle className="mt-0.5 shrink-0" size={18} /> <span>{error}</span>
          </div>
        )}
        {success && (
          <div role="status" className="timetable-no-print mb-4 flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <Check className="mt-0.5 shrink-0" size={18} /> <span>{success}</span>
          </div>
        )}

        <section className="timetable-print overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="hidden border-b border-slate-200 p-5 print:block">
            <h1 className="text-xl font-extrabold text-[#061D42]">Class Timetable</h1>
            <p className="mt-1 text-sm text-slate-600">
              {sessions.find((item) => item.id === sessionId)?.session_name || "Academic session"}
              {classId ? ` · ${classes.find((item) => item.id === classId)?.class_name || ""}` : ""}
              {sectionId ? ` · Section ${sections.find((item) => item.id === sectionId)?.section_name || ""}` : ""}
            </p>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-16 text-sm text-slate-500">
              <LoaderCircle className="animate-spin text-[#B7791F]" size={19} /> Loading saved timetable...
            </div>
          ) : !sessionId ? (
            <div className="px-5 py-16 text-center text-sm text-slate-500">No academic session is available.</div>
          ) : !classId ? (
            <div className="px-5 py-16 text-center">
              <CalendarDays className="mx-auto text-slate-300" size={32} />
              <p className="mt-3 text-sm font-semibold text-slate-600">Select a class to view its class-wide timetable; choose a section to narrow the view</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div
                className="grid min-w-[900px]"
                style={{
                  gridTemplateColumns: `minmax(130px, 0.8fr) repeat(${Math.max(visibleWeekdays.length, 1)}, minmax(155px, 1fr))`,
                }}
              >
                <div className="border-b border-r border-slate-200 bg-[#061D42] px-4 py-3 text-xs font-bold uppercase tracking-wide text-white">
                  Period
                </div>
                {visibleWeekdays.map((day) => (
                  <div key={day.id} className="border-b border-r border-slate-200 bg-[#061D42] px-4 py-3 text-sm font-bold text-white">
                    {day.day_name}
                  </div>
                ))}
                {periods.map((period) => (
                  <FragmentRow
                    key={period.id}
                    period={period}
                    weekdays={visibleWeekdays}
                    entries={visibleEntries}
                    canManage={canManage}
                    sectionId={sectionId}
                    onAdd={(dayId) => openNew(dayId, period.id)}
                    onEdit={openEdit}
                    onRemove={setDeleteCandidate}
                  />
                ))}
              </div>
              {visibleEntries.length === 0 && (
                <p className="border-t border-slate-200 px-4 py-3 text-center text-xs text-slate-500">
                  No saved timetable entries match these filters.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {formOpen && (
        <div className="timetable-no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="timetable-form-title" className="my-auto w-full max-w-3xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#B7791F]">Class timetable</p>
                <h2 id="timetable-form-title" className="mt-1 text-xl font-extrabold text-[#061D42]">{editing ? "Edit Timetable Entry" : "Add Timetable Entry"}</h2>
              </div>
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close dialog"><X size={20} /></button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-bold text-slate-600">
                Academic Session
                <select className={inputClass} value={form.academic_session_id} onChange={(event) => updateForm("academic_session_id", event.target.value)}>
                  <option value="">Select session</option>
                  {sessions.map((item) => <option key={item.id} value={item.id}>{item.session_name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Class
                <select className={inputClass} value={form.class_id} disabled={!form.academic_session_id} onChange={(event) => updateForm("class_id", event.target.value)}>
                  <option value="">Select class</option>
                  {formClasses.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Section
                <select className={inputClass} value={form.section_id} disabled={!form.class_id} onChange={(event) => updateForm("section_id", event.target.value)}>
                  <option value="">Select section</option>
                  {formSections.map((item) => <option key={item.id} value={item.id}>{item.section_name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Weekday
                <select className={inputClass} value={form.weekday_id} onChange={(event) => updateForm("weekday_id", event.target.value)}>
                  <option value="">Select school weekday</option>
                  {weekdays.map((item) => <option key={item.id} value={item.id}>{item.day_name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Period
                <select className={inputClass} value={form.period_id} onChange={(event) => updateForm("period_id", event.target.value)}>
                  <option value="">Select period</option>
                  {periods.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.period_name} · {timeLabel(item.start_time)}–{timeLabel(item.end_time)}{item.is_break ? " · Break" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Subject
                <select className={inputClass} value={form.subject_id} disabled={!form.class_id || Boolean(selectedPeriod?.is_break)} onChange={(event) => updateForm("subject_id", event.target.value)}>
                  <option value="">Unassigned</option>
                  {formSubjects.map((item) => <option key={item.id} value={item.id}>{item.subject_name}{item.subject_code ? ` (${item.subject_code})` : ""}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Teacher
                <select className={inputClass} value={form.teacher_id} disabled={!form.subject_id || Boolean(selectedPeriod?.is_break)} onChange={(event) => updateForm("teacher_id", event.target.value)}>
                  <option value="">Unassigned</option>
                  {formTeachers.map((item) => <option key={item.id} value={item.id}>{item.employee_number ? `${item.employee_number} · ` : ""}{item.full_name}</option>)}
                </select>
                {form.teacher_id && formTeachers.find((item) => item.id === form.teacher_id) && (
                  <span className="mt-1 block font-normal text-slate-500">
                    {[formTeachers.find((item) => item.id === form.teacher_id)?.department_name, formTeachers.find((item) => item.id === form.teacher_id)?.designation_name].filter(Boolean).join(" · ")}
                  </span>
                )}
              </label>
              <label className="text-xs font-bold text-slate-600">
                Room (optional)
                <select className={inputClass} value={form.room_id} onChange={(event) => updateForm("room_id", event.target.value)}>
                  <option value="">No room</option>
                  {rooms.map((item) => <option key={item.id} value={item.id}>{item.room_name} · {item.room_type}</option>)}
                </select>
              </label>
            </div>
            {selectedPeriod?.is_break && (
              <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Break period: subject and teacher are disabled and will be saved as empty.
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} disabled={saving} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button
                type="button"
                onClick={() => void saveEntry()}
                disabled={saving || !form.academic_session_id || !form.class_id || !form.section_id || !form.weekday_id || !form.period_id}
                className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-60"
              >
                {saving ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}
                {saving ? "Saving..." : editing ? "Save Changes" : "Save Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteCandidate && (
        <div className="timetable-no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="timetable-delete-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600"><Trash2 size={20} /></div>
            <h2 id="timetable-delete-title" className="mt-4 text-lg font-extrabold text-[#061D42]">Remove this timetable entry?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {deleteCandidate.subject?.subject_name || (deleteCandidate.period?.is_break ? "Break slot" : "Unassigned period")} · {deleteCandidate.weekday?.day_name} · {deleteCandidate.period?.period_name}. This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteCandidate(null)} disabled={saving} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={() => void removeEntry()} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                {saving && <LoaderCircle className="animate-spin" size={16} />} Remove Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function FragmentRow({
  period,
  weekdays,
  entries,
  canManage,
  sectionId,
  onAdd,
  onEdit,
  onRemove,
}: {
  period: Period;
  weekdays: Weekday[];
  entries: TimetableEntry[];
  canManage: boolean;
  sectionId: string;
  onAdd: (weekdayId: string) => void;
  onEdit: (entry: TimetableEntry) => void;
  onRemove: (entry: TimetableEntry) => void;
}) {
  return (
    <>
      <div className={`border-b border-r border-slate-200 px-4 py-4 ${period.is_break ? "bg-amber-50" : "bg-slate-50"}`}>
        <span className="block text-sm font-bold text-[#061D42]">{period.period_name}</span>
        <span className="mt-1 block whitespace-nowrap text-[11px] text-slate-500">
          {timeLabel(period.start_time)} – {timeLabel(period.end_time)}
        </span>
        {period.is_break && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-800">Break</span>}
      </div>
      {weekdays.map((day) => {
        const dayEntries = entries.filter(
          (item) => item.period_id === period.id && item.weekday_id === day.id
        );
        if (period.is_break) {
          return (
            <div key={day.id} className="border-b border-r border-slate-200 bg-amber-50/60 p-2">
              {dayEntries.length > 0 ? (
                <div className="space-y-2">
                  {dayEntries.map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-amber-200 bg-amber-100/70 p-3">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-amber-900">Break</span>
                      {!sectionId && entry.section_name && <span className="mt-1 block text-[10px] text-amber-800">Section {entry.section_name}</span>}
                      {canManage && (
                        <div className="mt-2 flex gap-1">
                          <button type="button" onClick={() => onEdit(entry)} aria-label="Edit break slot" className="rounded-md p-1.5 text-amber-900 hover:bg-amber-200"><Pencil size={14} /></button>
                          <button type="button" onClick={() => onRemove(entry)} aria-label="Remove break slot" className="rounded-md p-1.5 text-red-600 hover:bg-red-100"><Trash2 size={14} /></button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : canManage ? (
                <button type="button" onClick={() => onAdd(day.id)} className="flex min-h-[72px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-amber-300 bg-amber-50 text-xs font-bold text-amber-800 hover:bg-amber-100">
                  <span className="uppercase tracking-wide">Break</span><span className="mt-1 text-[10px] font-medium">Add saved slot</span>
                </button>
              ) : (
                <div className="flex min-h-[72px] items-center justify-center rounded-lg bg-amber-50 text-xs font-bold uppercase tracking-wide text-amber-800">Break</div>
              )}
            </div>
          );
        }
        return (
          <div key={day.id} className="border-b border-r border-slate-200 p-2">
            {dayEntries.length > 0 ? (
              <div className="space-y-2">
                {dayEntries.map((entry) => (
                  <div key={entry.id} className="group min-h-[94px] rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                    {!sectionId && entry.section_name && <span className="mb-1.5 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-blue-800">Section {entry.section_name}</span>}
                    {entry.subject && <span className="block text-xs font-extrabold leading-4 text-[#061D42]">{entry.subject.subject_name}</span>}
                    {entry.teacher && <span className="mt-1.5 block text-[11px] leading-4 text-slate-600">{entry.teacher.full_name}</span>}
                    {entry.teacher?.employee_number && <span className="block text-[10px] text-slate-400">{entry.teacher.employee_number}</span>}
                    {entry.room && <span className="mt-1 block text-[10px] text-slate-500">Room: {entry.room.room_name}</span>}
                    {!entry.subject && !entry.teacher && <span className="text-xs italic text-slate-400">Unassigned period</span>}
                    {canManage && (
                      <div className="mt-2 flex gap-1 border-t border-slate-100 pt-2">
                        <button type="button" onClick={() => onEdit(entry)} aria-label="Edit timetable entry" className="rounded-md p-1.5 text-[#061D42] hover:bg-blue-50"><Pencil size={14} /></button>
                        <button type="button" onClick={() => onRemove(entry)} aria-label="Remove timetable entry" className="rounded-md p-1.5 text-red-600 hover:bg-red-50"><Trash2 size={14} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : canManage ? (
              <button type="button" onClick={() => onAdd(day.id)} className="flex min-h-[94px] w-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs font-semibold text-slate-400 transition hover:border-[#FFA928] hover:bg-[#FFF9ED] hover:text-[#9A5A00]">
                <Plus size={14} className="mr-1" /> Add entry
              </button>
            ) : (
              <div className="min-h-[94px]" aria-label="No saved timetable entry" />
            )}
          </div>
        );
      })}
    </>
  );
}
