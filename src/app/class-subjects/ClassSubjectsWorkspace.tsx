"use client";

import {
  AlertCircle,
  BookOpen,
  Check,
  LoaderCircle,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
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
type Subject = {
  id: string;
  subject_name: string;
  subject_code: string | null;
};
type Allocation = {
  id: string;
  academic_session_id: string;
  class_id: string;
  subject_id: string;
};
type Payload = {
  error?: string;
  sessions?: AcademicSession[];
  active_session?: AcademicSession | null;
  classes?: SchoolClass[];
  subjects?: Subject[];
  allocations?: Allocation[];
  can_manage?: boolean;
};

async function getPayload(url: string): Promise<Payload> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  const result: Payload = await response.json();
  if (!response.ok) throw new Error(result.error || "Unable to load class-subject data.");
  return result;
}

export default function ClassSubjectsWorkspace() {
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [classesLoading, setClassesLoading] = useState(false);
  const [allocationsLoading, setAllocationsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [removing, setRemoving] = useState<{
    allocation: Allocation;
    subject: Subject;
  } | null>(null);
  const allocationRequest = useRef(0);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const result = await getPayload("/api/class-subjects");
        if (!active) return;
        const sessionList = result.sessions || [];
        setSessions(sessionList);
        setSubjects(result.subjects || []);
        setCanManage(result.can_manage === true);
        setSelectedSessionId(
          result.active_session?.id ||
            sessionList.find((session) => session.is_active)?.id ||
            ""
        );
      } catch (loadError) {
        if (!active) return;
        console.error("Class-subject initial load error:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load class-subject data."
        );
      } finally {
        if (active) setInitialLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSessionId) return;

    let active = true;
    async function loadClasses() {
      setClassesLoading(true);
      setError("");
      try {
        const result = await getPayload(
          `/api/class-subjects?session_id=${encodeURIComponent(selectedSessionId)}`
        );
        if (!active) return;
        setClasses(result.classes || []);
        setSubjects(result.subjects || []);
        setCanManage(result.can_manage === true);
      } catch (loadError) {
        if (!active) return;
        console.error("Class-subject classes load error:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load classes for this session."
        );
        setClasses([]);
      } finally {
        if (active) setClassesLoading(false);
      }
    }
    void loadClasses();
    return () => {
      active = false;
    };
  }, [selectedSessionId]);

  const loadAllocations = useCallback(
    async (sessionId: string, classId: string) => {
      const requestId = ++allocationRequest.current;
      if (!sessionId || !classId) {
        setAllocations([]);
        return;
      }
      setAllocationsLoading(true);
      setError("");
      try {
        const result = await getPayload(
          `/api/class-subjects?session_id=${encodeURIComponent(sessionId)}&class_id=${encodeURIComponent(classId)}`
        );
        if (requestId !== allocationRequest.current) return;
        setAllocations(result.allocations || []);
        setSubjects(result.subjects || []);
        setCanManage(result.can_manage === true);
      } catch (loadError) {
        if (requestId !== allocationRequest.current) return;
        console.error("Class-subject allocations load error:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load assigned subjects."
        );
        setAllocations([]);
      } finally {
        if (requestId === allocationRequest.current) setAllocationsLoading(false);
      }
    },
    []
  );

  const assignedSubjectIds = useMemo(
    () => new Set(allocations.map((allocation) => allocation.subject_id)),
    [allocations]
  );
  const availableSubjects = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return subjects.filter(
      (subject) =>
        !assignedSubjectIds.has(subject.id) &&
        `${subject.subject_name} ${subject.subject_code || ""}`
          .toLocaleLowerCase()
          .includes(term)
    );
  }, [subjects, assignedSubjectIds, search]);

  function changeSession(sessionId: string) {
    allocationRequest.current += 1;
    setSelectedSessionId(sessionId);
    setClasses([]);
    setSelectedClassId("");
    setAllocations([]);
    setSelectedSubjectIds([]);
    setSearch("");
    setError("");
    setSuccess("");
  }

  function changeClass(classId: string) {
    setSelectedClassId(classId);
    setAllocations([]);
    setSelectedSubjectIds([]);
    setError("");
    setSuccess("");
    void loadAllocations(selectedSessionId, classId);
  }

  function toggleSubject(subjectId: string) {
    setSelectedSubjectIds((current) =>
      current.includes(subjectId)
        ? current.filter((id) => id !== subjectId)
        : [...current, subjectId]
    );
  }

  async function assignSelected() {
    if (!selectedSessionId || !selectedClassId || selectedSubjectIds.length === 0 || saving) {
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/class-subjects", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          academic_session_id: selectedSessionId,
          class_id: selectedClassId,
          subject_ids: selectedSubjectIds,
        }),
      });
      const result: Payload & { message?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to assign subjects.");
      setSelectedSubjectIds([]);
      setSuccess(result.message || "Subjects assigned successfully.");
      await loadAllocations(selectedSessionId, selectedClassId);
    } catch (assignError) {
      console.error("Class-subject assignment error:", assignError);
      setError(
        assignError instanceof Error
          ? assignError.message
          : "Unable to assign subjects."
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmRemove() {
    if (!removing || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/class-subjects/${encodeURIComponent(removing.allocation.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        }
      );
      const result: { error?: string; message?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to remove the subject.");
      setRemoving(null);
      setSuccess(result.message || "Subject removed from the class.");
      await loadAllocations(selectedSessionId, selectedClassId);
    } catch (removeError) {
      console.error("Class-subject removal error:", removeError);
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Unable to remove the subject."
      );
      setRemoving(null);
    } finally {
      setSaving(false);
    }
  }

  function subjectLabel(subject: Subject) {
    return (
      <>
        <span className="font-semibold text-slate-800">{subject.subject_name}</span>
        {subject.subject_code && (
          <span className="ml-2 text-xs font-medium text-slate-500">
            {subject.subject_code}
          </span>
        )}
      </>
    );
  }

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 sm:px-7 lg:px-10 lg:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-600">
            Academic Setup
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-[#061D42] sm:text-3xl">
            Class-Subject Allocation
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Assign subjects to a class for the selected academic session.
          </p>
        </header>

        {error && (
          <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
            <AlertCircle size={18} /> {error}
          </div>
        )}
        {success && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
            <Check size={18} /> {success}
          </div>
        )}

        <section className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Academic Session</span>
            <select
              value={selectedSessionId}
              onChange={(event) => changeSession(event.target.value)}
              disabled={initialLoading || sessions.length === 0}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
            >
              <option value="">Select an academic session</option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.session_name}{session.is_active ? " (Active)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Class</span>
            <select
              value={selectedClassId}
              onChange={(event) => changeClass(event.target.value)}
              disabled={!selectedSessionId || classesLoading || classes.length === 0}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 disabled:bg-slate-50"
            >
              <option value="">Select a class</option>
              {classes.map((classItem) => (
                <option key={classItem.id} value={classItem.id}>
                  {classItem.class_name}
                </option>
              ))}
            </select>
          </label>
        </section>

        {initialLoading ? (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-14 text-sm text-slate-500">
            <LoaderCircle className="animate-spin" size={19} /> Loading academic data…
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            No academic sessions are available to allocate.
          </div>
        ) : !selectedSessionId ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Select an academic session to continue.
          </div>
        ) : classesLoading ? (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-14 text-sm text-slate-500">
            <LoaderCircle className="animate-spin" size={19} /> Loading classes…
          </div>
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            There are no classes in this academic session.
          </div>
        ) : !selectedClassId ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Select a class to view and manage its subject allocations.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5 sm:px-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-[#061D42]">Available Subjects</h2>
                    <p className="mt-1 text-xs text-slate-500">Choose one or more subjects to assign.</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                    {availableSubjects.length} available
                  </span>
                </div>
                <label className="relative mt-4 block">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    placeholder="Search subjects or codes"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500"
                  />
                </label>
              </div>
              {allocationsLoading ? (
                <div className="flex items-center justify-center gap-3 p-10 text-sm text-slate-500">
                  <LoaderCircle className="animate-spin" size={18} /> Loading assignments…
                </div>
              ) : (
                <>
                  <div className="max-h-[440px] divide-y divide-slate-100 overflow-y-auto">
                    {availableSubjects.map((subject) => (
                      <label key={subject.id} className="flex cursor-pointer items-center gap-3 px-5 py-4 transition hover:bg-slate-50 sm:px-6">
                        <input
                          type="checkbox"
                          checked={selectedSubjectIds.includes(subject.id)}
                          onChange={() => toggleSubject(subject.id)}
                          disabled={!canManage}
                          className="h-4 w-4 rounded accent-amber-500"
                        />
                        <BookOpen size={17} className="shrink-0 text-amber-600" />
                        <span className="min-w-0 flex-1 truncate">{subjectLabel(subject)}</span>
                      </label>
                    ))}
                    {availableSubjects.length === 0 && (
                      <p className="p-8 text-center text-sm text-slate-500">
                        {search ? "No matching available subjects." : subjects.length === 0 ? "No subjects have been created yet." : "All subjects are assigned to this class."}
                      </p>
                    )}
                  </div>
                  {canManage && (
                    <div className="border-t border-slate-100 p-4 sm:px-6">
                      <button
                        type="button"
                        onClick={assignSelected}
                        disabled={saving || selectedSubjectIds.length === 0}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#0b2b5b] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {saving ? <LoaderCircle size={17} className="animate-spin" /> : <Plus size={17} />}
                        Assign selected{selectedSubjectIds.length ? ` (${selectedSubjectIds.length})` : ""}
                      </button>
                    </div>
                  )}
                  {!canManage && (
                    <div className="border-t border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                      You can view allocations, but your account cannot change them.
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-5 sm:px-6">
                <div>
                  <h2 className="font-bold text-[#061D42]">Assigned Subjects</h2>
                  <p className="mt-1 text-xs text-slate-500">For the selected class and session.</p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  {allocations.length} assigned
                </span>
              </div>
              {allocationsLoading ? (
                <div className="flex items-center justify-center gap-3 p-10 text-sm text-slate-500">
                  <LoaderCircle className="animate-spin" size={18} /> Loading assignments…
                </div>
              ) : (
                <div className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto">
                  {allocations.map((allocation) => {
                    const subject = subjects.find((item) => item.id === allocation.subject_id);
                    if (!subject) return null;
                    return (
                      <div key={allocation.id} className="flex items-center gap-3 px-5 py-4 sm:px-6">
                        <BookOpen size={17} className="shrink-0 text-emerald-600" />
                        <div className="min-w-0 flex-1 truncate">{subjectLabel(subject)}</div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setRemoving({ allocation, subject })}
                            aria-label={`Remove ${subject.subject_name} from this class`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50"
                          >
                            <Trash2 size={15} /> Remove
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {allocations.length === 0 && (
                    <div className="flex flex-col items-center p-10 text-center text-slate-500">
                      <BookOpen size={25} className="mb-3 text-slate-300" />
                      <p className="text-sm">No subjects are assigned to this class yet.</p>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {removing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="remove-subject-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="remove-subject-title" className="text-lg font-extrabold text-[#061D42]">Remove assigned subject?</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Remove <strong>{removing.subject.subject_name}</strong> from this class? The subject itself will not be deleted.
                </p>
              </div>
              <button type="button" onClick={() => setRemoving(null)} aria-label="Cancel removal" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setRemoving(null)} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={confirmRemove} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60">
                {saving && <LoaderCircle size={16} className="animate-spin" />} Remove subject
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
