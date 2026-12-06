"use client";

import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  LoaderCircle,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import Image from "next/image";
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

type Diary = {
  id: string;
  academic_session_id: string;
  class_id: string;
  diary_date: string;
  diary_text: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  class?: SchoolClass | null;
};

type DiaryResponse = {
  sessions?: AcademicSession[];
  active_session?: AcademicSession | null;
  selected_session_id?: string;
  classes?: SchoolClass[];
  diaries?: Diary[];
  diary?: Diary;
  message?: string;
  error?: string;
};

type PrintTarget =
  | { kind: "single"; diary: Diary }
  | { kind: "all"; diaries: Diary[]; date: string; sessionName: string }
  | null;

const diaryTextMaxLength = 10000;
const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

async function readResponse(response: Response): Promise<DiaryResponse> {
  let payload: DiaryResponse;
  try {
    payload = (await response.json()) as DiaryResponse;
  } catch {
    throw new Error("The Daily Diary service returned an unreadable response.");
  }
  if (!response.ok) {
    throw new Error(
      payload.error ||
        (response.status === 401
          ? "Your session has expired. Please sign in again."
          : response.status === 403
            ? "You do not have permission to access Daily Diary."
            : "The Daily Diary request could not be completed.")
    );
  }
  return payload;
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(value: string) {
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

function formatUpdated(value: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

async function waitForPrintImage(image: HTMLImageElement) {
  let timeoutId: number | undefined;
  try {
    await Promise.race([
      image.decode(),
      new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(
          () => reject(new Error("The school logo did not finish loading.")),
          5000
        );
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
  if (image.naturalWidth === 0) {
    throw new Error("The school logo could not be loaded for printing.");
  }
}

function PrintSheet({
  diary,
  sessionName,
}: {
  diary: Diary;
  sessionName: string;
}) {
  return (
    <article className="daily-diary-print-sheet">
      <header className="daily-diary-print-header">
        <Image
          src="/logo.png"
          alt="TCSS school logo"
          width={76}
          height={76}
          className="daily-diary-print-logo"
          loading="eager"
          unoptimized
        />
        <div>
          <h1>The Creative Schooling System™</h1>
          <p>A Project of RHB Group</p>
        </div>
      </header>
      <div className="daily-diary-print-rule" />
      <h2>Daily Class Diary</h2>
      <dl className="daily-diary-print-meta">
        <div>
          <dt>Diary date</dt>
          <dd>{formatDate(diary.diary_date)}</dd>
        </div>
        <div>
          <dt>Academic session</dt>
          <dd>{sessionName}</dd>
        </div>
        <div>
          <dt>Class</dt>
          <dd>{diary.class?.class_name || "Class"}</dd>
        </div>
      </dl>
      <section className="daily-diary-print-text">{diary.diary_text}</section>
      <footer className="daily-diary-print-footer">
        The Creative Schooling System™ · A Project of RHB Group
      </footer>
    </article>
  );
}

export default function DailyDiaryWorkspace() {
  const router = useRouter();
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [diaries, setDiaries] = useState<Diary[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [date, setDate] = useState(localDateString);
  const [classId, setClassId] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [diaryText, setDiaryText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);
  const printRootRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  const loadData = useCallback(async (selectedSessionId = "") => {
    const request = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const query = selectedSessionId
        ? `?session_id=${encodeURIComponent(selectedSessionId)}`
        : "";
      const payload = await readResponse(
        await fetch(`/api/daily-diary${query}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        })
      );
      if (request !== requestId.current) return;
      setSessions(Array.isArray(payload.sessions) ? payload.sessions : []);
      setClasses(Array.isArray(payload.classes) ? payload.classes : []);
      setDiaries(Array.isArray(payload.diaries) ? payload.diaries : []);
      setSessionId(
        selectedSessionId ||
          payload.selected_session_id ||
          payload.active_session?.id ||
          ""
      );
      setClassId((current) =>
        (payload.classes || []).some((item) => item.id === current) ? current : ""
      );
      setClassFilter((current) =>
        (payload.classes || []).some((item) => item.id === current) ? current : ""
      );
      setLoaded(true);
    } catch (loadError) {
      if (request !== requestId.current) return;
      console.error("Daily Diary load error:", loadError);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load daily diaries."
      );
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
    return () => {
      requestId.current += 1;
    };
  }, [loadData]);

  useEffect(() => {
    if (!printTarget) return;
    let active = true;
    const onAfterPrint = () => {
      if (active) setPrintTarget(null);
    };
    window.addEventListener("afterprint", onAfterPrint, { once: true });

    async function printWhenReady() {
      try {
        const printRoot = printRootRef.current;
        if (!printRoot) {
          throw new Error("The print document could not be prepared.");
        }

        const images = Array.from(printRoot.querySelectorAll("img"));
        await Promise.all(images.map(waitForPrintImage));
        await document.fonts.ready;
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => resolve());
          });
        });

        if (active) window.print();
      } catch (printError) {
        if (!active) return;
        console.error("Daily Diary print preparation error:", printError);
        setError(
          printError instanceof Error
            ? printError.message
            : "Unable to prepare the Daily Diary for printing."
        );
        setPrintTarget(null);
      }
    }

    void printWhenReady();
    return () => {
      active = false;
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [printTarget]);

  const diaryByClassAndDate = useMemo(() => {
    const result = new Map<string, Diary>();
    for (const diary of diaries) {
      result.set(`${diary.class_id}:${diary.diary_date.slice(0, 10)}`, diary);
    }
    return result;
  }, [diaries]);

  const selectedDiary = classId
    ? diaryByClassAndDate.get(`${classId}:${date}`)
    : undefined;

  const selectedSession = sessions.find((item) => item.id === sessionId);
  const today = localDateString();
  const todayDiaries = diaries.filter(
    (item) => item.diary_date.slice(0, 10) === today
  );
  const totalClasses = loaded ? classes.length : null;
  const diariesCreatedToday = loaded ? todayDiaries.length : null;
  const classesPendingToday =
    loaded && totalClasses !== null
      ? Math.max(0, totalClasses - todayDiaries.length)
      : null;
  const lastUpdated = loaded
    ? diaries.reduce<string | null>((latest, item) => {
        const updated = item.updated_at || item.created_at;
        if (!updated) return latest;
        return !latest || new Date(updated).getTime() > new Date(latest).getTime()
          ? updated
          : latest;
      }, null)
    : null;

  const filteredDiaries = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return diaries.filter((diary) => {
      if (dateFilter && diary.diary_date.slice(0, 10) !== dateFilter) return false;
      if (classFilter && diary.class_id !== classFilter) return false;
      if (!term) return true;
      return [
        diary.class?.class_name,
        diary.diary_text,
        selectedSession?.session_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [classFilter, dateFilter, diaries, search, selectedSession?.session_name]);

  const printDiaries = useMemo(() => {
    if (!printTarget) return [];
    if (printTarget.kind === "single") return [printTarget.diary];
    return printTarget.diaries;
  }, [printTarget]);

  async function saveDiary(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setSuccess("");

    if (!sessionId || !classId || !date || !diaryText.trim()) {
      setError("Select an academic session, date and class, then enter diary text.");
      return;
    }
    if (diaryText.trim().length > diaryTextMaxLength) {
      setError(`Diary text must be ${diaryTextMaxLength} characters or fewer.`);
      return;
    }

    setSaving(true);
    try {
      const current = diaryByClassAndDate.get(`${classId}:${date}`);
      const response = await fetch(
        current ? `/api/daily-diary/${encodeURIComponent(current.id)}` : "/api/daily-diary",
        {
          method: current ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            current
              ? { diary_text: diaryText.trim() }
              : {
                  academic_session_id: sessionId,
                  class_id: classId,
                  diary_date: date,
                  diary_text: diaryText.trim(),
                }
          ),
        }
      );
      const payload = await readResponse(response);
      await loadData(sessionId);
      setDiaryText(payload.diary?.diary_text || diaryText.trim());
      setSuccess(payload.message || "Daily diary saved successfully.");
    } catch (saveError) {
      console.error("Daily Diary save error:", saveError);
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the daily diary. Your current text has been preserved."
      );
    } finally {
      setSaving(false);
    }
  }

  function editDiary(diary: Diary) {
    setClassId(diary.class_id);
    setDate(diary.diary_date.slice(0, 10));
    setDiaryText(diary.diary_text);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function printAll() {
    const matches = diaries
      .filter((item) => item.diary_date.slice(0, 10) === dateFilter || (!dateFilter && item.diary_date.slice(0, 10) === today))
      .sort((left, right) =>
        (left.class?.class_order ?? 0) - (right.class?.class_order ?? 0)
      );
    if (!matches.length) {
      setError("There are no saved diaries for the selected date and academic session to print.");
      return;
    }
    setError("");
    setPrintTarget({
      kind: "all",
      diaries: matches,
      date: dateFilter || today,
      sessionName: selectedSession?.session_name || "Academic session",
    });
  }

  const statCards = [
    {
      label: "Total classes",
      value: totalClasses,
      icon: BookOpen,
      iconClass: "bg-blue-50 text-[#061D42]",
    },
    {
      label: "Diaries created today",
      value: diariesCreatedToday,
      icon: FileText,
      iconClass: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Classes pending today",
      value: classesPendingToday,
      icon: Clock3,
      iconClass: "bg-amber-50 text-amber-700",
    },
    {
      label: "Last updated",
      value: lastUpdated ? formatUpdated(lastUpdated) : loaded ? "No diaries yet" : null,
      icon: CalendarDays,
      iconClass: "bg-violet-50 text-violet-700",
    },
  ];

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <style>{`
        .daily-diary-print-root { display: none; }
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          html,
          body {
            width: auto !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          main:has(.daily-diary-print-root) {
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          main:has(.daily-diary-print-root) > :not(style):not(.daily-diary-print-root),
          body:has(.daily-diary-print-root) > nextjs-portal {
            display: none !important;
          }
          .daily-diary-print-root {
            display: block !important;
            position: static !important;
            inset: auto !important;
            width: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            color: #17233b !important;
          }
          .daily-diary-print-sheet {
            display: block !important;
            min-height: 273mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            break-after: page !important;
            page-break-after: always !important;
          }
          .daily-diary-print-sheet:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .daily-diary-print-header {
            display: flex !important;
            align-items: center !important;
            gap: 16px !important;
            padding-bottom: 14px !important;
          }
          .daily-diary-print-logo {
            display: block !important;
            width: 64px !important;
            height: 64px !important;
            object-fit: contain !important;
          }
          .daily-diary-print-header h1 {
            margin: 0 !important;
            color: #061d42 !important;
            font-size: 19pt !important;
            font-weight: 800 !important;
          }
          .daily-diary-print-header p {
            margin: 4px 0 0 !important;
            color: #64748b !important;
            font-size: 10pt !important;
          }
          .daily-diary-print-rule {
            height: 3px !important;
            background: #ffa928 !important;
            margin-bottom: 20px !important;
          }
          .daily-diary-print-sheet h2 {
            margin: 0 0 16px !important;
            color: #061d42 !important;
            font-size: 16pt !important;
          }
          .daily-diary-print-meta {
            display: grid !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 10px !important;
            margin: 0 0 22px !important;
          }
          .daily-diary-print-meta dt {
            color: #64748b !important;
            font-size: 8pt !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
          }
          .daily-diary-print-meta dd {
            margin: 4px 0 0 !important;
            color: #061d42 !important;
            font-size: 10pt !important;
            font-weight: 700 !important;
          }
          .daily-diary-print-text {
            display: block !important;
            max-height: none !important;
            overflow: visible !important;
            white-space: pre-wrap !important;
            overflow-wrap: anywhere !important;
            word-break: break-word !important;
            color: #17233b !important;
            font-size: 11pt !important;
            line-height: 1.7 !important;
          }
          .daily-diary-print-footer {
            margin-top: 20mm !important;
            padding-top: 20px !important;
            color: #64748b !important;
            font-size: 8pt !important;
            text-align: center !important;
          }
        }
      `}</style>
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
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
                Daily Diary
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Create and manage class diaries, with a clear history for every academic session.
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => void loadData(sessionId)}
              disabled={loading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#061D42] shadow-sm transition hover:bg-slate-50 disabled:opacity-60 sm:flex-none"
            >
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Refresh
            </button>
            <button
              type="button"
              onClick={printAll}
              disabled={!loaded || loading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-900 disabled:opacity-50 sm:flex-none"
            >
              <Printer size={16} /> Print selected date
            </button>
          </div>
        </header>

        {error ? (
          <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">Daily Diary request failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
            {!loaded ? (
              <button type="button" onClick={() => void loadData()} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold ring-1 ring-rose-200">
                Retry
              </button>
            ) : null}
          </div>
        ) : null}
        {success ? (
          <div role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            <CheckCircle2 size={17} />
            <span>{success}</span>
            <button type="button" onClick={() => setSuccess("")} className="ml-auto rounded p-1 hover:bg-emerald-100" aria-label="Dismiss success message">
              <X size={15} />
            </button>
          </div>
        ) : null}

        <section aria-label="Daily Diary summary" className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {loading && !loaded
            ? Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-[106px] animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-hidden="true">
                  <div className="h-3 w-24 rounded bg-slate-100" />
                  <div className="mt-5 h-6 w-16 rounded bg-slate-100" />
                </div>
              ))
            : statCards.map(({ label, value, icon: Icon, iconClass }) => (
                <article key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 sm:text-sm">{label}</p>
                      <p className="mt-2 truncate text-xl font-extrabold text-[#061D42] sm:text-2xl">
                        {value === null ? "—" : value}
                      </p>
                    </div>
                    <span className={`rounded-xl p-2.5 ${iconClass}`}><Icon size={19} /></span>
                  </div>
                </article>
              ))}
        </section>

        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B7791F]">Diary editor</p>
            <h2 className="mt-1 text-lg font-extrabold text-[#061D42]">
              {selectedDiary ? "Update class diary" : "Create class diary"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              One diary is saved per class, date and academic session. Selecting an existing entry loads it for editing.
            </p>
          </div>
          <form onSubmit={saveDiary}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-bold text-slate-600">
                Academic session
                <select
                  required
                  className={inputClass}
                  value={sessionId}
                  disabled={loading || saving}
                  onChange={(event) => {
                    setSessionId(event.target.value);
                    setClassId("");
                    setClassFilter("");
                    setDiaryText("");
                    void loadData(event.target.value);
                  }}
                >
                  <option value="">Select academic session</option>
                  {sessions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.session_name}{item.is_active ? " (Active)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Diary date
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={date}
                  disabled={saving}
                  onChange={(event) => {
                    const nextDate = event.target.value;
                    setDate(nextDate);
                    setDiaryText(
                      (classId
                        ? diaryByClassAndDate.get(`${classId}:${nextDate}`)
                            ?.diary_text
                        : "") || ""
                    );
                  }}
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                Class
                <select
                  required
                  className={inputClass}
                  value={classId}
                  disabled={!sessionId || loading || saving}
                  onChange={(event) => {
                    const nextClassId = event.target.value;
                    setClassId(nextClassId);
                    setDiaryText(
                      (nextClassId
                        ? diaryByClassAndDate.get(`${nextClassId}:${date}`)
                            ?.diary_text
                        : "") || ""
                    );
                  }}
                >
                  <option value="">Select class</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>{item.class_name}</option>
                  ))}
                </select>
              </label>
            </div>
            {selectedDiary ? (
              <p className="mt-4 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">
                <CheckCircle2 size={15} /> Existing diary loaded — edits will update this record.
              </p>
            ) : null}
            <label htmlFor="daily-diary-text" className="mt-4 block text-xs font-bold text-slate-600">
              Diary text
              <textarea
                id="daily-diary-text"
                required
                maxLength={diaryTextMaxLength}
                rows={7}
                value={diaryText}
                onChange={(event) => setDiaryText(event.target.value)}
                disabled={!classId || saving}
                placeholder="Write the class diary for this date…"
                className={`${inputClass} min-h-44 resize-y leading-6`}
              />
            </label>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p className={`text-xs ${diaryText.length >= diaryTextMaxLength ? "font-bold text-rose-600" : "text-slate-400"}`}>
                {diaryText.length.toLocaleString()} / {diaryTextMaxLength.toLocaleString()} characters
              </p>
              <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto">
                {selectedDiary ? (
                  <button
                    type="button"
                    onClick={() => setPrintTarget({ kind: "single", diary: selectedDiary })}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-[#061D42] hover:bg-slate-50 sm:flex-none"
                  >
                    <Printer size={16} /> Print class diary
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={saving || loading || !classId || !diaryText.trim()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                >
                  {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
                  {saving ? "Saving…" : selectedDiary ? "Update Diary" : "Save Diary"}
                </button>
              </div>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-base font-extrabold text-[#061D42]">Diary history</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {loaded ? `${filteredDiaries.length} saved ${filteredDiaries.length === 1 ? "diary" : "diaries"}` : "Loading saved diaries…"}
              </p>
            </div>
            <button
              type="button"
              onClick={printAll}
              disabled={!loaded || loading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-50"
            >
              <Printer size={15} /> Print all for date
            </button>
          </div>
          <div className="grid gap-3 border-b border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-bold text-slate-600">
              Academic session
              <select
                className={inputClass}
                value={sessionId}
                disabled={loading}
                onChange={(event) => {
                  setSessionId(event.target.value);
                  setClassId("");
                  setClassFilter("");
                  setDiaryText("");
                  void loadData(event.target.value);
                }}
              >
                <option value="">Select session</option>
                {sessions.map((item) => <option key={item.id} value={item.id}>{item.session_name}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Date
              <input type="date" className={inputClass} value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} />
            </label>
            <label className="text-xs font-bold text-slate-600">
              Class
              <select className={inputClass} value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
                <option value="">All classes</option>
                {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">
              Search diary
              <span className="relative mt-1.5 block">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm font-normal text-slate-700 outline-none focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Class or diary text"
                />
              </span>
            </label>
          </div>

          {loading && !loaded ? (
            <div className="space-y-3 p-4 sm:p-5" aria-label="Loading diary history">
              {Array.from({ length: 5 }, (_, index) => <div key={index} className="h-14 animate-pulse rounded-xl bg-slate-100" />)}
            </div>
          ) : !loaded && error ? (
            <div className="px-5 py-14 text-center">
              <AlertCircle size={28} className="mx-auto text-rose-400" />
              <p className="mt-3 font-bold text-[#061D42]">Diary history could not be loaded</p>
              <p className="mt-1 text-sm text-slate-500">Retry the request to load saved records.</p>
            </div>
          ) : filteredDiaries.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <FileText size={25} />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#061D42]">
                {diaries.length ? "No diaries match these filters" : "No saved diaries in this session"}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {diaries.length ? "Change the date, class or search text to see other saved diaries." : "Create a diary above to start the history for this academic session."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left">
                <thead className="bg-white text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-4 py-3.5">Class</th>
                    <th className="px-4 py-3.5">Academic session</th>
                    <th className="px-4 py-3.5">Diary preview</th>
                    <th className="px-4 py-3.5">Last updated</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDiaries.map((diary) => (
                    <tr key={diary.id} className="transition hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-4 text-sm font-semibold text-slate-700">
                        {formatDate(diary.diary_date)}
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-[#061D42]">
                        {diary.class?.class_name || "Class unavailable"}
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-600">
                        {selectedSession?.session_name || "—"}
                      </td>
                      <td className="max-w-[360px] px-4 py-4 text-sm text-slate-600">
                        <p className="line-clamp-2 whitespace-pre-wrap">{diary.diary_text}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                        {formatUpdated(diary.updated_at || diary.created_at)}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => editDiary(diary)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            aria-label={`Edit diary for ${diary.class?.class_name || "class"}`}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintTarget({ kind: "single", diary })}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            aria-label={`Print diary for ${diary.class?.class_name || "class"}`}
                          >
                            <Printer size={14} /> Print
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <p className="mt-5 text-center text-[11px] text-slate-400">
          The Creative Schooling System™ · A Project of RHB Group
        </p>
      </div>

      {printTarget ? (
        <div
          ref={printRootRef}
          className="daily-diary-print-root"
          aria-hidden="true"
        >
          {printDiaries.map((diary) => (
            <PrintSheet
              key={diary.id}
              diary={diary}
              sessionName={
                printTarget.kind === "all"
                  ? printTarget.sessionName
                  : selectedSession?.session_name || "Academic session"
              }
            />
          ))}
        </div>
      ) : null}
    </main>
  );
}
