"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  MessageSquareWarning,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

export type ParentComplaintChild = {
  id: string;
  admission_number?: string | null;
  first_name?: string | null;
  last_name?: string | null;
};

type ComplaintRecord = {
  id: string;
  student_id: string | null;
  category: string | null;
  subject: string;
  description: string;
  status: string;
  priority: string | null;
  admin_reply: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string | null;
  student_name: string | null;
};

const CATEGORIES = [
  "Academics",
  "Teachers & Staff",
  "Fees & Billing",
  "Transport",
  "Attendance",
  "Facilities",
  "Other",
] as const;

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-PK", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusBadge(status: string) {
  const normalized = status.toLowerCase().replaceAll(" ", "_");
  if (["resolved", "closed"].includes(normalized)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (["in_review", "in_progress", "processing"].includes(normalized)) {
    return "border-blue-200 bg-blue-50 text-blue-800";
  }
  if (["rejected", "dismissed"].includes(normalized)) {
    return "border-red-200 bg-red-50 text-red-800";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function normalizeComplaints(payload: unknown): ComplaintRecord[] {
  const raw = Array.isArray(payload)
    ? payload
    : typeof payload === "object" &&
        payload !== null &&
        Array.isArray((payload as { complaints?: unknown }).complaints)
      ? (payload as { complaints: unknown[] }).complaints
      : typeof payload === "object" &&
          payload !== null &&
          Array.isArray((payload as { data?: unknown }).data)
        ? (payload as { data: unknown[] }).data
        : [];

  const records: ComplaintRecord[] = [];

  for (let idx = 0; idx < raw.length; idx += 1) {
    const item = raw[idx];
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    const studentObj =
      typeof row.student === "object" && row.student !== null
        ? (row.student as Record<string, unknown>)
        : null;

    const studentName =
      typeof row.student_name === "string"
        ? row.student_name
        : studentObj
          ? [studentObj.first_name, studentObj.last_name]
              .filter(
                (p): p is string => typeof p === "string" && Boolean(p.trim())
              )
              .join(" ") || null
          : null;

    records.push({
      id: String(row.id ?? `complaint-${idx}`),
      student_id: typeof row.student_id === "string" ? row.student_id : null,
      category: typeof row.category === "string" ? row.category : "General",
      subject:
        typeof row.subject === "string" && row.subject.trim()
          ? row.subject
          : typeof row.title === "string" && row.title.trim()
            ? row.title
            : "Complaint",
      description:
        typeof row.description === "string"
          ? row.description
          : typeof row.message === "string"
            ? row.message
            : "",
      status: typeof row.status === "string" ? row.status : "pending",
      priority: typeof row.priority === "string" ? row.priority : null,
      admin_reply:
        typeof row.admin_reply === "string"
          ? row.admin_reply
          : typeof row.response === "string"
            ? row.response
            : null,
      resolution_notes:
        typeof row.resolution_notes === "string"
          ? row.resolution_notes
          : null,
      created_at:
        typeof row.created_at === "string"
          ? row.created_at
          : new Date().toISOString(),
      updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
      student_name: studentName,
    });
  }

  return records;
}

export default function ParentComplaintPanel({
  children = [],
}: {
  children?: ParentComplaintChild[];
}) {
  const childOptions = useMemo(
    () =>
      children.map((child) => ({
        id: child.id,
        label:
          [child.first_name, child.last_name]
            .filter((part): part is string => Boolean(part && part.trim()))
            .join(" ")
            .trim() || "Student",
        admissionNumber: child.admission_number || "",
      })),
    [children]
  );

  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedComplaint, setSelectedComplaint] =
    useState<ComplaintRecord | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [studentId, setStudentId] = useState(childOptions[0]?.id || "");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState("");

  useEffect(() => {
    if (!studentId && childOptions[0]?.id) {
      setStudentId(childOptions[0].id);
    }
  }, [childOptions, studentId]);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/parent/complaints", {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to load complaints."
        );
        setComplaints([]);
        return;
      }

      setComplaints(normalizeComplaints(result));
    } catch {
      setError("Network error while loading complaints.");
      setComplaints([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  const filteredComplaints = useMemo(() => {
    if (statusFilter === "all") return complaints;
    return complaints.filter(
      (item) => item.status.toLowerCase().replaceAll(" ", "_") === statusFilter
    );
  }, [complaints, statusFilter]);

  const counts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    for (const item of complaints) {
      const normalized = item.status.toLowerCase().replaceAll(" ", "_");
      if (["resolved", "closed"].includes(normalized)) resolved += 1;
      else open += 1;
    }
    return { total: complaints.length, open, resolved };
  }, [complaints]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");
    setSubmitSuccess("");

    if (!subject.trim() || !description.trim()) {
      setSubmitError("Please enter both subject and complaint details.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/parent/complaints", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId || null,
          category,
          subject: subject.trim(),
          description: description.trim(),
        }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        setSubmitError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to submit complaint."
        );
        return;
      }

      setSubject("");
      setDescription("");
      setFormOpen(false);
      setSubmitSuccess(
        "Your complaint has been submitted to school administration."
      );
      await loadComplaints();
    } catch {
      setSubmitError("Network error while submitting complaint.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Complaints
          </p>
          <p className="mt-1.5 text-2xl font-black text-[#061D42]">
            {counts.total}
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Open / In Review
          </p>
          <p className="mt-1.5 text-2xl font-black text-amber-600">
            {counts.open}
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Resolved
          </p>
          <p className="mt-1.5 text-2xl font-black text-emerald-700">
            {counts.resolved}
          </p>
        </article>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-[#A65B00]">
              <MessageSquareWarning size={20} />
            </span>
            <div>
              <h3 className="font-extrabold text-[#061D42]">
                Parent Complaint Box
              </h3>
              <p className="text-xs text-slate-500">
                Submit concerns and track responses from school management.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadComplaints()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-slate-50"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmitError("");
                setSubmitSuccess("");
                setFormOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#061D42] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a2b5f]"
            >
              <MessageSquarePlus size={15} />
              {formOpen ? "Close Form" : "New Complaint"}
            </button>
          </div>
        </div>

        {submitSuccess && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800"
          >
            <CheckCircle2 size={17} className="shrink-0" />
            {submitSuccess}
          </div>
        )}

        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700">
                Child (Optional)
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#061D42] outline-none focus:border-[#FFA928]"
                >
                  <option value="">General / All Children</option>
                  {childOptions.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.label}
                      {child.admissionNumber
                        ? ` (${child.admissionNumber})`
                        : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-slate-700">
                Category
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#061D42] outline-none focus:border-[#FFA928]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Subject
              <input
                type="text"
                required
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief title of your complaint"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#061D42] outline-none focus:border-[#FFA928]"
              />
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Details
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue clearly so administration can assist..."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#061D42] outline-none focus:border-[#FFA928]"
              />
            </label>

            {submitError && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700"
              >
                {submitError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a2b5f] disabled:opacity-60"
              >
                <Send size={14} />
                {submitting ? "Submitting..." : "Submit Complaint"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {[
            { id: "all", label: "All" },
            { id: "pending", label: "Pending" },
            { id: "in_review", label: "In Review" },
            { id: "resolved", label: "Resolved" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                statusFilter === tab.id
                  ? "bg-[#FFA928] text-[#061D42]"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-slate-50"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-bold">{error}</p>
                <p className="mt-1 text-xs text-red-700">
                  Make sure{" "}
                  <code className="font-mono">/api/parent/complaints</code> is
                  created and connected to your complaints table.
                </p>
              </div>
            </div>
          ) : filteredComplaints.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 px-5 py-10 text-center">
              <Clock size={26} className="mx-auto text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-500">
                No complaints found in this view.
              </p>
            </div>
          ) : (
            filteredComplaints.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-amber-200 hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-extrabold text-[#061D42]">
                        {item.subject}
                      </h4>
                      {item.category && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {item.category}
                        </span>
                      )}
                      {item.student_name && (
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                          {item.student_name}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap text-sm text-slate-600">
                      {item.description}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      Submitted {formatDate(item.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-[11px] font-bold capitalize ${statusBadge(
                        item.status
                      )}`}
                    >
                      {item.status.replaceAll("_", " ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedComplaint(item)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#061D42] hover:bg-slate-50"
                    >
                      View
                    </button>
                  </div>
                </div>

                {(item.admin_reply || item.resolution_notes) && (
                  <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-slate-700">
                    <span className="font-bold text-[#061D42]">
                      School Response:{" "}
                    </span>
                    {item.admin_reply || item.resolution_notes}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </section>

      {selectedComplaint && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#061D42] px-5 py-4 text-white">
              <h3 className="font-extrabold">{selectedComplaint.subject}</h3>
              <button
                type="button"
                onClick={() => setSelectedComplaint(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3 p-5 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-bold capitalize ${statusBadge(
                    selectedComplaint.status
                  )}`}
                >
                  {selectedComplaint.status.replaceAll("_", " ")}
                </span>
                {selectedComplaint.category && (
                  <span>Category: {selectedComplaint.category}</span>
                )}
                <span>· {formatDate(selectedComplaint.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3.5 text-slate-700">
                {selectedComplaint.description}
              </p>
              {(selectedComplaint.admin_reply ||
                selectedComplaint.resolution_notes) && (
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5">
                  <p className="text-xs font-extrabold text-[#061D42]">
                    Administration Response
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">
                    {selectedComplaint.admin_reply ||
                      selectedComplaint.resolution_notes}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}