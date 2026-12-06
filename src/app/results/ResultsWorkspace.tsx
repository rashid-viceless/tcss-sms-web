"use client";

import {
  AlertTriangle,
  Award,
  BookOpen,
  Clock3,
  Edit3,
  History,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Session = { id: string; session_name: string; is_active: boolean };
type Subject = { id: string; subject_name: string; subject_code: string | null };
type ExamSubject = {
  id: string;
  subject_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  total_marks: number;
  passing_marks: number;
  subject: Subject | null;
};
type Examination = {
  id: string;
  exam_name: string;
  academic_session_id: string;
  class_id: string;
  start_date: string;
  end_date: string;
  result_date: string;
  exam_status: string;
};
type ExamOption = Examination & { class_name: string; exam_type_name: string; subject_count: number };
type StudentResult = {
  student_id: string;
  student_name: string;
  admission_number: string;
  photo_url: string | null;
  roll_number: string;
  section_name: string;
  duplicate_enrollment: boolean;
  completed_subjects: number;
  total_subjects: number;
  obtained_marks: number;
  total_marks: number;
  percentage: number | null;
  overall_status: "Pass" | "Fail" | "Pending";
  grade: string | null;
};
type ResultRow = {
  id: string;
  exam_subject_id: string;
  student_id: string;
  obtained_marks: number | string | null;
  is_absent: boolean;
  remarks: string | null;
  created_at: string;
  duplicate: boolean;
};
type ResultPayload = {
  examination: Examination;
  grading_policy: { id: string; policy_name: string } | null;
  grading_policy_schema_ready: boolean;
  exam_subjects: ExamSubject[];
  students: StudentResult[];
  results: ResultRow[];
  summary: {
    students: number;
    results_entered: number;
    complete_results: number;
    average_percentage: number | null;
  };
};
type Draft = { obtained_marks: string; is_absent: boolean; remarks: string };
type GradeBand = {
  id: string;
  grading_policy_id: string;
  grade_label: string;
  min_percentage: number;
  max_percentage: number;
  is_passing: boolean;
  sort_order: number;
};
type ResultHistory = {
  id: string;
  operation: "INSERT" | "UPDATE";
  previous_obtained_marks: number | null;
  new_obtained_marks: number | null;
  previous_is_absent: boolean | null;
  new_is_absent: boolean;
  previous_remarks: string | null;
  new_remarks: string | null;
  changed_by: string | null;
  changed_at: string;
};
type BandDraft = {
  grade_label: string;
  min_percentage: string;
  max_percentage: string;
  is_passing: boolean;
  sort_order: string;
};
const emptyBand: BandDraft = {
  grade_label: "",
  min_percentage: "",
  max_percentage: "",
  is_passing: true,
  sort_order: "1",
};

function makeDrafts(data: ResultPayload, subjectId: string): Record<string, Draft> {
  const drafts: Record<string, Draft> = {};
  for (const student of data.students) {
    const saved = data.results.find(
      (item) => item.student_id === student.student_id && item.exam_subject_id === subjectId
    );
    drafts[student.student_id] = {
      obtained_marks:
        saved?.obtained_marks === null || saved?.obtained_marks === undefined
          ? ""
          : String(saved.obtained_marks),
      is_absent: saved?.is_absent || false,
      remarks: saved?.remarks || "",
    };
  }
  return drafts;
}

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
  if (!response.ok && response.status !== 207) {
    throw new Error(body.error || "The request could not be completed.");
  }
  return body as T;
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

export default function ResultsWorkspace() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [examId, setExamId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [sections, setSections] = useState<{ id: string; section_name: string }[]>([]);
  const [data, setData] = useState<ResultPayload | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const subjectIdRef = useRef("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [tab, setTab] = useState<"marks" | "performance" | "grading">("marks");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [printStudent, setPrintStudent] = useState<string | null>(null);
  const [gradingSchemaReady, setGradingSchemaReady] = useState<boolean | null>(null);
  const [gradingPolicy, setGradingPolicy] = useState<{ id: string; policy_name: string } | null>(null);
  const [gradeBands, setGradeBands] = useState<GradeBand[]>([]);
  const [policyName, setPolicyName] = useState("");
  const [gradeBusy, setGradeBusy] = useState(false);
  const [bandDraft, setBandDraft] = useState<BandDraft>(emptyBand);
  const [editingBand, setEditingBand] = useState<GradeBand | null>(null);
  const [historyRows, setHistoryRows] = useState<ResultHistory[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyStudent, setHistoryStudent] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState("");

  const loadResultData = useCallback(async (nextExamId: string, nextSectionId: string) => {
    if (!sessionId || !nextExamId) {
      setData(null);
      setSections([]);
      setSubjectId("");
      return;
    }
    const exam = exams.find((item) => item.id === nextExamId);
    if (!exam) return;
    setLoading(true);
    setError("");
    try {
      const optionsQuery = new URLSearchParams({
        academic_session_id: sessionId,
        class_id: exam.class_id,
      });
      const resultOptions = await requestJson<{
        sections: { id: string; class_id: string; section_name: string }[];
      }>(`/api/examinations/options?${optionsQuery}`);
      setSections(resultOptions.sections);
      if (nextSectionId && !resultOptions.sections.some((section) => section.id === nextSectionId)) {
        setSectionId("");
        nextSectionId = "";
      }

      const params = new URLSearchParams({
        academic_session_id: sessionId,
        examination_id: nextExamId,
      });
      if (nextSectionId) params.set("section_id", nextSectionId);
      const result = await requestJson<ResultPayload>(`/api/results?${params}`);
      setData(result);
      const currentSubjectId = result.exam_subjects.some(
        (subject) => subject.id === subjectIdRef.current
      )
        ? subjectIdRef.current
        : result.exam_subjects[0]?.id || "";
      subjectIdRef.current = currentSubjectId;
      setSubjectId(currentSubjectId);
      setDrafts(makeDrafts(result, currentSubjectId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load examination results.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [exams, sessionId]);

  const loadGradingPolicy = async (nextSessionId: string) => {
    if (!nextSessionId) return;
    setGradeBusy(true);
    setError("");
    try {
      const result = await requestJson<{
        schema_ready: boolean;
        policy: { id: string; policy_name: string } | null;
        bands: GradeBand[];
      }>(`/api/results/grading-policy?academic_session_id=${encodeURIComponent(nextSessionId)}`);
      setGradingSchemaReady(result.schema_ready);
      setGradingPolicy(result.policy);
      setPolicyName(result.policy?.policy_name || "");
      setGradeBands(result.bands);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load the grading policy.");
    } finally {
      setGradeBusy(false);
    }
  };

  const saveGradingPolicy = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sessionId) return;
    setGradeBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ policy: { id: string; policy_name: string } }>(
        "/api/results/grading-policy",
        {
          method: gradingPolicy ? "PATCH" : "POST",
          body: JSON.stringify(
            gradingPolicy
              ? { id: gradingPolicy.id, policy_name: policyName }
              : { academic_session_id: sessionId, policy_name: policyName }
          ),
        }
      );
      setGradingPolicy(result.policy);
      setPolicyName(result.policy.policy_name);
      setNotice(gradingPolicy ? "Grading policy updated." : "Grading policy created.");
      if (examId) await loadResultData(examId, sectionId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save the grading policy.");
    } finally {
      setGradeBusy(false);
    }
  };

  const saveGradeBand = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!gradingPolicy) return;
    setGradeBusy(true);
    setError("");
    setNotice("");
    try {
      await requestJson("/api/results/grading-policy/bands", {
        method: editingBand ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(editingBand ? { id: editingBand.id } : {}),
          grading_policy_id: gradingPolicy.id,
          grade_label: bandDraft.grade_label,
          min_percentage: Number(bandDraft.min_percentage),
          max_percentage: Number(bandDraft.max_percentage),
          is_passing: bandDraft.is_passing,
          sort_order: Number(bandDraft.sort_order),
        }),
      });
      setBandDraft({ ...emptyBand, sort_order: String(gradeBands.length + 1) });
      setEditingBand(null);
      await loadGradingPolicy(sessionId);
      if (examId) await loadResultData(examId, sectionId);
      setNotice(editingBand ? "Grade band updated." : "Grade band added.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save the grade band.");
    } finally {
      setGradeBusy(false);
    }
  };

  const deleteGradeBand = async (band: GradeBand) => {
    if (!window.confirm(`Delete the "${band.grade_label}" grade band?`)) return;
    setGradeBusy(true);
    setError("");
    try {
      await requestJson("/api/results/grading-policy/bands", {
        method: "DELETE",
        body: JSON.stringify({ id: band.id }),
      });
      await loadGradingPolicy(sessionId);
      if (examId) await loadResultData(examId, sectionId);
      setNotice("Grade band deleted.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete the grade band.");
    } finally {
      setGradeBusy(false);
    }
  };

  const loadHistory = async (resultId: string) => {
    setHistoryLoading(true);
    setError("");
    try {
      const result = await requestJson<{ history: ResultHistory[] }>(
        `/api/results/history?exam_result_id=${encodeURIComponent(resultId)}`
      );
      setHistoryRows(result.history);
      setHistoryError("");
    } catch (caught) {
      setHistoryRows([]);
      setHistoryError(caught instanceof Error ? caught.message : "Unable to load result history.");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        const result = await requestJson<{
          sessions: Session[];
          active_session_id: string | null;
        }>("/api/examinations/options");
        if (!active) return;
        setSessions(result.sessions);
        const selected = result.active_session_id || result.sessions[0]?.id || "";
        setSessionId(selected);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load result options.");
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
    requestJson<{ examinations: ExamOption[] }>(
      `/api/examinations?academic_session_id=${encodeURIComponent(sessionId)}`
    ).then((examResult) => {
      if (!active) return;
      setExams(examResult.examinations);
      setExamId((current) =>
        examResult.examinations.some((item) => item.id === current) ? current : ""
      );
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : "Unable to load examinations.");
    });
    return () => {
      active = false;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!examId) return;
    const timer = window.setTimeout(() => void loadResultData(examId, sectionId), 0);
    return () => window.clearTimeout(timer);
  }, [examId, sectionId, loadResultData]);

  const currentSubject = useMemo(
    () => data?.exam_subjects.find((item) => item.id === subjectId) || null,
    [data?.exam_subjects, subjectId]
  );

  const visibleStudents = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return data?.students || [];
    return (data?.students || []).filter((student) =>
      `${student.student_name} ${student.admission_number} ${student.roll_number}`
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [data?.students, search]);

  const saveResults = async () => {
    if (!data || !currentSubject) return;
    const entries = data.students.flatMap((student) => {
      const draft = drafts[student.student_id];
      if (!draft || (!draft.is_absent && !draft.obtained_marks.trim())) return [];
      const marks = Number(draft.obtained_marks);
      if (!draft.is_absent && (!Number.isFinite(marks) || marks < 0 || marks > Number(currentSubject.total_marks))) {
        return [];
      }
      return [{
        student_id: student.student_id,
        obtained_marks: draft.is_absent ? null : marks,
        is_absent: draft.is_absent,
        remarks: draft.remarks.trim() || null,
      }];
    });
    if (!entries.length) {
      setError("Enter marks, mark a student absent, or add a remark before saving.");
      return;
    }
    const invalidCount = data.students.filter((student) => {
      const draft = drafts[student.student_id];
      if (!draft || draft.is_absent) return false;
      if (!draft.obtained_marks.trim()) return draft.remarks.trim().length > 0;
      const marks = Number(draft.obtained_marks);
      return !Number.isFinite(marks) || marks < 0 || marks > Number(currentSubject.total_marks);
    }).length;
    if (invalidCount) {
      setError(`Correct ${invalidCount} result row(s). Enter marks (0–${currentSubject.total_marks}) or mark the student absent.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    let saved = 0;
    const problems: string[] = [];
    try {
      for (let offset = 0; offset < entries.length; offset += 500) {
        const result = await requestJson<{ saved_count: number; issues: string[] }>(
          "/api/results/entry",
          {
            method: "POST",
            body: JSON.stringify({
              examination_id: data.examination.id,
              exam_subject_id: currentSubject.id,
              section_id: sectionId || null,
              results: entries.slice(offset, offset + 500),
            }),
          }
        );
        saved += result.saved_count;
        problems.push(...result.issues);
      }
      await loadResultData(examId, sectionId);
      if (problems.length) {
        setError(`${saved} result(s) saved; ${problems.length} could not be saved. ${problems.slice(0, 3).join("; ")}`);
      } else {
        setNotice(`${saved} result(s) saved for ${currentSubject.subject?.subject_name || "the selected subject"}.`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? `${saved} result(s) were saved before the error: ${caught.message}` : `${saved} result(s) were saved before an unexpected error.`);
    } finally {
      setBusy(false);
    }
  };

  const printResult = (studentId: string | null) => {
    setPrintStudent(studentId);
    window.setTimeout(() => window.print(), 50);
  };

  const studentForPrint = printStudent
    ? data?.students.find((student) => student.student_id === printStudent) || null
    : null;

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-5 text-[#17233B] sm:px-6 lg:px-9">
      <div className="mx-auto max-w-7xl space-y-6 print:hidden">
        <header className="flex flex-col justify-between gap-4 rounded-2xl bg-[#061D42] p-5 text-white shadow-lg sm:flex-row sm:items-center sm:p-7">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-300"><Award size={15} /> Academic workspace</div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">Results Management</h1>
            <p className="mt-1 text-sm text-blue-100">Enter marks, review performance and print student result cards.</p>
          </div>
          <div className="flex flex-wrap gap-2 self-start">
            <Link href="/results/design-studio" className="inline-flex items-center gap-2 rounded-lg bg-[#FFA928] px-3 py-2 text-sm font-bold text-[#061D42] hover:bg-orange-300">Result Card Design Studio</Link>
            <button onClick={() => examId && void loadResultData(examId, sectionId)} disabled={!examId || loading} className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50"><RefreshCw size={15} /> Refresh</button>
          </div>
        </header>

        {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Enrolled students", data?.summary.students ?? 0],
            ["Result entries", data?.summary.results_entered ?? 0],
            ["Complete results", data?.summary.complete_results ?? 0],
            ["Avg. recorded marks", data?.summary.average_percentage === null || data?.summary.average_percentage === undefined ? "—" : `${data.summary.average_percentage.toFixed(1)}%`],
          ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-extrabold text-[#061D42]">{loading ? "—" : value}</p></div>)}
        </section>
        {data && <section className={`rounded-xl border p-4 text-sm ${data.grading_policy_schema_ready && data.grading_policy ? "border-blue-200 bg-blue-50 text-blue-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          <p className="flex items-center gap-2 font-bold"><AlertTriangle size={16} />{!data.grading_policy_schema_ready ? "Grading policy schema pending" : data.grading_policy ? `Configured grading policy: ${data.grading_policy.policy_name}` : "No grading policy configured for this session"}</p>
          <p className="mt-1 text-xs leading-5">{data.grading_policy_schema_ready && data.grading_policy ? "A complete result receives a grade by overall percentage; overall pass also requires passing every subject." : "Pass/fail currently uses each exam subject’s stored passing marks. No grade is inferred or assumed."}</p>
        </section>}

        <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Academic session">
            <select className={inputClass} value={sessionId} onChange={(event) => { const next = event.target.value; setSessionId(next); setExamId(""); setSectionId(""); setData(null); setSections([]); subjectIdRef.current = ""; setSubjectId(""); setGradingPolicy(null); setGradeBands([]); setGradingSchemaReady(null); if (tab === "grading") void loadGradingPolicy(next); }}><option value="">Select session</option>{sessions.map((session) => <option key={session.id} value={session.id}>{session.session_name}{session.is_active ? " · Active" : ""}</option>)}</select>
          </Field>
          <Field label="Examination">
            <select className={inputClass} disabled={!sessionId} value={examId} onChange={(event) => { setExamId(event.target.value); setSectionId(""); if (!event.target.value) { setData(null); setSections([]); subjectIdRef.current = ""; setSubjectId(""); } }}><option value="">Select examination</option>{exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.exam_name} · {exam.class_name}</option>)}</select>
          </Field>
          <Field label="Examination class">
            <input className={`${inputClass} bg-slate-50`} readOnly value={exams.find((exam) => exam.id === examId)?.class_name || ""} aria-label="Class selected by examination" />
          </Field>
          <Field label="Section">
            <select className={inputClass} disabled={!examId || !sections.length} value={sectionId} onChange={(event) => setSectionId(event.target.value)}><option value="">All sections</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.section_name}</option>)}</select>
          </Field>
        </section>

        {data && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div><h2 className="font-extrabold text-[#061D42]">{data.examination.exam_name}</h2><p className="mt-1 text-xs text-slate-500">{exams.find((item) => item.id === examId)?.class_name || ""} · {data.examination.start_date} — {data.examination.end_date} · Results {data.examination.result_date}</p></div>
        </div>}

        <div className="flex flex-wrap gap-2 border-b border-slate-200">
          <button onClick={() => setTab("marks")} disabled={!data} className={`border-b-2 px-4 py-3 text-sm font-bold disabled:opacity-40 ${tab === "marks" ? "border-[#FFA928] text-[#061D42]" : "border-transparent text-slate-500"}`}>Marks entry</button>
          <button onClick={() => setTab("performance")} disabled={!data} className={`border-b-2 px-4 py-3 text-sm font-bold disabled:opacity-40 ${tab === "performance" ? "border-[#FFA928] text-[#061D42]" : "border-transparent text-slate-500"}`}>Performance</button>
          <button onClick={() => { setTab("grading"); void loadGradingPolicy(sessionId); }} disabled={!sessionId} className={`border-b-2 px-4 py-3 text-sm font-bold disabled:opacity-40 ${tab === "grading" ? "border-[#FFA928] text-[#061D42]" : "border-transparent text-slate-500"}`}>Grading policy</button>
        </div>

        {tab === "grading" ? (
          <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
            <div><h2 className="text-lg font-extrabold text-[#061D42]">Configurable grade bands</h2><p className="mt-1 text-sm text-slate-500">Bands are specific to the selected academic session. A complete student result is graded by overall percentage; a student also must pass each subject to pass overall.</p></div>
            {gradingSchemaReady === false ? <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p className="font-bold">Grading schema is not installed</p><p className="mt-1">The approved migration draft must be reviewed and applied by your database administrator before policies can be configured. This app has not applied it.</p></div> : gradeBusy && gradingSchemaReady === null ? <p className="py-8 text-center text-sm text-slate-500">Checking grading schema…</p> : (
              <>
                <form onSubmit={(event) => void saveGradingPolicy(event)} className="flex flex-col gap-3 rounded-lg bg-slate-50 p-4 sm:flex-row sm:items-end">
                  <Field label="Policy name"><input required maxLength={120} className={inputClass} value={policyName} onChange={(event) => setPolicyName(event.target.value)} placeholder="For example, Session grading policy" /></Field>
                  <button disabled={gradeBusy || !sessionId} className="rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{gradeBusy ? "Saving…" : gradingPolicy ? "Save policy name" : "Create session policy"}</button>
                </form>
                {gradingPolicy ? <>
                  <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>Grade bands are configured explicitly by an administrator. Overlapping ranges are rejected; gaps remain ungraded.</span></div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Order</th><th className="px-3 py-3">Grade</th><th className="px-3 py-3">Percentage range</th><th className="px-3 py-3">Outcome</th><th className="px-3 py-3">Actions</th></tr></thead>
                      <tbody>{gradeBands.map((band) => <tr key={band.id} className="border-t border-slate-100">
                        <td className="px-3 py-3">{band.sort_order}</td><td className="px-3 py-3 font-bold">{band.grade_label}</td><td className="px-3 py-3">{Number(band.min_percentage).toFixed(2)}% – {Number(band.max_percentage).toFixed(2)}%</td><td className="px-3 py-3">{band.is_passing ? "Pass" : "Fail"}</td>
                        <td className="px-3 py-3"><div className="flex gap-2"><button aria-label={`Edit ${band.grade_label}`} onClick={() => { setEditingBand(band); setBandDraft({ grade_label: band.grade_label, min_percentage: String(band.min_percentage), max_percentage: String(band.max_percentage), is_passing: band.is_passing, sort_order: String(band.sort_order) }); }} className="rounded-lg border border-slate-200 p-2"><Edit3 size={14} /></button><button aria-label={`Delete ${band.grade_label}`} onClick={() => void deleteGradeBand(band)} disabled={gradeBusy} className="rounded-lg border border-red-100 p-2 text-red-600 disabled:opacity-50"><Trash2 size={14} /></button></div></td>
                      </tr>)}</tbody>
                    </table>
                    {!gradeBands.length && <p className="p-5 text-sm text-slate-500">No grade bands are configured yet.</p>}
                  </div>
                  <form onSubmit={(event) => void saveGradeBand(event)} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-6">
                    <Field label="Grade label"><input required maxLength={40} className={inputClass} value={bandDraft.grade_label} onChange={(event) => setBandDraft({ ...bandDraft, grade_label: event.target.value })} /></Field>
                    <Field label="Minimum %"><input required type="number" min="0" max="100" step="0.01" className={inputClass} value={bandDraft.min_percentage} onChange={(event) => setBandDraft({ ...bandDraft, min_percentage: event.target.value })} /></Field>
                    <Field label="Maximum %"><input required type="number" min="0" max="100" step="0.01" className={inputClass} value={bandDraft.max_percentage} onChange={(event) => setBandDraft({ ...bandDraft, max_percentage: event.target.value })} /></Field>
                    <Field label="Display order"><input required type="number" min="1" step="1" className={inputClass} value={bandDraft.sort_order} onChange={(event) => setBandDraft({ ...bandDraft, sort_order: event.target.value })} /></Field>
                    <label className="flex items-center gap-2 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold"><input type="checkbox" checked={bandDraft.is_passing} onChange={(event) => setBandDraft({ ...bandDraft, is_passing: event.target.checked })} /> Passing grade</label>
                    <div className="flex items-end gap-2"><button disabled={gradeBusy} className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFA928] px-3 py-2.5 text-sm font-bold text-[#061D42] disabled:opacity-50"><Plus size={15} />{editingBand ? "Update" : "Add band"}</button>{editingBand && <button type="button" onClick={() => { setEditingBand(null); setBandDraft({ ...emptyBand, sort_order: String(gradeBands.length + 1) }); }} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm">Cancel</button>}</div>
                  </form>
                </> : gradingSchemaReady && <p className="text-sm text-slate-500">Create the session policy to add grade bands.</p>}
              </>
            )}
          </section>
        ) : loading ? <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">Loading student enrollments and results…</div> : !examId ? <div className="rounded-xl border border-slate-200 bg-white p-12 text-center"><BookOpen className="mx-auto text-slate-300" size={34} /><p className="mt-3 font-semibold text-slate-700">Select an examination</p><p className="mt-1 text-sm text-slate-500">Choose an academic session and examination to load the real student roster.</p></div> : data && !data.exam_subjects.length ? <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">This examination has no subjects yet. Add its subject timetable before entering results.</div> : data && tab === "marks" && currentSubject ? (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div><h2 className="font-bold text-[#061D42]">Enter subject results</h2><p className="mt-1 text-xs text-slate-500">{currentSubject.subject?.subject_name} · {currentSubject.total_marks} total · {currentSubject.passing_marks} to pass</p></div>
              <div className="flex flex-wrap items-center gap-2">
                <Field label="Subject"><select className={`${inputClass} min-w-48`} value={subjectId} onChange={(event) => { subjectIdRef.current = event.target.value; setSubjectId(event.target.value); setDrafts(makeDrafts(data, event.target.value)); }}>{data.exam_subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.subject?.subject_name || "Subject unavailable"}</option>)}</select></Field>
                <Field label="Find student"><span className="relative block"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className={`${inputClass} min-w-48 pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, roll or admission no." /></span></Field>
                <button onClick={() => void saveResults()} disabled={busy || !data.students.length} className="inline-flex items-center gap-2 self-end rounded-lg bg-[#FFA928] px-4 py-2.5 text-sm font-extrabold text-[#061D42] disabled:opacity-50"><Save size={16} /> {busy ? "Saving…" : "Save results"}</button>
              </div>
            </div>
            {data.students.length ? <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Roll / Student</th><th className="px-3 py-3">Admission no.</th><th className="px-3 py-3">Marks / absent</th><th className="px-3 py-3">Remarks</th><th className="px-3 py-3">Current outcome</th><th className="px-3 py-3">History</th></tr></thead>
                <tbody>{visibleStudents.map((student) => {
                  const draft = drafts[student.student_id] || { obtained_marks: "", is_absent: false, remarks: "" };
                  const saved = data.results.find((item) => item.student_id === student.student_id && item.exam_subject_id === subjectId);
                  const marks = Number(draft.obtained_marks);
                  const hasMarks = draft.obtained_marks.trim() !== "";
                  const outcome = draft.is_absent ? "Absent · Fail" : hasMarks ? (marks >= Number(currentSubject.passing_marks) ? "Pass" : "Fail") : "Not entered";
                  return <tr key={student.student_id} className="border-t border-slate-100 align-middle">
                    <td className="px-3 py-3"><p className="font-bold text-[#061D42]">{student.roll_number || "No roll number"} · {student.student_name}</p><p className="mt-1 text-xs text-slate-500">{student.section_name || "No section"}{student.duplicate_enrollment ? " · Duplicate enrollment" : ""}</p></td>
                    <td className="px-3 py-3 text-slate-600">{student.admission_number || "—"}</td>
                    <td className="px-3 py-3"><div className="flex items-center gap-2">
                      <input aria-label={`Obtained marks for ${student.student_name}`} type="number" min="0" max={currentSubject.total_marks} step="any" disabled={draft.is_absent} className="w-24 rounded-lg border border-slate-200 px-2.5 py-2 disabled:bg-slate-100" value={draft.is_absent ? "" : draft.obtained_marks} onChange={(event) => setDrafts((current) => ({ ...current, [student.student_id]: { ...draft, obtained_marks: event.target.value } }))} placeholder="Marks" />
                      <span className="text-xs text-slate-500">/ {currentSubject.total_marks}</span>
                      <label className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold"><input type="checkbox" checked={draft.is_absent} onChange={(event) => setDrafts((current) => ({ ...current, [student.student_id]: { ...draft, is_absent: event.target.checked, obtained_marks: event.target.checked ? "" : draft.obtained_marks } }))} />Absent</label>
                    </div></td>
                    <td className="px-3 py-3"><input aria-label={`Remarks for ${student.student_name}`} maxLength={1000} className="w-48 rounded-lg border border-slate-200 px-2.5 py-2" value={draft.remarks} onChange={(event) => setDrafts((current) => ({ ...current, [student.student_id]: { ...draft, remarks: event.target.value } }))} placeholder="Optional remark" /></td>
                    <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${outcome === "Pass" ? "bg-emerald-50 text-emerald-700" : outcome.includes("Fail") ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500"}`}>{saved?.duplicate ? "Duplicate stored result" : outcome}</span></td>
                    <td className="px-3 py-3">{saved && <button onClick={() => { setHistoryStudent(student.student_name); setHistoryRows(null); void loadHistory(saved.id); }} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold hover:bg-slate-50"><History size={13} /> History</button>}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div> : <div className="p-10 text-center text-sm text-slate-500">No enrolled students found for this section.</div>}
            <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-500">Roll numbers are loaded from student_enrollments. Existing result rows are edited; new students are inserted. New and updated result values are captured in history after the approved migration is applied.</div>
          </section>
        ) : data && tab === "performance" ? (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div><h2 className="font-bold text-[#061D42]">Class-wise performance</h2><p className="mt-1 text-xs text-slate-500">Overall pass/fail is shown only when every exam subject has a result.</p></div>
              <button onClick={() => printResult(null)} className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-3 py-2 text-sm font-bold text-white"><Printer size={15} /> Print result sheet</button>
            </div>
            {data.students.length ? <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Roll / Student</th><th className="px-4 py-3">Subjects entered</th><th className="px-4 py-3">Obtained / total</th><th className="px-4 py-3">Percentage</th><th className="px-4 py-3">Grade</th><th className="px-4 py-3">Overall</th><th className="px-4 py-3">Result card</th></tr></thead>
              <tbody>{visibleStudents.map((student) => <tr key={student.student_id} className="border-t border-slate-100">
                <td className="px-4 py-3"><p className="font-bold">{student.roll_number || "No roll number"} · {student.student_name}</p><p className="text-xs text-slate-500">{student.section_name}</p></td>
                <td className="px-4 py-3">{student.completed_subjects} / {student.total_subjects}</td>
                <td className="px-4 py-3">{student.obtained_marks} / {student.total_marks || "—"}</td>
                <td className="px-4 py-3">{student.percentage === null ? "—" : `${student.percentage.toFixed(2)}%`}</td>
                <td className="px-4 py-3 font-bold">{student.grade || "—"}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${student.overall_status === "Pass" ? "bg-emerald-50 text-emerald-700" : student.overall_status === "Fail" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{student.overall_status}</span>{student.duplicate_enrollment && <p className="mt-1 text-[10px] text-red-600">Resolve duplicate enrollment</p>}</td>
                <td className="px-4 py-3"><button onClick={() => printResult(student.student_id)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold hover:bg-slate-50"><Printer size={13} /> Print</button></td>
              </tr>)}</tbody>
            </table></div> : <p className="p-10 text-center text-sm text-slate-500">No students are enrolled in this examination class.</p>}
            <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-500">A result is complete only when there is one result for every subject. An absent student fails that subject. Grade bands follow the selected session policy when one is configured.</div>
          </section>
        ) : null}
      </div>

      {historyStudent && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-3 print:hidden" role="dialog" aria-modal="true" aria-labelledby="result-history-title">
        <section className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><h2 id="result-history-title" className="font-extrabold text-[#061D42]">Result change history</h2><p className="mt-1 text-sm text-slate-500">{historyStudent}</p></div><button onClick={() => setHistoryStudent(null)} aria-label="Close result history" className="rounded-lg p-2 hover:bg-slate-100"><X size={17} /></button></div>
          {historyLoading ? <p className="p-8 text-center text-sm text-slate-500">Loading history…</p> : historyError ? <p role="alert" className="m-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{historyError}</p> : historyRows?.length ? <div className="divide-y divide-slate-100">{historyRows.map((entry) => <article key={entry.id} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-2 font-bold text-[#061D42]"><Clock3 size={15} />{entry.operation === "INSERT" ? "Result entered" : "Result updated"}</p><time className="text-xs text-slate-500">{new Date(entry.changed_at).toLocaleString()}</time></div>
            {entry.operation === "UPDATE" && <p className="mt-2 text-sm text-slate-600">Previous: {entry.previous_is_absent ? "Absent" : entry.previous_obtained_marks ?? "—"} · {entry.previous_remarks || "No remark"}</p>}
            <p className="mt-1 text-sm text-slate-700">Saved: {entry.new_is_absent ? "Absent" : entry.new_obtained_marks ?? "—"} · {entry.new_remarks || "No remark"}</p>
            {entry.changed_by && <p className="mt-1 text-[11px] text-slate-400">Changed by user {entry.changed_by}</p>}
          </article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">No captured history is available for this result yet.</p>}
        </section>
      </div>}

      {data && <div id="result-print-root" className="hidden p-8 text-slate-900 print:block">
        <div className="mx-auto max-w-4xl">
          <div className="border-b-2 border-[#061D42] pb-4 text-center">
            <h1 className="text-2xl font-extrabold text-[#061D42]">The Creative Schooling System</h1>
            <p className="mt-2 text-lg font-bold">{data.examination.exam_name} · Result Sheet</p>
            <p className="mt-1 text-sm">{data.examination.start_date} – {data.examination.end_date}</p>
          </div>
          {studentForPrint ? (
            <div className="mt-5">
              <div className="grid grid-cols-2 gap-2 border-b border-slate-300 pb-4 text-sm">
                <p><b>Student:</b> {studentForPrint.student_name}</p>
                <p><b>Roll number:</b> {studentForPrint.roll_number || "—"}</p>
                <p><b>Admission no.:</b> {studentForPrint.admission_number || "—"}</p>
                <p><b>Section:</b> {studentForPrint.section_name || "—"}</p>
              </div>
              <table className="mt-4 w-full border-collapse text-sm">
                <thead><tr className="bg-slate-100"><th className="border border-slate-300 p-2 text-left">Subject</th><th className="border border-slate-300 p-2">Total</th><th className="border border-slate-300 p-2">Passing</th><th className="border border-slate-300 p-2">Obtained</th><th className="border border-slate-300 p-2">Status</th></tr></thead>
                <tbody>{data.exam_subjects.map((subject) => {
                  const result = data.results.find((item) => item.student_id === studentForPrint.student_id && item.exam_subject_id === subject.id);
                  const marks = result?.is_absent ? 0 : Number(result?.obtained_marks) || 0;
                  return <tr key={subject.id}><td className="border border-slate-300 p-2">{subject.subject?.subject_name || "Subject unavailable"}</td><td className="border border-slate-300 p-2 text-center">{subject.total_marks}</td><td className="border border-slate-300 p-2 text-center">{subject.passing_marks}</td><td className="border border-slate-300 p-2 text-center">{result ? result.is_absent ? "Absent" : result.obtained_marks : "Pending"}</td><td className="border border-slate-300 p-2 text-center">{result ? result.is_absent || marks < subject.passing_marks ? "Fail" : "Pass" : "Pending"}</td></tr>;
                })}</tbody>
              </table>
              <div className="mt-4 flex justify-between border-t border-slate-300 pt-3 text-sm font-bold"><span>Total: {studentForPrint.obtained_marks} / {studentForPrint.total_marks || "—"}</span><span>{studentForPrint.percentage === null ? "—" : `${studentForPrint.percentage.toFixed(2)}%`}</span><span>Grade: {studentForPrint.grade || "—"}</span><span>{studentForPrint.overall_status}</span></div>
            </div>
          ) : (
            <table className="mt-5 w-full border-collapse text-xs">
              <thead><tr className="bg-slate-100"><th className="border border-slate-300 p-2">Roll</th><th className="border border-slate-300 p-2 text-left">Student</th>{data.exam_subjects.map((subject) => <th key={subject.id} className="border border-slate-300 p-2">{subject.subject?.subject_name || "Subject"}</th>)}<th className="border border-slate-300 p-2">Total</th><th className="border border-slate-300 p-2">%</th><th className="border border-slate-300 p-2">Grade</th><th className="border border-slate-300 p-2">Status</th></tr></thead>
              <tbody>{data.students.map((student) => <tr key={student.student_id}><td className="border border-slate-300 p-2 text-center">{student.roll_number || "—"}</td><td className="border border-slate-300 p-2">{student.student_name}</td>{data.exam_subjects.map((subject) => {
                const result = data.results.find((item) => item.student_id === student.student_id && item.exam_subject_id === subject.id);
                return <td key={subject.id} className="border border-slate-300 p-2 text-center">{result ? result.is_absent ? "A" : result.obtained_marks : "—"}</td>;
              })}<td className="border border-slate-300 p-2 text-center">{student.obtained_marks}/{student.total_marks || "—"}</td><td className="border border-slate-300 p-2 text-center">{student.percentage === null ? "—" : `${student.percentage.toFixed(1)}%`}</td><td className="border border-slate-300 p-2 text-center">{student.grade || "—"}</td><td className="border border-slate-300 p-2 text-center">{student.overall_status}</td></tr>)}</tbody>
            </table>
          )}
          <div className="mt-10 flex justify-between text-xs text-slate-500"><span>Generated from current examination records</span><span>Authorized signature: __________________</span></div>
        </div>
      </div>}
    </main>
  );
}
