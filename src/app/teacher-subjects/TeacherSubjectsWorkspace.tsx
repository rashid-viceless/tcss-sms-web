"use client";

import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  LoaderCircle,
  Pencil,
  Plus,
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
type Teacher = {
  id: string;
  user_id: string;
  employee_number: string | null;
  first_name: string;
  last_name: string | null;
  department_id: string | null;
  designation_id: string | null;
  full_name: string;
  department_name: string | null;
  designation_name: string | null;
};
type Allocation = {
  id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  staff_id: string;
  subject_id: string;
  created_at: string;
  class_name: string;
  section_name: string;
  subject_name: string;
  session_name: string;
  teacher: Teacher | null;
};
type Payload = {
  error?: string;
  message?: string;
  sessions?: AcademicSession[];
  active_session?: AcademicSession | null;
  selected_session_id?: string;
  classes?: SchoolClass[];
  sections?: Section[];
  subjects?: Subject[];
  class_subjects?: { id: string; class_id: string; subject_id: string }[];
  teachers?: Teacher[];
  allocations?: Allocation[];
  can_manage?: boolean;
};

const initialForm = {
  class_id: "",
  section_id: "",
  subject_id: "",
  staff_id: "",
};

async function readResponse(response: Response): Promise<Payload> {
  const payload: Payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Teacher-subject request failed.");
  return payload;
}

export default function TeacherSubjectsWorkspace() {
  const router = useRouter();
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classSubjects, setClassSubjects] = useState<Payload["class_subjects"]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState<Allocation | null>(null);
  const [filterClassId, setFilterClassId] = useState("");
  const [filterSectionId, setFilterSectionId] = useState("");
  const [search, setSearch] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<Allocation | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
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
        await fetch(`/api/teacher-subjects${query}`, {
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
      setSubjects(payload.subjects || []);
      setClassSubjects(payload.class_subjects || []);
      setTeachers(payload.teachers || []);
      setAllocations(payload.allocations || []);
      setCanManage(payload.can_manage === true);
      setSessionId(nextSessionId);
      setForm(initialForm);
      setEditing(null);
      setFilterClassId("");
      setFilterSectionId("");
    } catch (loadError) {
      if (currentRequest !== requestId.current) return;
      console.error("Teacher-subject load error:", loadError);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load teacher-subject allocations."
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

  const formSections = useMemo(
    () => sections.filter((section) => section.class_id === form.class_id),
    [sections, form.class_id]
  );
  const availableSubjects = useMemo(() => {
    const assignedIds = new Set(
      (classSubjects || [])
        .filter((item) => item.class_id === form.class_id)
        .map((item) => item.subject_id)
    );
    return subjects.filter((subject) => assignedIds.has(subject.id));
  }, [classSubjects, form.class_id, subjects]);
  const filterSections = useMemo(
    () => sections.filter((section) => section.class_id === filterClassId),
    [filterClassId, sections]
  );
  const filteredAllocations = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return allocations.filter((allocation) => {
      if (filterClassId && allocation.class_id !== filterClassId) return false;
      if (filterSectionId && allocation.section_id !== filterSectionId) return false;
      if (!term) return true;
      const teacher = allocation.teacher;
      return [
        allocation.class_name,
        allocation.section_name,
        allocation.subject_name,
        allocation.session_name,
        teacher?.employee_number,
        teacher?.full_name,
        teacher?.department_name,
        teacher?.designation_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [allocations, filterClassId, filterSectionId, search]);

  function updateForm(field: keyof typeof initialForm, value: string) {
    setForm((current) => {
      if (field === "class_id") {
        return { ...current, class_id: value, section_id: "", subject_id: "" };
      }
      if (field === "section_id") {
        return { ...current, section_id: value };
      }
      if (field === "subject_id") {
        return { ...current, subject_id: value, staff_id: "" };
      }
      return { ...current, staff_id: value };
    });
    setError("");
    setSuccess("");
  }

  function startEdit(allocation: Allocation) {
    setEditing(allocation);
    setForm({
      class_id: allocation.class_id,
      section_id: allocation.section_id,
      subject_id: allocation.subject_id,
      staff_id: allocation.staff_id,
    });
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditing(null);
    setForm(initialForm);
    setError("");
    setSuccess("");
  }

  async function saveAllocation() {
    if (
      !sessionId ||
      !form.class_id ||
      !form.section_id ||
      !form.subject_id ||
      !form.staff_id ||
      saving
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        editing ? `/api/teacher-subjects/${encodeURIComponent(editing.id)}` : "/api/teacher-subjects",
        {
          method: editing ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            academic_session_id: sessionId,
            class_id: form.class_id,
            section_id: form.section_id,
            subject_id: form.subject_id,
            staff_id: form.staff_id,
          }),
        }
      );
      const result = await readResponse(response);
      setSuccess(result.message || "Teacher assignment saved.");
      await loadData(sessionId);
    } catch (saveError) {
      console.error("Teacher-subject save error:", saveError);
      setError(
        saveError instanceof Error ? saveError.message : "Unable to save the assignment."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeAllocation() {
    if (!removing || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/teacher-subjects/${encodeURIComponent(removing.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        }
      );
      const result = await readResponse(response);
      setRemoving(null);
      setSuccess(result.message || "Teacher assignment removed.");
      await loadData(sessionId);
    } catch (removeError) {
      console.error("Teacher-subject removal error:", removeError);
      setError(
        removeError instanceof Error ? removeError.message : "Unable to remove the assignment."
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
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
                Teacher-Subject Allocation
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-500">
                Assign eligible active teachers to subjects already allocated to a class.
              </p>
            </div>
          </div>
          <label className="min-w-[220px] text-xs font-bold text-slate-600">
            Academic Session
            <select
              className={inputClass}
              value={sessionId}
              disabled={loading}
              onChange={(event) => {
                setSessionId(event.target.value);
                setForm(initialForm);
                setFilterClassId("");
                setFilterSectionId("");
                setEditing(null);
                setSuccess("");
                void loadData(event.target.value);
              }}
            >
              <option value="">Select a session</option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.session_name}{session.is_active ? " (Active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && (
          <div role="alert" className="mb-4 flex gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle className="mt-0.5 shrink-0" size={18} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div role="status" className="mb-4 flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <Check className="mt-0.5 shrink-0" size={18} />
            <span>{success}</span>
          </div>
        )}

        {canManage && (
          <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF2D8] text-[#9A5A00]">
                {editing ? <Pencil size={19} /> : <Plus size={20} />}
              </span>
              <div>
                <h2 className="font-bold text-[#061D42]">
                  {editing ? "Change Teacher Allocation" : "Assign a Teacher"}
                </h2>
                <p className="text-xs text-slate-500">
                  Subject options are limited to the selected class&apos;s assigned subjects.
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-bold text-slate-600">
                Class
                <select
                  className={inputClass}
                  value={form.class_id}
                  disabled={loading || !sessionId}
                  onChange={(event) => updateForm("class_id", event.target.value)}
                >
                  <option value="">Select class</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>{item.class_name}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Section
                <select
                  className={inputClass}
                  value={form.section_id}
                  disabled={!form.class_id}
                  onChange={(event) => updateForm("section_id", event.target.value)}
                >
                  <option value="">Select section</option>
                  {formSections.map((item) => (
                    <option key={item.id} value={item.id}>{item.section_name}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Class Subject
                <select
                  className={inputClass}
                  value={form.subject_id}
                  disabled={!form.class_id}
                  onChange={(event) => updateForm("subject_id", event.target.value)}
                >
                  <option value="">Select subject</option>
                  {availableSubjects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.subject_name}{item.subject_code ? ` (${item.subject_code})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Eligible Active Teacher
                <select
                  className={inputClass}
                  value={form.staff_id}
                  disabled={!form.subject_id}
                  onChange={(event) => updateForm("staff_id", event.target.value)}
                >
                  <option value="">Select teacher</option>
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.employee_number ? `${teacher.employee_number} · ` : ""}
                      {teacher.full_name}
                      {teacher.department_name ? ` · ${teacher.department_name}` : ""}
                    </option>
                  ))}
                </select>
                {form.staff_id && teachers.find((teacher) => teacher.id === form.staff_id) && (
                  <span className="mt-1 block font-normal text-slate-500">
                    {teachers.find((teacher) => teacher.id === form.staff_id)?.designation_name || "Designation not assigned"}
                  </span>
                )}
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void saveAllocation()}
                disabled={
                  saving ||
                  loading ||
                  !sessionId ||
                  !form.class_id ||
                  !form.section_id ||
                  !form.subject_id ||
                  !form.staff_id
                }
                className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <LoaderCircle className="animate-spin" size={16} /> : editing ? <Check size={16} /> : <Plus size={16} />}
                {saving ? "Saving..." : editing ? "Save Changes" : "Assign Teacher"}
              </button>
              {editing && (
                <button type="button" onClick={cancelEdit} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                  <X size={16} /> Cancel
                </button>
              )}
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
                  <BookOpen size={19} />
                </span>
                <div>
                  <h2 className="font-bold text-[#061D42]">Existing Allocations</h2>
                  <p className="text-xs text-slate-500">
                    {sessionId ? `${filteredAllocations.length} allocation${filteredAllocations.length === 1 ? "" : "s"}` : "Choose an academic session to view allocations"}
                  </p>
                </div>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <label className="relative min-w-[220px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#FFA928]"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search teacher, subject..."
                    aria-label="Search allocations"
                  />
                </label>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#FFA928]"
                  value={filterClassId}
                  onChange={(event) => {
                    setFilterClassId(event.target.value);
                    setFilterSectionId("");
                  }}
                  aria-label="Filter by class"
                >
                  <option value="">All classes</option>
                  {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
                </select>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#FFA928] disabled:bg-slate-100"
                  value={filterSectionId}
                  onChange={(event) => setFilterSectionId(event.target.value)}
                  disabled={!filterClassId}
                  aria-label="Filter by section"
                >
                  <option value="">All sections</option>
                  {filterSections.map((item) => <option key={item.id} value={item.id}>{item.section_name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-16 text-sm text-slate-500">
              <LoaderCircle className="animate-spin text-[#B7791F]" size={19} /> Loading allocations...
            </div>
          ) : !sessionId ? (
            <div className="px-5 py-14 text-center text-sm text-slate-500">No academic session is available to display.</div>
          ) : filteredAllocations.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <BookOpen className="mx-auto text-slate-300" size={30} />
              <p className="mt-3 text-sm font-semibold text-slate-600">No matching teacher allocations</p>
              <p className="mt-1 text-xs text-slate-400">Adjust the filters or add an allocation for this session.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-bold">Class / Section</th>
                    <th className="px-5 py-3 font-bold">Subject</th>
                    <th className="px-5 py-3 font-bold">Teacher</th>
                    <th className="px-5 py-3 font-bold">Department / Designation</th>
                    <th className="px-5 py-3 font-bold">Academic Session</th>
                    {canManage && <th className="px-5 py-3 text-right font-bold">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAllocations.map((allocation) => (
                    <tr key={allocation.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <span className="block font-bold text-[#061D42]">{allocation.class_name}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">Section {allocation.section_name}</span>
                      </td>
                      <td className="px-5 py-4 font-medium text-slate-700">{allocation.subject_name}</td>
                      <td className="px-5 py-4">
                        <span className="block font-semibold text-slate-700">{allocation.teacher?.full_name || "Unavailable teacher"}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {allocation.teacher?.employee_number || "No employee number"}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        <span className="block">{allocation.teacher?.department_name || "Department not assigned"}</span>
                        <span className="mt-0.5 block text-slate-400">{allocation.teacher?.designation_name || "Designation not assigned"}</span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">{allocation.session_name}</td>
                      {canManage && (
                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => startEdit(allocation)}
                              className="rounded-lg border border-slate-200 p-2 text-[#061D42] hover:border-[#FFA928] hover:bg-[#FFF8EA]"
                              aria-label={`Edit ${allocation.teacher?.full_name || "teacher"} allocation`}
                              title="Change allocation"
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemoving(allocation)}
                              className="rounded-lg border border-red-100 p-2 text-red-600 hover:bg-red-50"
                              aria-label={`Remove ${allocation.teacher?.full_name || "teacher"} allocation`}
                              title="Remove allocation"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {removing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="remove-allocation-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
              <Trash2 size={20} />
            </div>
            <h2 id="remove-allocation-title" className="mt-4 text-lg font-extrabold text-[#061D42]">Remove this allocation?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This will remove {removing.teacher?.full_name || "the teacher"} from {removing.subject_name}, {removing.class_name} / {removing.section_name}. Allocations referenced by a timetable cannot be removed.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setRemoving(null)} disabled={saving} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={() => void removeAllocation()} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                {saving && <LoaderCircle className="animate-spin" size={16} />} Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
