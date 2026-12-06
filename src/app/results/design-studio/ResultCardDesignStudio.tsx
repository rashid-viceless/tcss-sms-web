"use client";

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Image as ImageIcon,
  Minus,
  Plus,
  Printer,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createResultCardElement,
  createStarterResultCardLayout,
  RESULT_CARD_FIELDS,
  type ResultCardElement,
  type ResultCardElementType,
  type ResultCardLayout,
  type ResultCardOrientation,
  type ResultCardTemplate,
} from "@/lib/result-card-templates";
import ResultCardDocument, {
  resultCardPageCount,
  type ResultCardExam,
  type ResultCardResultRow,
  type ResultCardStudent,
  type ResultCardSubject,
} from "./ResultCardDocument";

type Session = { id: string; session_name: string; is_active: boolean };
type ExaminationOption = {
  id: string;
  exam_name: string;
  academic_session_id: string;
  class_id: string;
  start_date: string;
  end_date: string;
  result_date: string;
  class_name: string;
};
type ResultsPayload = {
  examination: ResultCardExam;
  exam_subjects: ResultCardSubject[];
  students: ResultCardStudent[];
  results: ResultCardResultRow[];
};
type PointerAction = {
  id: string;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  canvasWidth: number;
  canvasHeight: number;
  initial: Pick<ResultCardElement, "x" | "y" | "width" | "height">;
};

const typeNames: Record<ResultCardElementType, string> = {
  field: "Dynamic field",
  text: "Text",
  image: "Image",
  student_photo: "Student photo",
  subject_table: "Subject marks table",
  shape: "Shape / line",
};

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800 outline-none focus:border-[#061D42] focus:ring-2 focus:ring-blue-100";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Accept: "application/json",
      ...init?.headers,
    },
  });
  let body: T & { error?: string };
  try {
    body = (await response.json()) as T & { error?: string };
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(body.error || "The request could not be completed.");
  return body;
}

function isTemplate(value: unknown): value is ResultCardTemplate {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "template_name" in value &&
    "orientation" in value &&
    "layout" in value
  );
}

function newTemplate(): ResultCardTemplate {
  return {
    id: "",
    template_name: "New result card",
    orientation: "portrait",
    layout: createStarterResultCardLayout(),
    is_default: false,
    created_at: "",
    updated_at: "",
  };
}

function fieldToken(element: ResultCardElement) {
  if (element.type === "field") {
    return `{{ ${RESULT_CARD_FIELDS.find((item) => item.field === element.field)?.label || element.field} }}`;
  }
  if (element.type === "image") return "School logo";
  return typeNames[element.type];
}

export default function ResultCardDesignStudio() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [examinationId, setExaminationId] = useState("");
  const [resultsData, setResultsData] = useState<ResultsPayload | null>(null);
  const [studentId, setStudentId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<ResultCardTemplate[]>([]);
  const [template, setTemplate] = useState<ResultCardTemplate>(newTemplate);
  const [nameDraft, setNameDraft] = useState(template.template_name);
  const [layout, setLayout] = useState<ResultCardLayout>(template.layout);
  const [orientation, setOrientation] = useState<ResultCardOrientation>("portrait");
  const [undoStack, setUndoStack] = useState<ResultCardLayout[]>([]);
  const [redoStack, setRedoStack] = useState<ResultCardLayout[]>([]);
  const [pointerAction, setPointerAction] = useState<PointerAction | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  const selectedElement = useMemo(
    () => layout.elements.find((element) => element.id === selectedId) || null,
    [layout.elements, selectedId]
  );
  const selectedStudent = useMemo(
    () => resultsData?.students.find((student) => student.student_id === studentId) || null,
    [resultsData?.students, studentId]
  );
  const printPages =
    selectedStudent && resultsData
      ? resultCardPageCount(layout, orientation, resultsData.exam_subjects.length)
      : 0;

  const setFromTemplate = useCallback((next: ResultCardTemplate) => {
    setTemplate(next);
    setNameDraft(next.template_name);
    setLayout(next.layout);
    setOrientation(next.orientation);
    setSelectedId(null);
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const loadTemplates = useCallback(async () => {
    const result = await requestJson<{
      templates: ResultCardTemplate[];
      can_manage: boolean;
    }>("/api/result-card-templates");
    const rows = Array.isArray(result.templates)
      ? result.templates.filter(isTemplate)
      : [];
    setTemplates(rows);
    setCanManage(result.can_manage === true);
    const initial = rows.find((item) => item.is_default) || rows[0] || newTemplate();
    setFromTemplate(initial);
  }, [setFromTemplate]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      setInitialLoading(true);
      setError("");
      try {
        const [optionsResult, templatesResult] = await Promise.allSettled([
          requestJson<{ sessions: Session[]; active_session_id: string | null }>(
            "/api/examinations/options"
          ),
          loadTemplates(),
        ]);
        if (!active) return;
        if (optionsResult.status === "rejected") throw optionsResult.reason;
        setSessions(optionsResult.value.sessions);
        setSessionId(
          optionsResult.value.active_session_id || optionsResult.value.sessions[0]?.id || ""
        );
        if (templatesResult.status === "rejected") {
          setError(
            templatesResult.reason instanceof Error
              ? templatesResult.reason.message
              : "Unable to load saved result card templates."
          );
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to initialize the Design Studio.");
      } finally {
        if (active) setInitialLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [loadTemplates]);

  useEffect(() => {
    let active = true;
    if (!sessionId) return () => { active = false; };
    requestJson<{ examinations: ExaminationOption[] }>(
      `/api/examinations?academic_session_id=${encodeURIComponent(sessionId)}`
    ).then((result) => {
      if (active) setExaminations(result.examinations);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load examinations.");
    });
    return () => {
      active = false;
    };
  }, [sessionId]);

  useEffect(() => {
    let active = true;
    if (!sessionId || !examinationId) return () => { active = false; };
    const params = new URLSearchParams({
      academic_session_id: sessionId,
      examination_id: examinationId,
    });
    requestJson<ResultsPayload>(`/api/results?${params}`)
      .then((result) => {
        if (!active) return;
        setResultsData(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load result records.");
      })
      .finally(() => {
        if (active) setResultsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId, examinationId]);

  const commitLayout = (next: ResultCardLayout) => {
    setUndoStack((history) => [...history.slice(-39), layout]);
    setRedoStack([]);
    setLayout(next);
    setNotice("");
  };

  const updateElement = (id: string, changes: Partial<ResultCardElement>) => {
    commitLayout({
      ...layout,
      elements: layout.elements.map((item) =>
        item.id === id ? { ...item, ...changes } : item
      ),
    });
  };

  const addElement = (type: ResultCardElementType, field?: ResultCardElement["field"]) => {
    if (type === "subject_table" && layout.elements.some((item) => item.type === type)) {
      setError("A result card can contain one subject marks table.");
      return;
    }
    const element = createResultCardElement(type, {
      x: type === "subject_table" ? 5 : type === "student_photo" ? 80 : 8,
      y: type === "subject_table" ? 42 : type === "student_photo" ? 22 : 8,
      ...(field ? { field } : {}),
      ...(type === "text" ? { text: "Custom text" } : {}),
      ...(type === "image" ? { src: "/logo.png" } : {}),
      ...(type === "subject_table" ? { width: 90, height: 42 } : {}),
    });
    commitLayout({ ...layout, elements: [...layout.elements, element] });
    setSelectedId(element.id);
  };

  const removeSelected = () => {
    if (!selectedId) return;
    commitLayout({
      ...layout,
      elements: layout.elements.filter((item) => item.id !== selectedId),
    });
    setSelectedId(null);
  };

  const undo = () => {
    const previous = undoStack.at(-1);
    if (!previous) return;
    setRedoStack((history) => [...history, layout]);
    setUndoStack((history) => history.slice(0, -1));
    setLayout(previous);
  };

  const redo = () => {
    const next = redoStack.at(-1);
    if (!next) return;
    setUndoStack((history) => [...history.slice(-39), layout]);
    setRedoStack((history) => history.slice(0, -1));
    setLayout(next);
  };

  useEffect(() => {
    if (!pointerAction) return;
    const move = (event: PointerEvent) => {
      const dx = ((event.clientX - pointerAction.startX) / pointerAction.canvasWidth) * 100;
      const dy = ((event.clientY - pointerAction.startY) / pointerAction.canvasHeight) * 100;
      setLayout((current) => ({
        ...current,
        elements: current.elements.map((element) => {
          if (element.id !== pointerAction.id) return element;
          if (pointerAction.mode === "resize") {
            const minHeight = element.type === "subject_table" ? 12 : 2;
            const minWidth = element.type === "subject_table" ? 60 : 2;
            return {
              ...element,
              width: Math.min(100 - element.x, Math.max(minWidth, pointerAction.initial.width + dx)),
              height: Math.min(100 - element.y, Math.max(minHeight, pointerAction.initial.height + dy)),
            };
          }
          return {
            ...element,
            x: Math.min(100 - element.width, Math.max(0, pointerAction.initial.x + dx)),
            y: Math.min(100 - element.height, Math.max(0, pointerAction.initial.y + dy)),
          };
        }),
      }));
    };
    const finish = () => setPointerAction(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [pointerAction]);

  const beginPointerAction = (
    event: React.PointerEvent<HTMLDivElement | HTMLButtonElement>,
    element: ResultCardElement,
    mode: PointerAction["mode"]
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!bounds) return;
    setSelectedId(element.id);
    setUndoStack((history) => [...history.slice(-39), layout]);
    setRedoStack([]);
    setPointerAction({
      id: element.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      canvasWidth: bounds.width,
      canvasHeight: bounds.height,
      initial: {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      },
    });
  };

  const persist = async (duplicate = false) => {
    if (!canManage || saving) return;
    const saveName = nameDraft.trim();
    if (!saveName) {
      setError("Enter a template name before saving.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const isExisting = Boolean(template.id) && !duplicate;
      const result = await requestJson<{ template: ResultCardTemplate }>(
        isExisting
          ? `/api/result-card-templates/${encodeURIComponent(template.id)}`
          : "/api/result-card-templates",
        {
          method: isExisting ? "PATCH" : "POST",
          body: JSON.stringify({
            template_name: duplicate ? `${saveName} copy` : saveName,
            orientation,
            layout,
          }),
        }
      );
      const saved = result.template;
      setTemplates((items) =>
        items.some((item) => item.id === saved.id)
          ? items.map((item) => item.id === saved.id ? saved : item)
          : [...items, saved]
      );
      setFromTemplate(saved);
      setNotice(duplicate ? "Template duplicated." : "Template saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the template.");
    } finally {
      setSaving(false);
    }
  };

  const setDefault = async () => {
    if (!template.id || !canManage || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await requestJson<{ template: ResultCardTemplate }>(
        `/api/result-card-templates/${encodeURIComponent(template.id)}`,
        { method: "PATCH", body: JSON.stringify({ is_default: true }) }
      );
      setTemplates((items) => items.map((item) =>
        item.id === result.template.id
          ? result.template
          : { ...item, is_default: false }
      ));
      setTemplate(result.template);
      setNotice("Default result card template updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to set the default template.");
    } finally {
      setSaving(false);
    }
  };

  const deleteTemplate = async () => {
    if (!template.id || !canManage || saving) return;
    if (!window.confirm(`Delete "${template.template_name}"? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    try {
      await requestJson<{ success: boolean }>(
        `/api/result-card-templates/${encodeURIComponent(template.id)}`,
        { method: "DELETE" }
      );
      const remaining = templates.filter((item) => item.id !== template.id);
      setTemplates(remaining);
      setFromTemplate(remaining.find((item) => item.is_default) || remaining[0] || newTemplate());
      setNotice("Template deleted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete the template.");
    } finally {
      setSaving(false);
    }
  };

  const changeLayer = (id: string, direction: -1 | 1) => {
    const index = layout.elements.findIndex((item) => item.id === id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= layout.elements.length) return;
    const elements = [...layout.elements];
    [elements[index], elements[nextIndex]] = [elements[nextIndex], elements[index]];
    commitLayout({ ...layout, elements });
  };

  const activeStudent = selectedStudent;
  const activeExam = resultsData?.examination;

  return (
    <main className="result-card-studio min-h-screen bg-[#F4F6FA] px-3 py-4 text-[#17233B] sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1700px] space-y-4">
        <header className="flex flex-col justify-between gap-4 rounded-2xl bg-[#061D42] p-5 text-white shadow-lg sm:flex-row sm:items-center sm:p-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Results Management · Design Studio</p>
            <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Result Card Design Studio</h1>
            <p className="mt-1 max-w-3xl text-sm text-blue-100">Design, save, preview and print A4 result cards using authorized examination results.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={undo} disabled={!undoStack.length} className="inline-flex items-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm disabled:opacity-40"><Undo2 size={15} /> Undo</button>
            <button type="button" onClick={redo} disabled={!redoStack.length} className="inline-flex items-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm disabled:opacity-40"><Redo2 size={15} /> Redo</button>
            <button type="button" onClick={() => setPreviewOpen(true)} disabled={!activeStudent || !activeExam} className="inline-flex items-center gap-2 rounded-lg bg-[#FFA928] px-3 py-2 text-sm font-bold text-[#061D42] disabled:opacity-50"><Eye size={15} /> Live preview</button>
            <button type="button" onClick={() => window.print()} disabled={!activeStudent || !activeExam} className="inline-flex items-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm disabled:opacity-40"><Printer size={15} /> Print / PDF</button>
          </div>
        </header>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
        {!canManage && !initialLoading && !error && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Template management is available to authorized academic managers only.</div>
        )}

        <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">Academic session
            <select className={inputClass} value={sessionId} disabled={initialLoading} onChange={(event) => {
              setError("");
              setSessionId(event.target.value);
              setExaminations([]);
              setExaminationId("");
              setResultsData(null);
              setStudentId("");
              setResultsLoading(false);
            }}>
              <option value="">Select session</option>
              {sessions.map((item) => <option key={item.id} value={item.id}>{item.session_name}{item.is_active ? " · Active" : ""}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Examination
            <select className={inputClass} value={examinationId} disabled={!sessionId || !examinations.length} onChange={(event) => {
              setError("");
              setExaminationId(event.target.value);
              setResultsData(null);
              setStudentId("");
              setResultsLoading(Boolean(event.target.value));
            }}>
              <option value="">Select examination</option>
              {examinations.map((item) => <option key={item.id} value={item.id}>{item.exam_name} · {item.class_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Preview student
            <select className={inputClass} value={studentId} disabled={!resultsData?.students.length} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">Select a student</option>
              {resultsData?.students.map((item) => <option key={item.student_id} value={item.student_id}>{item.student_name} · {item.admission_number || item.roll_number}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Saved templates
            <select
              className={inputClass}
              value={template.id || "__new"}
              onChange={(event) => {
                if (event.target.value === "__new") setFromTemplate(newTemplate());
                else {
                  const selected = templates.find((item) => item.id === event.target.value);
                  if (selected) setFromTemplate(selected);
                }
              }}
            >
              <option value="__new">{template.id ? "New template…" : "Unsaved starter layout"}</option>
              {templates.map((item) => <option key={item.id} value={item.id}>{item.template_name}{item.is_default ? " · Default" : ""}</option>)}
            </select>
          </label>
        </section>

        {resultsLoading && <p role="status" className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">Loading saved result records…</p>}
        {!initialLoading && !resultsLoading && examinationId && resultsData?.students.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No enrolled students are available for this examination.</p>
        )}

        <section className="grid min-w-0 gap-4 xl:grid-cols-[250px_minmax(0,1fr)_300px]">
          <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="font-extrabold text-[#061D42]">Template</h2>
              <label className="mt-3 block text-xs font-semibold text-slate-600">Template name
                <input className={inputClass} maxLength={100} value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} />
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">Page orientation
                <select className={inputClass} value={orientation} onChange={(event) => setOrientation(event.target.value as ResultCardOrientation)}>
                  <option value="portrait">A4 Portrait</option>
                  <option value="landscape">A4 Landscape</option>
                </select>
              </label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void persist()} disabled={!canManage || saving} className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#061D42] px-2 py-2 text-xs font-bold text-white disabled:opacity-50"><Save size={14} /> {saving ? "Saving…" : "Save"}</button>
                <button type="button" onClick={() => void persist(true)} disabled={!canManage || saving} className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-2 text-xs font-bold disabled:opacity-50"><Copy size={14} /> Duplicate</button>
                <button type="button" onClick={() => void setDefault()} disabled={!canManage || !template.id || template.is_default || saving} className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-bold disabled:opacity-50">{template.is_default ? "Default" : "Set default"}</button>
                <button type="button" onClick={() => void deleteTemplate()} disabled={!canManage || !template.id || saving} className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 px-2 py-2 text-xs font-bold text-red-700 disabled:opacity-50"><Trash2 size={13} /> Delete</button>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600">Add elements</h3>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => addElement("text")} className="result-card-add-button"><Plus size={14} /> Text</button>
                <button type="button" onClick={() => addElement("image")} className="result-card-add-button"><ImageIcon size={14} /> Logo/image</button>
                <button type="button" onClick={() => addElement("student_photo")} className="result-card-add-button"><Plus size={14} /> Student photo</button>
                <button type="button" onClick={() => addElement("subject_table")} className="result-card-add-button" disabled={layout.elements.some((item) => item.type === "subject_table")}><Plus size={14} /> Subject table</button>
                <button type="button" onClick={() => addElement("shape")} className="result-card-add-button"><Minus size={14} /> Shape / line</button>
              </div>
              <div className="mt-3 max-h-56 space-y-1 overflow-y-auto">
                {RESULT_CARD_FIELDS.map(({ field, label }) => (
                  <button type="button" key={field} onClick={() => addElement("field", field)} className="result-card-field-button"><span>{label}</span><Plus size={13} /></button>
                ))}
              </div>
            </div>
            <p className="border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-500">Rank, attendance, teacher remarks and principal remarks are not available in the verified result data and are intentionally excluded.</p>
          </aside>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-extrabold text-[#061D42]">Layout canvas</h2><p className="text-xs text-slate-500">Drag elements to position; use the corner handle to resize.</p></div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{orientation === "portrait" ? "A4 · Portrait" : "A4 · Landscape"}</span>
            </div>
            <div className="result-card-canvas-scroll">
              <div
                ref={canvasRef}
                className="result-card-editor-canvas"
                style={{
                  aspectRatio: orientation === "portrait" ? "210 / 297" : "297 / 210",
                  maxWidth: orientation === "portrait" ? 620 : 900,
                }}
                onPointerDown={(event) => {
                  if (event.target === event.currentTarget) setSelectedId(null);
                }}
              >
                {layout.elements.map((element) => (
                  <div
                    key={element.id}
                    className={`result-card-editor-element ${selectedId === element.id ? "is-selected" : ""}`}
                    style={{
                      left: `${element.x}%`,
                      top: `${element.y}%`,
                      width: `${element.width}%`,
                      height: `${element.height}%`,
                      color: element.color,
                      backgroundColor: element.backgroundColor,
                      fontSize: `${Math.min(18, element.fontSize)}px`,
                      fontWeight: element.fontWeight,
                      textAlign: element.textAlign,
                      borderColor: element.borderColor,
                      borderWidth: `${element.borderWidth}px`,
                    }}
                    onPointerDown={(event) => beginPointerAction(event, element, "move")}
                    onClick={() => setSelectedId(element.id)}
                  >
                    {element.type === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={element.src || "/logo.png"} alt="School logo" />
                    ) : element.type === "student_photo" ? (
                      activeStudent?.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={activeStudent.photo_url} alt="Selected student" />
                      ) : <span>Student photo</span>
                    ) : element.type === "subject_table" ? (
                      <div className="result-card-editor-table-label">Subject · Total · Passing · Obtained · Status · Remarks</div>
                    ) : element.type === "shape" ? (
                      <span className="result-card-editor-shape" />
                    ) : (
                      <span>{fieldToken(element)}</span>
                    )}
                    {selectedId === element.id && (
                      <button
                        type="button"
                        aria-label="Resize element"
                        className="result-card-resize-handle"
                        onPointerDown={(event) => beginPointerAction(event, element, "resize")}
                      />
                    )}
                  </div>
                ))}
                <span className="result-card-editor-watermark">EDITOR</span>
              </div>
            </div>
            <div className="mt-3 flex justify-between text-xs text-slate-500">
              <span>{layout.elements.length} elements</span>
              <span>{selectedStudent ? `${selectedStudent.student_name} · ${selectedStudent.overall_status}` : "Select an existing student for live preview"}</span>
            </div>
          </section>

          <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div><h2 className="font-extrabold text-[#061D42]">Properties</h2><p className="text-xs text-slate-500">{selectedElement ? typeNames[selectedElement.type] : "Select an element"}</p></div>
              {selectedElement && <button type="button" onClick={removeSelected} aria-label="Delete selected element" className="rounded-lg p-2 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>}
            </div>
            {selectedElement ? (
              <div className="space-y-3">
                {selectedElement.type === "field" && (
                  <label className="block text-xs font-semibold text-slate-600">Data field
                    <select className={inputClass} value={selectedElement.field || ""} onChange={(event) => updateElement(selectedElement.id, { field: event.target.value as ResultCardElement["field"] })}>
                      {RESULT_CARD_FIELDS.map((item) => <option key={item.field} value={item.field}>{item.label}</option>)}
                    </select>
                  </label>
                )}
                {selectedElement.type === "text" && (
                  <label className="block text-xs font-semibold text-slate-600">Text
                    <textarea className={inputClass} rows={3} maxLength={500} value={selectedElement.text || ""} onChange={(event) => updateElement(selectedElement.id, { text: event.target.value })} />
                  </label>
                )}
                {selectedElement.type === "image" && (
                  <label className="block text-xs font-semibold text-slate-600">Image URL
                    <input className={inputClass} value={selectedElement.src || ""} onChange={(event) => updateElement(selectedElement.id, { src: event.target.value })} />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {(["x", "y", "width", "height"] as const).map((key) => (
                    <label key={key} className="text-xs font-semibold capitalize text-slate-600">{key}
                      <input className={inputClass} type="number" min={key === "width" && selectedElement.type === "subject_table" ? 60 : key === "width" ? 2 : key === "height" && selectedElement.type === "subject_table" ? 12 : key === "height" ? 2 : 0} max={100} step={0.5} value={selectedElement[key]} onChange={(event) => {
                        const value = Number(event.target.value);
                        if (!Number.isFinite(value)) return;
                        const minimum = key === "width" && selectedElement.type === "subject_table" ? 60 : key === "width" ? 2 : key === "height" && selectedElement.type === "subject_table" ? 12 : key === "height" ? 2 : 0;
                        const bounded = Math.min(100, Math.max(minimum, value));
                        updateElement(selectedElement.id, { [key]: bounded });
                      }} />
                    </label>
                  ))}
                </div>
                <label className="block text-xs font-semibold text-slate-600">Font size
                  <input className={inputClass} type="number" min={6} max={48} value={selectedElement.fontSize} onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value)) updateElement(selectedElement.id, { fontSize: Math.min(48, Math.max(6, value)) });
                  }} />
                </label>
                <label className="block text-xs font-semibold text-slate-600">Text alignment
                  <select className={inputClass} value={selectedElement.textAlign} onChange={(event) => updateElement(selectedElement.id, { textAlign: event.target.value as ResultCardElement["textAlign"] })}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs font-semibold text-slate-600">Text color
                    <input className={`${inputClass} h-10 p-1`} type="color" value={selectedElement.color} onChange={(event) => updateElement(selectedElement.id, { color: event.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Background
                    <input className={`${inputClass} h-10 p-1`} type="color" value={selectedElement.backgroundColor === "transparent" ? "#ffffff" : selectedElement.backgroundColor} onChange={(event) => updateElement(selectedElement.id, { backgroundColor: event.target.value })} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs font-semibold text-slate-600">Border color
                    <input className={`${inputClass} h-10 p-1`} type="color" value={selectedElement.borderColor} onChange={(event) => updateElement(selectedElement.id, { borderColor: event.target.value })} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Border width
                    <input className={inputClass} type="number" min={0} max={4} value={selectedElement.borderWidth} onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value)) updateElement(selectedElement.id, { borderWidth: Math.min(4, Math.max(0, value)) });
                    }} />
                  </label>
                </div>
                <div className="flex gap-2 border-t border-slate-100 pt-3">
                  <button type="button" onClick={() => changeLayer(selectedElement.id, -1)} className="result-card-toolbar-button"><ArrowDown size={14} /> Back</button>
                  <button type="button" onClick={() => changeLayer(selectedElement.id, 1)} className="result-card-toolbar-button"><ArrowUp size={14} /> Front</button>
                  <button type="button" onClick={() => {
                    const copy = { ...selectedElement, id: crypto.randomUUID(), x: Math.min(100 - selectedElement.width, selectedElement.x + 2), y: Math.min(100 - selectedElement.height, selectedElement.y + 2) };
                    commitLayout({ ...layout, elements: [...layout.elements, copy] });
                    setSelectedId(copy.id);
                  }} className="result-card-toolbar-button"><Copy size={14} /> Copy</button>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">Select a canvas element to change its position, size, typography, colors and border.</p>
            )}
            {activeStudent && activeExam && resultsData && (
              <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                <p className="font-bold text-[#061D42]">Existing result preview</p>
                <p className="mt-1">{activeStudent.student_name} · {activeExam.exam_name}</p>
                <p className="mt-1">Status: {activeStudent.overall_status}{activeStudent.overall_status === "Pending" ? " · final totals and percentage are withheld" : ` · ${activeStudent.percentage?.toFixed(2)}%`}</p>
                <p className="mt-1">Print pages: {printPages}</p>
              </div>
            )}
          </aside>
        </section>

        {previewOpen && activeStudent && resultsData && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true" aria-labelledby="result-card-preview-title">
            <section className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div><h2 id="result-card-preview-title" className="font-extrabold text-[#061D42]">Live result card preview</h2><p className="mt-1 text-sm text-slate-500">{activeStudent.student_name} · {resultsData.examination.exam_name} · {printPages} page(s)</p></div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-3 py-2 text-sm font-bold text-white"><Printer size={15} /> Print / PDF</button>
                  <button type="button" onClick={() => setPreviewOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold">Close</button>
                </div>
              </div>
              <div className="result-card-preview-scroll">
                <ResultCardDocument
                  layout={layout}
                  orientation={orientation}
                  student={activeStudent}
                  examination={resultsData.examination}
                  examSubjects={resultsData.exam_subjects}
                  results={resultsData.results}
                  allPages
                />
              </div>
            </section>
          </div>
        )}

        {activeStudent && resultsData && (
          <div className="result-card-print-target" aria-hidden="true">
            <ResultCardDocument
              layout={layout}
              orientation={orientation}
              student={activeStudent}
              examination={resultsData.examination}
              examSubjects={resultsData.exam_subjects}
              results={resultsData.results}
              allPages
            />
          </div>
        )}
      </div>
    </main>
  );
}
