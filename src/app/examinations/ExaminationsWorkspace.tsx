
"use client";

import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  Clock3,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

type Session = { id: string; session_name: string; is_active: boolean };
type ClassItem = { id: string; class_name: string };
type ExamType = { id: string; exam_type_name: string; description: string | null };
type Subject = { id: string; subject_name: string; subject_code: string | null };

type Examination = {
  id: string;
  exam_name: string;
  exam_type_id: string;
  academic_session_id: string;
  class_id: string;
  start_date: string;
  end_date: string;
  result_date: string;
  exam_status: string;
  class_name: string;
  exam_type_name: string;
  subject_count: number;
};

type ExamSubject = {
  id: string;
  examination_id: string;
  subject_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  total_marks: number;
  passing_marks: number;
  subject: Subject | null;
};

type Options = {
  sessions: Session[];
  active_session_id: string | null;
  exam_types: ExamType[];
  classes: ClassItem[];
  subjects: Subject[];
  class_subject_ids: string[];
};

type ExamForm = {
  exam_name: string;
  exam_type_id: string;
  academic_session_id: string;
  class_id: string;
  start_date: string;
  end_date: string;
  result_date: string;
  exam_status: string;
};

type SubjectForm = {
  subject_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  total_marks: string;
  passing_marks: string;
};

const EXAM_STATUSES = [
  { value: "planned", label: "Planned" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

const emptyExam: ExamForm = {
  exam_name: "",
  exam_type_id: "",
  academic_session_id: "",
  class_id: "",
  start_date: "",
  end_date: "",
  result_date: "",
  exam_status: "planned",
};

const emptySubject: SubjectForm = {
  subject_id: "",
  exam_date: "",
  start_time: "",
  end_time: "",
  total_marks: "",
  passing_marks: "",
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
  });

  const body = await response.json();

  if (!response.ok) {
    throw new Error(body.error || "The request could not be completed.");
  }

  return body as T;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
      {label}
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#061D42] focus:ring-2 focus:ring-blue-100";

export default function ExaminationsWorkspace() {
  const [options, setOptions] = useState<Options>({
    sessions: [],
    active_session_id: null,
    exam_types: [],
    classes: [],
    subjects: [],
    class_subject_ids: [],
  });

  const [sessionId, setSessionId] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Examination[]>([]);
  const [statistics, setStatistics] = useState({
    examinations: 0,
    scheduled_subjects: 0,
    upcoming: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"exams" | "datesheet" | "types">("exams");

  const [examForm, setExamForm] = useState<ExamForm>(emptyExam);
  const [editingExam, setEditingExam] = useState<Examination | null>(null);
  const [showExamForm, setShowExamForm] = useState(false);

  const [selectedExam, setSelectedExam] = useState<Examination | null>(null);
  const [examSubjects, setExamSubjects] = useState<ExamSubject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(false);

  const [subjectForm, setSubjectForm] = useState<SubjectForm>(emptySubject);
  const [editingSubject, setEditingSubject] = useState<ExamSubject | null>(null);
  const [showSubjectForm, setShowSubjectForm] = useState(false);

  const [typeName, setTypeName] = useState("");
  const [typeDescription, setTypeDescription] = useState("");
  const [editingType, setEditingType] = useState<ExamType | null>(null);
  const [typeBusy, setTypeBusy] = useState(false);

  const loadOptions = useCallback(
    async (nextSessionId: string, nextClassId: string) => {
      const query = new URLSearchParams();

      if (nextSessionId) query.set("academic_session_id", nextSessionId);
      if (nextClassId) query.set("class_id", nextClassId);

      const result = await requestJson<Options>(
        `/api/examinations/options?${query}`
      );

      setOptions(result);
      return result;
    },
    []
  );

  const loadRows = useCallback(async () => {
    const query = new URLSearchParams();

    if (sessionId) query.set("academic_session_id", sessionId);
    if (classFilter) query.set("class_id", classFilter);
    if (search.trim()) query.set("q", search.trim());

    const result = await requestJson<{
      examinations: Examination[];
      statistics: typeof statistics;
    }>(`/api/examinations?${query}`);

    setRows(result.examinations);
    setStatistics(result.statistics);
  }, [classFilter, search, sessionId]);

  useEffect(() => {
    let active = true;

    const initialize = async () => {
      setLoading(true);
      setError("");

      try {
        const result = await requestJson<Options>(
          "/api/examinations/options"
        );

        if (!active) return;

        const selected =
          result.active_session_id || result.sessions[0]?.id || "";

        setOptions(result);
        setSessionId(selected);

        setExamForm((current) => ({
          ...current,
          academic_session_id: selected,
        }));

        const query = new URLSearchParams();

        if (selected) query.set("academic_session_id", selected);

        const exams = await requestJson<{
          examinations: Examination[];
          statistics: typeof statistics;
        }>(`/api/examinations?${query}`);

        if (!active) return;

        setRows(exams.examinations);
        setStatistics(exams.statistics);
      } catch (caught) {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to load examination data."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void initialize();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionId) return;

    let active = true;

    const timer = window.setTimeout(() => {
      void loadOptions(sessionId, "").catch((caught: unknown) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to load classes."
          );
        }
      });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadOptions, sessionId]);

  useEffect(() => {
    if (!loading) {
      const timer = window.setTimeout(() => {
        void loadRows().catch((caught: unknown) => {
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to load examinations."
          );
        });
      }, 180);

      return () => window.clearTimeout(timer);
    }
  }, [loadRows, loading]);

  const loadSubjects = useCallback(async (examination: Examination) => {
    setSubjectsLoading(true);
    setError("");

    try {
      const result = await requestJson<{ subjects: ExamSubject[] }>(
        `/api/examinations/${examination.id}/subjects`
      );

      setExamSubjects(result.subjects);
      setSelectedExam(examination);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load the date sheet."
      );
    } finally {
      setSubjectsLoading(false);
    }
  }, []);

  const refresh = async () => {
    setError("");
    setNotice("");

    try {
      await Promise.all([loadOptions(sessionId, ""), loadRows()]);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to refresh examination data."
      );
    }
  };

  const openNewExam = () => {
    setEditingExam(null);

    setExamForm({
      ...emptyExam,
      academic_session_id:
        sessionId || options.active_session_id || "",
      start_date: today(),
      end_date: today(),
      result_date: today(),
      exam_status: "planned",
    });

    setShowExamForm(true);
    setError("");
    setNotice("");
  };

  const openEditExam = async (exam: Examination) => {
    setEditingExam(exam);

    setExamForm({
      exam_name: exam.exam_name,
      exam_type_id: exam.exam_type_id,
      academic_session_id: exam.academic_session_id,
      class_id: exam.class_id,
      start_date: exam.start_date,
      end_date: exam.end_date,
      result_date: exam.result_date,
      exam_status: exam.exam_status,
    });

    setShowExamForm(true);

    try {
      await loadOptions(exam.academic_session_id, "");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load examination options."
      );
    }
  };

  const saveExam = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const url = editingExam
        ? `/api/examinations/${editingExam.id}`
        : "/api/examinations";

      const payload: ExamForm = {
        ...examForm,
        exam_name: examForm.exam_name.trim(),
        exam_status: examForm.exam_status.trim().toLowerCase(),
      };

      await requestJson(url, {
        method: editingExam ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });

      setShowExamForm(false);

      setNotice(
        editingExam
          ? "Examination updated."
          : "Examination created."
      );

      await loadRows();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save the examination."
      );
    } finally {
      setBusy(false);
    }
  };

  const openSubjectForm = async (
    exam: Examination,
    subject?: ExamSubject
  ) => {
    setError("");
    setNotice("");
    setEditingSubject(subject || null);

    setSubjectForm(
      subject
        ? {
            subject_id: subject.subject_id,
            exam_date: subject.exam_date,
            start_time: subject.start_time?.slice(0, 5) || "",
            end_time: subject.end_time?.slice(0, 5) || "",
            total_marks: String(subject.total_marks),
            passing_marks: String(subject.passing_marks),
          }
        : { ...emptySubject, exam_date: exam.start_date }
    );

    setSelectedExam(exam);
    setShowSubjectForm(true);

    try {
      await loadOptions(exam.academic_session_id, exam.class_id);

      const result = await requestJson<{ subjects: ExamSubject[] }>(
        `/api/examinations/${exam.id}/subjects`
      );

      setExamSubjects(result.subjects);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load class subjects."
      );
    }
  };

  const saveSubject = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!selectedExam) return;

    setBusy(true);
    setError("");
    setNotice("");

    const payload = {
      ...subjectForm,
      total_marks: Number(subjectForm.total_marks),
      passing_marks: Number(subjectForm.passing_marks),
    };

    try {
      const url = editingSubject
        ? `/api/examinations/${selectedExam.id}/subjects/${editingSubject.id}`
        : `/api/examinations/${selectedExam.id}/subjects`;

      await requestJson(url, {
        method: editingSubject ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });

      const result = await requestJson<{ subjects: ExamSubject[] }>(
        `/api/examinations/${selectedExam.id}/subjects`
      );

      setExamSubjects(result.subjects);

      await loadRows();

      setNotice(
        editingSubject
          ? "Subject timetable updated."
          : "Subject added to the date sheet."
      );

      setShowSubjectForm(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save the subject timetable."
      );
    } finally {
      setBusy(false);
    }
  };

  const removeSubject = async (subject: ExamSubject) => {
    if (
      !selectedExam ||
      !window.confirm(
        `Remove ${
          subject.subject?.subject_name || "this subject"
        } from this examination?`
      )
    ) {
      return;
    }

    setError("");
    setNotice("");

    try {
      await requestJson(
        `/api/examinations/${selectedExam.id}/subjects/${subject.id}`,
        { method: "DELETE" }
      );

      await loadSubjects(selectedExam);
      await loadRows();

      setNotice("Subject removed from the date sheet.");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to remove the subject."
      );
    }
  };

  const saveType = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setTypeBusy(true);
    setError("");
    setNotice("");

    try {
      await requestJson("/api/examinations/types", {
        method: editingType ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(editingType ? { id: editingType.id } : {}),
          exam_type_name: typeName,
          description: typeDescription || null,
        }),
      });

      setTypeName("");
      setTypeDescription("");
      setEditingType(null);

      await loadOptions(sessionId, "");

      setNotice(
        editingType
          ? "Examination type updated."
          : "Examination type created."
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save examination type."
      );
    } finally {
      setTypeBusy(false);
    }
  };

  const deleteType = async (type: ExamType) => {
    if (
      !window.confirm(
        `Delete the unused type "${type.exam_type_name}"?`
      )
    ) {
      return;
    }

    setError("");
    setNotice("");

    try {
      await requestJson("/api/examinations/types", {
        method: "DELETE",
        body: JSON.stringify({ id: type.id }),
      });

      await loadOptions(sessionId, "");

      setNotice("Examination type deleted.");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to delete examination type."
      );
    }
  };

  const selectedSessionName = useMemo(
    () =>
      options.sessions.find((item) => item.id === sessionId)
        ?.session_name || "All sessions",
    [options.sessions, sessionId]
  );

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-5 text-[#17233B] sm:px-6 lg:px-9">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col justify-between gap-4 rounded-2xl bg-[#061D42] p-5 text-white shadow-lg sm:flex-row sm:items-center sm:p-7">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-300">
              <ClipboardList size={15} />
              Academic workspace
            </div>

            <h1 className="text-2xl font-extrabold sm:text-3xl">
              Examination Management
            </h1>

            <p className="mt-1 text-sm text-blue-100">
              Examinations and date sheets · {selectedSessionName}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void refresh()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10"
            >
              <RefreshCw size={15} />
              Refresh
            </button>

            <button
              onClick={openNewExam}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FFA928] px-4 py-2.5 text-sm font-bold text-[#061D42] hover:bg-orange-300"
            >
              <Plus size={16} />
              New examination
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{error}</span>

            <button
              aria-label="Dismiss error"
              onClick={() => setError("")}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {notice}
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-3">
          {[
            {
              label: "Examinations",
              value: statistics.examinations,
              icon: ClipboardList,
            },
            {
              label: "Scheduled subjects",
              value: statistics.scheduled_subjects,
              icon: BookOpen,
            },
            {
              label: "Upcoming",
              value: statistics.upcoming,
              icon: CalendarDays,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="rounded-lg bg-blue-50 p-3 text-[#061D42]">
                <Icon size={20} />
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>

                <p className="mt-1 text-2xl font-extrabold text-[#061D42]">
                  {loading ? "—" : value}
                </p>
              </div>
            </div>
          ))}
        </section>

        <div className="flex flex-wrap gap-2 border-b border-slate-200">
          {(
            [
              ["exams", "Examinations"],
              ["datesheet", "Timetable / Date Sheet"],
              ["types", "Examination Types"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`border-b-2 px-4 py-3 text-sm font-bold ${
                tab === key
                  ? "border-[#FFA928] text-[#061D42]"
                  : "border-transparent text-slate-500 hover:text-[#061D42]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== "types" && (
          <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <Field label="Academic session">
              <select
                className={inputClass}
                value={sessionId}
                onChange={(event) => {
                  setSessionId(event.target.value);
                  setClassFilter("");
                }}
              >
                <option value="">All sessions</option>

                {options.sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.session_name}
                    {session.is_active ? " · Active" : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Class">
              <select
                className={inputClass}
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
                disabled={!sessionId}
              >
                <option value="">All classes</option>

                {options.classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.class_name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Search examination">
              <span className="relative block">
                <Search
                  size={16}
                  className="absolute left-3 top-3 text-slate-400"
                />

                <input
                  className={`${inputClass} pl-9`}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by examination name"
                />
              </span>
            </Field>
          </section>
        )}

        {tab === "types" ? (
          <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 p-4">
                <h2 className="font-bold text-[#061D42]">
                  Examination types
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Managed in the existing exam_types table.
                </p>
              </div>

              {options.exam_types.length ? (
                options.exam_types.map((type) => (
                  <div
                    key={type.id}
                    className="flex items-center justify-between gap-3 border-b border-slate-100 p-4 last:border-b-0"
                  >
                    <div>
                      <p className="font-bold">{type.exam_type_name}</p>
                      <p className="mt-1 text-sm text-slate-500">
                        {type.description || "No description"}
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        aria-label={`Edit ${type.exam_type_name}`}
                        onClick={() => {
                          setEditingType(type);
                          setTypeName(type.exam_type_name);
                          setTypeDescription(type.description || "");
                        }}
                        className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                      >
                        <Edit3 size={15} />
                      </button>

                      <button
                        aria-label={`Delete ${type.exam_type_name}`}
                        onClick={() => void deleteType(type)}
                        className="rounded-lg border border-red-100 p-2 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="p-5 text-sm text-slate-500">
                  No examination types have been recorded.
                </p>
              )}
            </div>

            <form
              onSubmit={(event) => void saveType(event)}
              className="h-fit space-y-4 rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-bold text-[#061D42]">
                {editingType ? "Edit examination type" : "Add examination type"}
              </h2>

              <Field label="Type name">
                <input
                  className={inputClass}
                  required
                  maxLength={100}
                  value={typeName}
                  onChange={(event) => setTypeName(event.target.value)}
                />
              </Field>

              <Field label="Description">
                <textarea
                  className={`${inputClass} min-h-24`}
                  maxLength={1000}
                  value={typeDescription}
                  onChange={(event) =>
                    setTypeDescription(event.target.value)
                  }
                />
              </Field>

              <div className="flex gap-2">
                <button
                  disabled={typeBusy}
                  className="rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {typeBusy
                    ? "Saving…"
                    : editingType
                      ? "Save changes"
                      : "Add type"}
                </button>

                {editingType && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingType(null);
                      setTypeName("");
                      setTypeDescription("");
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>
        ) : tab === "exams" ? (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div>
                <h2 className="font-bold text-[#061D42]">
                  Examination history
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Class-wide exams; section enrollment is applied when entering results.
                </p>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {rows.length} records
              </span>
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Loading examinations…
              </div>
            ) : rows.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Examination</th>
                      <th className="px-4 py-3">Class / Type</th>
                      <th className="px-4 py-3">Dates</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Subjects</th>
                      <th className="px-4 py-3">Manage</th>
                    </tr>
                  </thead>

                  <tbody>
                    {rows.map((exam) => (
                      <tr
                        key={exam.id}
                        className="border-t border-slate-100 align-top"
                      >
                        <td className="px-4 py-4">
                          <p className="font-bold text-[#061D42]">
                            {exam.exam_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            Results: {exam.result_date}
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          <p>{exam.class_name}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {exam.exam_type_name}
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          <p>{exam.start_date}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            to {exam.end_date}
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#061D42]">
                            {exam.exam_status}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          {exam.subject_count}
                        </td>

                        <td className="px-4 py-4">
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => void openEditExam(exam)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold hover:bg-slate-50"
                            >
                              <Edit3 size={13} />
                              Edit
                            </button>

                            <button
                              onClick={() => {
                                void loadSubjects(exam);
                                setTab("datesheet");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#061D42] px-2.5 py-2 text-xs font-bold text-white hover:bg-blue-900"
                            >
                              <CalendarDays size={13} />
                              Date sheet
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center">
                <ClipboardList
                  className="mx-auto text-slate-300"
                  size={32}
                />

                <p className="mt-3 font-semibold text-slate-700">
                  No examinations found
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  Create an examination or adjust the selected filters.
                </p>
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Timetable / Date Sheet
                </p>

                <h2 className="mt-1 text-lg font-extrabold text-[#061D42]">
                  {selectedExam?.exam_name || "Select an examination"}
                </h2>
              </div>

              <Field label="Examination">
                <select
                  className={`${inputClass} min-w-64`}
                  value={selectedExam?.id || ""}
                  onChange={(event) => {
                    const exam = rows.find(
                      (item) => item.id === event.target.value
                    );

                    if (exam) {
                      void loadSubjects(exam);
                    } else {
                      setSelectedExam(null);
                      setExamSubjects([]);
                    }
                  }}
                >
                  <option value="">Select an examination</option>

                  {rows.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.exam_name} · {item.class_name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {selectedExam && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 p-3 text-sm">
                <div>
                  <span className="font-semibold">
                    {selectedExam.class_name}
                  </span>

                  <span className="mx-2 text-slate-400">·</span>

                  <span>
                    {selectedExam.start_date} — {selectedExam.end_date}
                  </span>

                  <span className="mx-2 text-slate-400">·</span>

                  <span>Result date {selectedExam.result_date}</span>
                </div>

                <button
                  onClick={() => void openSubjectForm(selectedExam)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFA928] px-3 py-2 text-xs font-bold text-[#061D42]"
                >
                  <Plus size={14} />
                  Add subject
                </button>
              </div>
            )}

            {subjectsLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Loading timetable…
              </p>
            ) : selectedExam && examSubjects.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Subject</th>
                      <th className="px-3 py-3">Date</th>
                      <th className="px-3 py-3">Time</th>
                      <th className="px-3 py-3">Marks</th>
                      <th className="px-3 py-3">Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {examSubjects.map((subject) => (
                      <tr
                        key={subject.id}
                        className="border-t border-slate-100"
                      >
                        <td className="px-3 py-3 font-semibold">
                          {subject.subject?.subject_name || "Subject unavailable"}

                          {subject.subject?.subject_code && (
                            <span className="ml-2 text-xs text-slate-500">
                              {subject.subject.subject_code}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3">{subject.exam_date}</td>

                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-1">
                            <Clock3 size={13} />
                            {subject.start_time?.slice(0, 5)} – {subject.end_time?.slice(0, 5)}
                          </span>
                        </td>

                        <td className="px-3 py-3">
                          {subject.total_marks} total · {subject.passing_marks} to pass
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex gap-2">
                            <button
                              onClick={() =>
                                void openSubjectForm(selectedExam, subject)
                              }
                              aria-label={`Edit ${subject.subject?.subject_name || "subject"}`}
                              className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50"
                            >
                              <Edit3 size={14} />
                            </button>

                            <button
                              onClick={() => void removeSubject(subject)}
                              aria-label={`Remove ${subject.subject?.subject_name || "subject"}`}
                              className="rounded-lg border border-red-100 p-2 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : selectedExam ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No subjects have been scheduled for this examination.
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-slate-500">
                Choose an examination to view or manage its date sheet.
              </div>
            )}
          </section>
        )}

        {showExamForm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="exam-form-title"
          >
            <form
              onSubmit={(event) => void saveExam(event)}
              className="max-h-[95vh] w-full max-w-3xl space-y-5 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2
                    id="exam-form-title"
                    className="text-xl font-extrabold text-[#061D42]"
                  >
                    {editingExam ? "Edit examination" : "Create examination"}
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    The examination belongs to a class. Results can be filtered by its actual sections.
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Close form"
                  onClick={() => setShowExamForm(false)}
                  className="rounded-lg p-2 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Examination name">
                  <input
                    required
                    maxLength={160}
                    className={inputClass}
                    value={examForm.exam_name}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        exam_name: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Examination type">
                  <select
                    required
                    className={inputClass}
                    value={examForm.exam_type_id}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        exam_type_id: event.target.value,
                      })
                    }
                  >
                    <option value="">Select type</option>

                    {options.exam_types.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.exam_type_name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Academic session">
                  <select
                    required
                    className={inputClass}
                    value={examForm.academic_session_id}
                    onChange={(event) => {
                      const next = event.target.value;

                      setExamForm({
                        ...examForm,
                        academic_session_id: next,
                        class_id: "",
                      });

                      void loadOptions(next, "").catch(
                        (caught: unknown) =>
                          setError(
                            caught instanceof Error
                              ? caught.message
                              : "Unable to load classes."
                          )
                      );
                    }}
                  >
                    <option value="">Select session</option>

                    {options.sessions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.session_name}
                        {item.is_active ? " · Active" : ""}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Class">
                  <select
                    required
                    className={inputClass}
                    value={examForm.class_id}
                    disabled={!examForm.academic_session_id}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        class_id: event.target.value,
                      })
                    }
                  >
                    <option value="">Select class</option>

                    {options.classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.class_name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Start date">
                  <input
                    required
                    type="date"
                    className={inputClass}
                    value={examForm.start_date}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        start_date: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="End date">
                  <input
                    required
                    type="date"
                    min={examForm.start_date}
                    className={inputClass}
                    value={examForm.end_date}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        end_date: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Result date">
                  <input
                    required
                    type="date"
                    className={inputClass}
                    value={examForm.result_date}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        result_date: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Examination status">
                  <select
                    required
                    className={inputClass}
                    value={examForm.exam_status}
                    onChange={(event) =>
                      setExamForm({
                        ...examForm,
                        exam_status: event.target.value,
                      })
                    }
                  >
                    {EXAM_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowExamForm(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold"
                >
                  Cancel
                </button>

                <button
                  disabled={busy || !options.exam_types.length}
                  className="rounded-lg bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {busy
                    ? "Saving…"
                    : editingExam
                      ? "Save examination"
                      : "Create examination"}
                </button>
              </div>
            </form>
          </div>
        )}

        {showSubjectForm && selectedExam && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="subject-form-title"
          >
            <form
              onSubmit={(event) => void saveSubject(event)}
              className="w-full max-w-xl space-y-5 rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2
                    id="subject-form-title"
                    className="text-xl font-extrabold text-[#061D42]"
                  >
                    {editingSubject
                      ? "Edit date sheet subject"
                      : "Add date sheet subject"}
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    {selectedExam.exam_name} · {selectedExam.class_name}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSubjectForm(false)}
                  aria-label="Close form"
                  className="rounded-lg p-2 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Subject">
                  <select
                    required
                    className={`${inputClass} sm:col-span-2`}
                    value={subjectForm.subject_id}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        subject_id: event.target.value,
                      })
                    }
                  >
                    <option value="">Select allocated subject</option>

                    {options.subjects
                      .filter(
                        (item) =>
                          options.class_subject_ids.includes(item.id) ||
                          item.id === editingSubject?.subject_id
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.subject_name}
                          {item.subject_code
                            ? ` · ${item.subject_code}`
                            : ""}
                        </option>
                      ))}
                  </select>
                </Field>

                <Field label="Exam date">
                  <input
                    required
                    type="date"
                    min={selectedExam.start_date}
                    max={selectedExam.end_date}
                    className={inputClass}
                    value={subjectForm.exam_date}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        exam_date: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Start time">
                  <input
                    required
                    type="time"
                    className={inputClass}
                    value={subjectForm.start_time}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        start_time: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="End time">
                  <input
                    required
                    type="time"
                    className={inputClass}
                    value={subjectForm.end_time}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        end_time: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Total marks">
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="any"
                    className={inputClass}
                    value={subjectForm.total_marks}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        total_marks: event.target.value,
                      })
                    }
                  />
                </Field>

                <Field label="Passing marks">
                  <input
                    required
                    type="number"
                    min="0"
                    step="any"
                    className={inputClass}
                    value={subjectForm.passing_marks}
                    onChange={(event) =>
                      setSubjectForm({
                        ...subjectForm,
                        passing_marks: event.target.value,
                      })
                    }
                  />
                </Field>
              </div>

              {!options.class_subject_ids.length && (
                <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                  No subject allocations were found for this class and session.
                  Assign subjects under Class-Subject Allocation first.
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowSubjectForm(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold"
                >
                  Cancel
                </button>

                <button
                  disabled={busy || !options.class_subject_ids.length}
                  className="rounded-lg bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {busy
                    ? "Saving…"
                    : editingSubject
                      ? "Save changes"
                      : "Add subject"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
