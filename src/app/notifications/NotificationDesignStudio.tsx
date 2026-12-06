"use client";

import {
  Bell,
  Copy,
  Eye,
  MessageCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isNotificationCategory,
  isNotificationChannel,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  placeholdersForCategory,
  validateNotificationTemplateContent,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationTemplate,
} from "@/lib/notification-templates";

const categoryLabels: Record<NotificationCategory, string> = {
  general: "General",
  student: "Student & Family",
  attendance: "Attendance",
  fees: "Fees",
  results: "Results",
};
const channelLabels: Record<NotificationChannel, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  in_app: "In-App Notification",
};
const channelLimits: Record<NotificationChannel, number> = {
  sms: 1600,
  whatsapp: 4096,
  in_app: 2000,
};
const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#061D42] focus:ring-2 focus:ring-blue-100";

type Draft = {
  id: string | null;
  template_name: string;
  channel: NotificationChannel;
  category: NotificationCategory;
  title: string;
  body: string;
};

class NotificationRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "NotificationRequestError";
  }
}

function blankDraft(
  channel: NotificationChannel = "sms",
  category: NotificationCategory = "general"
): Draft {
  return {
    id: null,
    template_name: "",
    channel,
    category,
    title: "",
    body: "",
  };
}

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
  let result: T & { error?: string };
  try {
    result = (await response.json()) as T & { error?: string };
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) {
    throw new NotificationRequestError(
      result.error || "The request could not be completed.",
      response.status
    );
  }
  return result;
}

function duplicateTemplateName(name: string, copyNumber: number) {
  const suffix = copyNumber === 1 ? " copy" : ` copy ${copyNumber}`;
  const prefix = name.slice(0, 100 - suffix.length).trimEnd();
  return `${prefix}${suffix}`;
}

function previewBody(body: string) {
  const samples: Record<string, string> = {
    student_name: "Ayesha Khan",
    student_id: "TCSS-2026-0142",
    father_name: "Muhammad Khan",
    father_mobile: "+92 300 1234567",
    class_name: "Grade 6",
    section_name: "A",
    fee_amount: "PKR 5,000",
    due_date: "25 November 2026",
    paid_amount: "PKR 5,000",
    receipt_number: "RCPT-2026-00142",
    exam_name: "Term Assessment",
    result_grade: "A",
    attendance_date: "11 November 2026",
    school_name: "The Creative Schooling System™",
  };
  return body.replace(/\{([a-z_]+)\}/g, (token, key: string) => samples[key] ?? token);
}

function formatLimit(channel: NotificationChannel) {
  switch (channel) {
    case "sms":
      return "1,600 characters maximum (editor safety limit; actual segment/encoding rules depend on a future provider).";
    case "whatsapp":
      return "4,096 characters maximum (editor safety limit; not an approval or provider-delivery guarantee).";
    case "in_app":
      return "2,000 characters maximum; a title up to 120 characters is required.";
  }
}

function isTemplate(value: unknown): value is NotificationTemplate {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "template_name" in value &&
    "channel" in value &&
    "category" in value &&
    "body" in value
  );
}

export default function NotificationDesignStudio() {
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [filterChannel, setFilterChannel] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [searchText, setSearchText] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canManage, setCanManage] = useState<boolean | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const availablePlaceholders = useMemo(
    () => placeholdersForCategory(draft.category),
    [draft.category]
  );
  const validatedContent = validateNotificationTemplateContent({
    channel: draft.channel,
    category: draft.category,
    title: draft.title,
    body: draft.body,
  });
  const bodyLimit = channelLimits[draft.channel];

  const loadTemplates = useCallback(
    async (filters?: { channel?: string; category?: string; q?: string }) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        if (filters?.channel) params.set("channel", filters.channel);
        if (filters?.category) params.set("category", filters.category);
        if (filters?.q?.trim()) params.set("q", filters.q.trim());
        const result = await requestJson<{
          templates: NotificationTemplate[];
          can_manage: unknown;
          has_more: boolean;
        }>(`/api/notification-templates${params.size ? `?${params}` : ""}`);
        if (typeof result.can_manage !== "boolean") {
          throw new Error("The template API did not return a valid management permission.");
        }
        const rows = Array.isArray(result.templates)
          ? result.templates.filter(isTemplate)
          : [];
        setTemplates(rows);
        setCanManage(result.can_manage);
        setHasMore(result.has_more === true);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load notification templates."
        );
        setTemplates([]);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadTemplates(), 0);
    return () => window.clearTimeout(timer);
  }, [loadTemplates]);

  useEffect(() => {
    if (!editorOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditorOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editorOpen]);

  const startNew = () => {
    setDraft(blankDraft());
    setError("");
    setNotice("");
    setPreviewMode(false);
    setEditorOpen(true);
  };

  const selectTemplate = (template: NotificationTemplate) => {
    setDraft({
      id: template.id,
      template_name: template.template_name,
      channel: template.channel,
      category: template.category,
      title: template.title || "",
      body: template.body,
    });
    setError("");
    setNotice("");
    setPreviewMode(false);
    setEditorOpen(true);
  };

  const saveTemplate = async (duplicate = false) => {
    if (canManage !== true || saving) return;
    const name = draft.template_name.trim();
    if (!name || !validatedContent) {
      setError(
        "Complete a valid template name and message. Check the channel/category, title, character limit, and placeholders."
      );
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const creating = !draft.id || duplicate;
      let result: { template: NotificationTemplate };
      if (duplicate) {
        let copyNumber = 1;
        while (true) {
          try {
            result = await requestJson<{ template: NotificationTemplate }>(
              "/api/notification-templates",
              {
                method: "POST",
                body: JSON.stringify({
                  template_name: duplicateTemplateName(name, copyNumber),
                  channel: draft.channel,
                  category: draft.category,
                  title: validatedContent.title,
                  body: validatedContent.body,
                }),
              }
            );
            break;
          } catch (cause) {
            if (
              !(cause instanceof NotificationRequestError) ||
              cause.status !== 409 ||
              copyNumber >= 20
            ) {
              throw cause;
            }
            copyNumber += 1;
          }
        }
      } else {
        result = await requestJson<{ template: NotificationTemplate }>(
          creating
            ? "/api/notification-templates"
            : `/api/notification-templates/${encodeURIComponent(draft.id!)}`
          ,
          {
            method: creating ? "POST" : "PATCH",
            body: JSON.stringify({
              template_name: name,
              channel: draft.channel,
              category: draft.category,
              title: validatedContent.title,
              body: validatedContent.body,
            }),
          }
        );
      }
      selectTemplate(result.template);
      setNotice(duplicate ? "Template duplicated." : creating ? "Template created." : "Template saved.");
      await loadTemplates({
        channel: filterChannel,
        category: filterCategory,
        q: searchText,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the template.");
    } finally {
      setSaving(false);
    }
  };

  const setDefault = async () => {
    if (!draft.id || canManage !== true || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ template: NotificationTemplate }>(
        `/api/notification-templates/${encodeURIComponent(draft.id)}`,
        { method: "PATCH", body: JSON.stringify({ is_default: true }) }
      );
      selectTemplate(result.template);
      setNotice("Default template updated for this channel and category.");
      await loadTemplates({
        channel: filterChannel,
        category: filterCategory,
        q: searchText,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to set the default template.");
    } finally {
      setSaving(false);
    }
  };

  const deleteTemplate = async () => {
    if (!draft.id || canManage !== true || saving) return;
    if (!window.confirm(`Delete "${draft.template_name}"? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await requestJson<{ success: boolean }>(
        `/api/notification-templates/${encodeURIComponent(draft.id)}`,
        { method: "DELETE" }
      );
      setDraft(blankDraft());
      setEditorOpen(false);
      setPreviewMode(false);
      setNotice("Template deleted.");
      await loadTemplates({
        channel: filterChannel,
        category: filterCategory,
        q: searchText,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete the template.");
    } finally {
      setSaving(false);
    }
  };

  const insertPlaceholder = (placeholder: string) => {
    setDraft((current) => ({
      ...current,
      body: `${current.body}${current.body && !/\s$/.test(current.body) ? " " : ""}{${placeholder}}`,
    }));
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadTemplates({
      channel: filterChannel,
      category: filterCategory,
      q: searchText,
    });
  };

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-3 py-4 text-[#17233B] sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <header className="flex flex-col justify-between gap-4 rounded-2xl bg-[#061D42] p-5 text-white shadow-lg sm:flex-row sm:items-center sm:p-7">
          <div className="flex items-start gap-4">
            <Image src="/logo.png" alt="TCSS logo" width={52} height={52} className="rounded-lg bg-white p-1" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">The Creative Schooling System™</p>
              <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Notification Design Studio</h1>
              <p className="mt-1 text-sm text-blue-100">Create and manage message templates. In-App sending is available in Compose; external delivery is not implemented.</p>
            </div>
          </div>
          <button type="button" onClick={startNew} className="inline-flex items-center gap-2 self-start rounded-lg bg-[#FFA928] px-4 py-2.5 text-sm font-bold text-[#061D42] hover:bg-orange-300"><Plus size={16} /> Create Template</button>
        </header>

        <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
          <strong>Template management only.</strong> No SMS or WhatsApp messages are sent. Provider setup, WhatsApp approvals, consent, opt-out and delivery tracking require separate future work.
        </div>
        {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
        {canManage === false && !loading && !error && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your account can view templates but does not have template management permission.</div>}

        <form onSubmit={submitSearch} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[1fr_1fr_minmax(180px,1.5fr)_auto_auto] lg:items-end">
          <label className="text-xs font-semibold text-slate-600">Channel
            <select className={`${inputClass} mt-1`} value={filterChannel} onChange={(event) => setFilterChannel(event.target.value)}>
              <option value="">All channels</option>
              {NOTIFICATION_CHANNELS.map((channel) => <option key={channel} value={channel}>{channelLabels[channel]}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Category
            <select className={`${inputClass} mt-1`} value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)}>
              <option value="">All categories</option>
              {NOTIFICATION_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Search templates
            <input className={`${inputClass} mt-1`} maxLength={100} value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Name or message text" />
          </label>
          <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white"><Search size={15} /> Search</button>
          <button type="button" onClick={() => void loadTemplates({ channel: filterChannel, category: filterCategory, q: searchText })} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-50"><RefreshCw size={15} /> Refresh</button>
        </form>

        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.7fr)]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <div><h2 className="font-extrabold text-[#061D42]">Saved templates</h2><p className="mt-1 text-xs text-slate-500">{templates.length} shown{hasMore ? " · more available; refine filters" : ""}</p></div>
              <span className="rounded-full bg-slate-100 p-2 text-[#061D42]"><Bell size={16} /></span>
            </div>
            {loading ? <div className="space-y-3 p-4" aria-label="Loading templates"><div className="h-14 animate-pulse rounded-lg bg-slate-100" /><div className="h-14 animate-pulse rounded-lg bg-slate-100" /><div className="h-14 animate-pulse rounded-lg bg-slate-100" /></div>
              : templates.length ? <div className="max-h-[680px] divide-y divide-slate-100 overflow-y-auto">
                {templates.map((item) => (
                  <button key={item.id} type="button" onClick={() => selectTemplate(item)} className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${draft.id === item.id ? "border-l-4 border-[#FFA928] bg-blue-50/60" : ""}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-bold text-[#061D42]">{item.template_name}</span>
                      {item.is_default && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Default</span>}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold text-slate-500">
                      <span className="rounded bg-slate-100 px-2 py-1">{channelLabels[item.channel]}</span>
                      <span className="rounded bg-slate-100 px-2 py-1">{categoryLabels[item.category]}</span>
                    </span>
                    <span className="mt-2 block truncate text-xs text-slate-500">{item.title ? `${item.title} · ` : ""}{item.body}</span>
                  </button>
                ))}
              </div>
              : <div className="px-5 py-12 text-center"><MessageSquareText className="mx-auto text-slate-300" size={30} /><p className="mt-3 text-sm font-bold text-slate-700">No templates found</p><p className="mt-1 text-xs text-slate-500">Create a template or adjust your filters.</p></div>}
          </section>

          {editorOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-3 sm:items-center sm:p-6"
            onClick={(event) => {
              if (event.target === event.currentTarget) setEditorOpen(false);
            }}
          >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-template-editor-title"
            className="w-full max-w-[1200px] rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6"
          >
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
              <div><h2 id="notification-template-editor-title" className="text-lg font-extrabold text-[#061D42]">{draft.id ? "Edit notification template" : "Create notification template"}</h2><p className="mt-1 text-xs text-slate-500">Channel and category are fixed after saving; duplicate to create a template in another scope.</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPreviewMode((value) => !value)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"><Eye size={14} /> {previewMode ? "Edit message" : "Preview"}</button>
                {draft.id && <button type="button" onClick={() => void saveTemplate(true)} disabled={canManage !== true || saving} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50"><Copy size={14} /> Duplicate</button>}
                <button type="button" onClick={() => setEditorOpen(false)} aria-label="Close template editor" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><X size={16} /></button>
              </div>
            </div>

            {previewMode ? (
              <div className="mx-auto my-6 max-w-xl">
                <div className="rounded-2xl border border-slate-200 bg-[#F4F6FA] p-5">
                  <div className="mb-4 flex items-center gap-3">
                    <Image src="/logo.png" alt="TCSS logo" width={40} height={40} className="rounded-md bg-white p-1" />
                    <div><p className="text-sm font-extrabold text-[#061D42]">The Creative Schooling System™</p><p className="text-[11px] text-slate-500">A Project of RHB Group · Preview only</p></div>
                  </div>
                  <article className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${draft.channel === "sms" ? "rounded-bl-sm" : ""}`}>
                    {draft.title && <h3 className="mb-2 text-sm font-extrabold text-[#061D42]">{previewBody(draft.title)}</h3>}
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{previewBody(draft.body) || "Your message preview will appear here."}</p>
                    <p className="mt-3 text-right text-[10px] text-slate-400">{channelLabels[draft.channel]} · sample values only</p>
                  </article>
                  <p className="mt-3 text-center text-[11px] text-slate-500">Preview values are illustrative; no real recipient data is loaded or sent.</p>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 pt-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(250px,0.9fr)]">
                <div className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-600">Template name
                    <input autoFocus className={`${inputClass} mt-1`} maxLength={100} value={draft.template_name} onChange={(event) => setDraft((current) => ({ ...current, template_name: event.target.value }))} placeholder="e.g. Fee due reminder" />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600">Channel
                      <select className={`${inputClass} mt-1`} disabled={Boolean(draft.id)} value={draft.channel} onChange={(event) => {
                        const channel = event.target.value;
                        if (!isNotificationChannel(channel)) return;
                        setDraft((current) => ({ ...current, channel, title: channel === "in_app" ? current.title : "" }));
                      }}>
                        {NOTIFICATION_CHANNELS.map((channel) => <option key={channel} value={channel}>{channelLabels[channel]}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">Category
                      <select className={`${inputClass} mt-1`} disabled={Boolean(draft.id)} value={draft.category} onChange={(event) => {
                        const category = event.target.value;
                        if (isNotificationCategory(category)) setDraft((current) => ({ ...current, category }));
                      }}>
                        {NOTIFICATION_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
                      </select>
                    </label>
                  </div>

                  {draft.channel === "in_app" && <label className="block text-xs font-semibold text-slate-600">Notification title
                    <input className={`${inputClass} mt-1`} required maxLength={120} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="Notification title" />
                  </label>}
                  <label className="block text-xs font-semibold text-slate-600">Message body
                    <textarea className={`${inputClass} mt-1 min-h-40 resize-y leading-6`} required maxLength={bodyLimit} value={draft.body} onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} placeholder="Write the message and insert supported placeholders." />
                  </label>
                  <div className="flex flex-wrap items-start justify-between gap-2 text-[11px] text-slate-500">
                    <p>{draft.body.length}/{bodyLimit} characters · {formatLimit(draft.channel)}</p>
                    {validatedContent ? <span className="font-bold text-emerald-700">Valid for {categoryLabels[draft.category]}</span> : <span className="font-bold text-amber-700">Check message, title, or placeholder support</span>}
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <button type="button" onClick={() => void saveTemplate()} disabled={canManage !== true || saving || !validatedContent || !draft.template_name.trim()} className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Save size={15} /> {saving ? "Saving…" : draft.id ? "Save changes" : "Save template"}</button>
                    {draft.id && <button type="button" onClick={() => void setDefault()} disabled={canManage !== true || saving || templates.some((item) => item.id === draft.id && item.is_default)} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-bold disabled:opacity-50">{templates.some((item) => item.id === draft.id && item.is_default) ? "Default template" : "Set as default"}</button>}
                    {draft.id && <button type="button" onClick={() => void deleteTemplate()} disabled={canManage !== true || saving} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50"><Trash2 size={14} /> Delete</button>}
                    <button type="button" onClick={startNew} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-600">Clear</button>
                  </div>
                </div>

                <aside className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center gap-2">
                      {draft.channel === "sms" ? <MessageSquareText size={17} className="text-[#061D42]" /> : draft.channel === "whatsapp" ? <MessageCircle size={17} className="text-emerald-600" /> : <Bell size={17} className="text-[#FFA928]" />}
                      <h3 className="text-sm font-extrabold text-[#061D42]">{channelLabels[draft.channel]} validation</h3>
                    </div>
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-600">
                      <li>Plain text and allowlisted placeholders only.</li>
                      <li>{formatLimit(draft.channel)}</li>
                      {draft.channel === "in_app" && <li>A title is required; external messaging approval does not apply here.</li>}
                      {draft.channel === "whatsapp" && <li>Saving a draft does not create an approved WhatsApp provider template.</li>}
                      {draft.channel === "sms" && <li>Segment count and encoding depend on a future provider and final rendered message.</li>}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div><h3 className="text-sm font-extrabold text-[#061D42]">Supported placeholders</h3><p className="mt-1 text-[11px] text-slate-500">Verified sources · {categoryLabels[draft.category]}</p></div>
                      <Send size={16} className="text-[#FFA928]" />
                    </div>
                    <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                      {availablePlaceholders.map((item) => (
                        <div key={item.key} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 p-2.5">
                          <div className="min-w-0">
                            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-[#061D42]">{`{${item.key}}`}</code>
                            <p className="mt-1 text-xs font-semibold text-slate-700">{item.label}</p>
                            <p className="mt-0.5 text-[10px] leading-4 text-slate-500">{item.source}</p>
                          </div>
                          <button type="button" onClick={() => insertPlaceholder(item.key)} title={`Insert {${item.key}}`} aria-label={`Insert ${item.key}`} className="shrink-0 rounded-md border border-slate-200 p-1.5 text-[#061D42] hover:bg-slate-50"><Plus size={13} /></button>
                        </div>
                      ))}
                      {!availablePlaceholders.length && <p className="text-xs text-slate-500">No placeholders available for this category.</p>}
                    </div>
                    <p className="mt-3 border-t border-slate-100 pt-3 text-[10px] leading-4 text-slate-500">Placeholder values are not loaded in this template editor. Future sending must resolve each value from the documented source under its own authorization.</p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
                    Sample preview values (including grades, amounts, and receipt numbers) are fictional display examples only. They are never saved as recipient records or delivery history.
                  </div>
                </aside>
              </div>
            )}
          </section>
          </div>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
          <span>Notification templates are stored independently from result-card, ID-document, and receipt designs.</span>
          <span>{hasMore ? "More than 200 results: narrow channel/category/search filters." : "No notification is sent or scheduled by this studio."}</span>
        </footer>
      </div>
    </main>
  );
}
