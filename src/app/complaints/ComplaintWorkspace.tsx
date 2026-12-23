"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  LoaderCircle,
  Printer,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";

const categories = [
  "General",
  "Fee",
  "Academics",
  "Transport",
  "Facility",
  "Other",
] as const;

const statuses = ["pending", "in_review", "resolved"] as const;
type ComplaintStatus = (typeof statuses)[number];

type Complaint = {
  id: string;
  parent_id: string;
  student_id: string | null;
  student_name: string | null;
  class_name: string | null;
  category: string;
  subject: string;
  message: string;
  status: ComplaintStatus;
  admin_reply: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  parent: {
    id: string;
    full_name: string | null;
    email: string | null;
    phone: string | null;
  } | null;
};

function localDateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function initialFromDate() {
  const today = new Date();
  return localDateInput(new Date(today.getFullYear(), today.getMonth(), 1));
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "—";
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatRangeDate(value: string) {
  if (!value) return "Any date";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
  }).format(date);
}

function parentName(complaint: Complaint) {
  return complaint.parent?.full_name?.trim() || "Parent";
}

function statusLabel(status: ComplaintStatus) {
  return status === "in_review"
    ? "In review"
    : status.charAt(0).toUpperCase() + status.slice(1);
}

function statusClass(status: ComplaintStatus) {
  switch (status) {
    case "in_review":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "resolved":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    default:
      return "border-amber-200 bg-amber-50 text-amber-800";
  }
}

export default function ComplaintWorkspace() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [fromDate, setFromDate] = useState(initialFromDate);
  const [toDate, setToDate] = useState(() => localDateInput(new Date()));
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchComplaints = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        fromDate,
        toDate,
        status,
        category,
      });
      const response = await fetch(`/api/admin/complaints?${query}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload.error || "Unable to load complaints.",
        );
      }
      setComplaints(
        Array.isArray(payload.complaints) ? payload.complaints : [],
      );
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load complaints.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [category, fromDate, status, toDate]);

  const loadComplaints = useCallback((refresh = false) => {
    setLoading(!refresh);
    setRefreshing(refresh);
    setError("");
    void fetchComplaints();
  }, [fetchComplaints]);

  useEffect(() => {
    // Fetching is asynchronous; its state updates follow the network response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchComplaints();
  }, [fetchComplaints]);

  const filteredComplaints = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return complaints;
    return complaints.filter((complaint) =>
      [
        complaint.parent_id,
        parentName(complaint),
        complaint.parent?.email,
        complaint.parent?.phone,
        complaint.student_name,
        complaint.class_name,
        complaint.category,
        complaint.subject,
        complaint.message,
        complaint.status,
        complaint.admin_reply,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(term),
    );
  }, [complaints, search]);

  const updateComplaint = (updated: Complaint) => {
    setComplaints((current) => current.flatMap((item) => {
      if (item.id !== updated.id) return [item];
      if (status !== "all" && updated.status !== status) return [];
      return [{ ...item, ...updated, parent: item.parent }];
    }));
  };

  return (
    <main className="complaints-print-root min-h-screen bg-slate-100 p-4 sm:p-7">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <section className="complaints-no-print rounded-2xl bg-[#061D42] px-5 py-6 text-white shadow-sm sm:px-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-[#FFA928]">
                The Creative Schooling System · Baldia Town Campus
              </p>
              <h1 className="text-2xl font-bold sm:text-3xl">Complaint Box</h1>
              <p className="mt-2 text-sm text-blue-100">
                Review parent concerns, update their status, and reply.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFA928] px-4 py-3 text-sm font-bold text-[#061D42] hover:bg-amber-300"
            >
              <Printer size={18} />
              Print List
            </button>
          </div>
        </section>

        <section className="complaints-no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
            <label className="text-xs font-semibold text-slate-600">
              Start Date
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(event) => setFromDate(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              End Date
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => setToDate(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Status
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800"
              >
                <option value="all">All statuses</option>
                {statuses.map((item) => (
                  <option key={item} value={item}>{statusLabel(item)}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800"
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600 lg:col-span-2">
              Search
              <span className="mt-1 flex items-center rounded-lg border border-slate-300 px-3">
                <Search size={16} className="shrink-0 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Parent, student, subject, message…"
                  className="w-full border-0 px-2 py-2.5 text-sm outline-none"
                />
              </span>
            </label>
            <button
              type="button"
              onClick={() => void loadComplaints(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 lg:col-span-6 lg:justify-self-end"
            >
              {refreshing ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Apply filters / Refresh
            </button>
          </div>
        </section>

        {error && (
          <div className="complaints-no-print flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <section className="complaints-print-summary complaints-print-only">
          <div className="border-b-2 border-slate-900 pb-3 text-center">
            <h1 className="text-2xl font-bold tracking-wide">The Creative SChooling System</h1>
            <p className="mt-1 text-sm font-semibold">Parents Complaint Box</p>
            <p className="mt-1 text-xs">
              Date range: {formatRangeDate(fromDate)} – {formatRangeDate(toDate)}
            </p>
            <p className="mt-1 text-xs">
              Total complaints: {filteredComplaints.length}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="complaints-no-print flex flex-col gap-2 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-2">
              <CalendarDays size={19} className="text-[#061D42]" />
              <h2 className="font-bold text-[#061D42]">
                {filteredComplaints.length} complaint{filteredComplaints.length === 1 ? "" : "s"}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {formatRangeDate(fromDate)} – {formatRangeDate(toDate)}
            </p>
          </div>

          {loading ? (
            <div className="complaints-no-print flex items-center justify-center gap-3 p-12 text-sm text-slate-600">
              <LoaderCircle size={20} className="animate-spin text-[#061D42]" />
              Loading complaints…
            </div>
          ) : filteredComplaints.length === 0 ? (
            <div className="complaints-no-print p-12 text-center text-sm text-slate-500">
              No complaints match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="complaints-table w-full min-w-[1100px] border-collapse text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3">Submitted</th>
                    <th className="px-3 py-3">Parent</th>
                    <th className="px-3 py-3">Student</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Complaint</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Admin Reply</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredComplaints.map((complaint) => (
                    <ComplaintRow
                      key={`${complaint.id}:${complaint.updated_at}`}
                      complaint={complaint}
                      onSaved={updateComplaint}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function ComplaintRow({
  complaint,
  onSaved,
}: {
  complaint: Complaint;
  onSaved: (complaint: Complaint) => void;
}) {
  const [status, setStatus] = useState<ComplaintStatus>(complaint.status);
  const [reply, setReply] = useState(complaint.admin_reply ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/complaints", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: complaint.id,
          status,
          admin_reply: reply.trim(),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.complaint) {
        throw new Error(payload.error || "Unable to save complaint updates.");
      }
      const updated = { ...complaint, ...payload.complaint };
      onSaved(updated);
      setNotice("Saved");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save complaint updates.",
      );
    } finally {
      setSaving(false);
    }
  };

  const student = complaint.student_name
    ? `${complaint.student_name}${complaint.class_name ? ` · ${complaint.class_name}` : ""}`
    : "—";

  return (
    <tr className="complaints-print-row border-t border-slate-100 align-top">
      <td className="whitespace-nowrap px-3 py-4 text-slate-600">{formatDate(complaint.created_at)}</td>
      <td className="px-3 py-4">
        <p className="font-semibold text-slate-800">{parentName(complaint)}</p>
        <p className="mt-1 text-slate-500">{complaint.parent?.email || complaint.parent_id}</p>
        {complaint.parent?.phone && <p className="mt-1 text-slate-500">{complaint.parent.phone}</p>}
      </td>
      <td className="px-3 py-4 text-slate-700">{student}</td>
      <td className="px-3 py-4 text-slate-700">{complaint.category}</td>
      <td className="max-w-[360px] whitespace-normal px-3 py-4">
        <p className="font-bold text-slate-900">{complaint.subject}</p>
        <p className="mt-1 whitespace-pre-wrap leading-5 text-slate-600">{complaint.message}</p>
      </td>
      <td className="min-w-[155px] px-3 py-4">
        <span className={`complaints-print-only rounded-full border px-2.5 py-1 font-bold ${statusClass(status)}`}>
          {statusLabel(status)}
        </span>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as ComplaintStatus)}
          className="complaints-screen-control w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
          aria-label={`Status for ${complaint.subject}`}
        >
          {statuses.map((item) => (
            <option key={item} value={item}>{statusLabel(item)}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="complaints-screen-control mt-2 inline-flex items-center gap-1 rounded-md bg-[#061D42] px-2.5 py-1.5 font-semibold text-white disabled:opacity-50"
        >
          {saving ? <LoaderCircle size={13} className="animate-spin" /> : <Send size={13} />}
          Save update
        </button>
        {error && <p className="complaints-screen-control mt-2 text-[11px] text-red-700">{error}</p>}
        {notice && (
          <p className="complaints-screen-control mt-2 inline-flex items-center gap-1 text-[11px] text-emerald-700">
            <CheckCircle2 size={13} />
            {notice}
          </p>
        )}
      </td>
      <td className="min-w-[240px] px-3 py-4">
        <span className="complaints-print-only whitespace-pre-wrap">{reply.trim() || "—"}</span>
        <textarea
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          maxLength={5000}
          rows={4}
          placeholder="Write a reply for the parent…"
          className="complaints-screen-control w-full resize-y rounded-md border border-slate-300 px-2.5 py-2 text-xs"
          aria-label={`Admin reply for ${complaint.subject}`}
        />
      </td>
    </tr>
  );
}
