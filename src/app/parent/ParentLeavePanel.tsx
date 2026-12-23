"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";

type ParentLeaveChild = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  admission_number?: string | null;
  admission_no?: string | null;
  [key: string]: unknown;
};

type LeaveStudent = {
  id?: string;
  student_id?: string;
  student?: {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    full_name?: string | null;
    admission_number?: string | null;
  } | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  admission_number?: string | null;
};

type ParentLeaveRequest = {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  leave_status: "pending" | "approved" | "rejected" | "cancelled" | string;
  admin_remarks?: string | null;
  attachment_url?: string | null;
  attachment_path?: string | null;
  created_at: string;
  students?: LeaveStudent[];
  parent_leave_request_students?: LeaveStudent[];
};

type ApiResponse = {
  requests?: ParentLeaveRequest[];
  data?: ParentLeaveRequest[] | { requests?: ParentLeaveRequest[] };
  leave_requests?: ParentLeaveRequest[];
  error?: string;
  message?: string;
};

const LEAVE_TYPES = [
  "Sick Leave",
  "Medical Appointment",
  "Family Emergency",
  "Personal Leave",
  "Travel",
  "Other",
];

function childLabel(child: ParentLeaveChild) {
  const name =
    child.full_name ||
    [child.first_name, child.last_name].filter(Boolean).join(" ") ||
    "Student";
  const admission = child.admission_number || child.admission_no;
  return admission ? `${name} · ${admission}` : name;
}

function requestStudents(request: ParentLeaveRequest): LeaveStudent[] {
  return request.students || request.parent_leave_request_students || [];
}

function studentLabel(student: LeaveStudent) {
  const source = student.student || student;
  return (
    source.full_name ||
    [source.first_name, source.last_name].filter(Boolean).join(" ") ||
    "Linked student"
  );
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function statusClasses(status: string) {
  switch (status.toLowerCase()) {
    case "approved":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "rejected":
      return "bg-red-50 text-red-700 ring-red-200";
    case "cancelled":
      return "bg-slate-100 text-slate-600 ring-slate-200";
    default:
      return "bg-amber-50 text-amber-800 ring-amber-200";
  }
}

function statusIcon(status: string) {
  switch (status.toLowerCase()) {
    case "approved":
      return <CheckCircle2 size={14} />;
    case "rejected":
      return <XCircle size={14} />;
    default:
      return <Clock3 size={14} />;
  }
}

async function readApiResponse(response: Response): Promise<ApiResponse> {
  const body = (await response.json().catch(() => ({}))) as ApiResponse;
  if (!response.ok) {
    throw new Error(body.error || body.message || "The request could not be completed.");
  }
  return body;
}

function extractRequests(body: ApiResponse): ParentLeaveRequest[] {
  if (Array.isArray(body.requests)) return body.requests;
  if (Array.isArray(body.leave_requests)) return body.leave_requests;
  if (Array.isArray(body.data)) return body.data;
  if (body.data && Array.isArray(body.data.requests)) return body.data.requests;
  return [];
}

async function fetchLeaveRequests(): Promise<ParentLeaveRequest[]> {
  const response = await fetch("/api/parent/leave", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  const body = await readApiResponse(response);
  return extractRequests(body);
}

export default function ParentLeavePanel({
  children,
}: {
  children: ParentLeaveChild[];
}) {
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [leaveType, setLeaveType] = useState("Sick Leave");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);

  const [requests, setRequests] = useState<ParentLeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadRequests = useCallback(async () => {
    setPageError("");
    try {
      const nextRequests = await fetchLeaveRequests();
      setRequests(nextRequests);
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Unable to load leave history."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchLeaveRequests()
      .then((nextRequests) => {
        if (!active) return;
        setRequests(nextRequests);
        setPageError("");
      })
      .catch((error) => {
        if (!active) return;
        setPageError(
          error instanceof Error ? error.message : "Unable to load leave history."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedChildren = useMemo(
    () => children.filter((child) => selectedStudentIds.includes(child.id)),
    [children, selectedStudentIds]
  );

  function toggleStudent(studentId: string) {
    setSelectedStudentIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId]
    );
  }

  async function submitLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPageError("");
    setSuccessMessage("");

    if (selectedStudentIds.length === 0) {
      setPageError("Please select at least one child.");
      return;
    }
    if (endDate < startDate) {
      setPageError("The end date cannot be earlier than the start date.");
      return;
    }
    if (reason.trim().length === 0) {
      setPageError("Please enter a reason for the leave.");
      return;
    }
    if (attachment && attachment.size > 10 * 1024 * 1024) {
      setPageError("The attachment must be 10 MB or smaller.");
      return;
    }
    if (
      attachment &&
      !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(
        attachment.type
      )
    ) {
      setPageError("Please attach a PDF, JPG, PNG, or WebP file.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.set("leave_type", leaveType);
      formData.set("start_date", startDate);
      formData.set("end_date", endDate);
      formData.set("reason", reason.trim());
      formData.set("student_ids", JSON.stringify(selectedStudentIds));
      if (attachment) formData.set("attachment", attachment);

      const response = await fetch("/api/parent/leave", {
        method: "POST",
        body: formData,
      });
      const body = await readApiResponse(response);

      setSuccessMessage(body.message || "Your leave application has been submitted.");
      setSelectedStudentIds([]);
      setLeaveType("Sick Leave");
      setStartDate("");
      setEndDate("");
      setReason("");
      setAttachment(null);

      const fileInput = document.getElementById(
        "parent-leave-attachment"
      ) as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";

      await loadRequests();
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : "Unable to submit your leave application."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#061D42] via-[#0b2d58] to-[#123968] p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border-[30px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-20 right-1/3 h-40 w-40 rounded-full bg-[#FFA928]/10 blur-2xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[2px] text-amber-300">
              Parent Services
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              Leave Management
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              Submit a leave application for one or more of your linked children
              and follow its review status.
            </p>
          </div>
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-amber-300">
            <CalendarDays size={27} />
          </div>
        </div>
      </section>

      {pageError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          {pageError}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"
        >
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          {successMessage}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
            <FileText size={19} />
          </span>
          <div>
            <h3 className="text-base font-extrabold text-[#061D42]">
              New Leave Application
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Complete the details below. Applications are submitted as Pending.
            </p>
          </div>
        </div>

        {children.length === 0 ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            No linked children are available on this parent account. Please
            contact the school administration.
          </p>
        ) : (
          <form onSubmit={submitLeave} className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Select Child / Children
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {children.map((child) => {
                  const checked = selectedStudentIds.includes(child.id);
                  return (
                    <label
                      key={child.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors ${
                        checked
                          ? "border-[#FFA928] bg-amber-50"
                          : "border-slate-200 bg-white hover:border-blue-200"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(child.id)}
                        className="h-4 w-4 accent-[#061D42]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-[#061D42]">
                          {childLabel(child)}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          {checked ? "Included in this application" : "Select this child"}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {selectedChildren.length > 0 && (
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  {selectedChildren.length} child
                  {selectedChildren.length === 1 ? "" : "ren"} selected
                </p>
              )}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-xs font-bold text-slate-600">
                Leave Type
                <select
                  value={leaveType}
                  onChange={(event) => setLeaveType(event.target.value)}
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-medium text-[#061D42] outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-amber-100"
                >
                  {LEAVE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-slate-600">
                Start Date
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium text-[#061D42] outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-amber-100"
                />
              </label>

              <label className="block text-xs font-bold text-slate-600">
                End Date
                <input
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium text-[#061D42] outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-amber-100"
                />
              </label>
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Reason for Leave
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                rows={4}
                maxLength={3000}
                placeholder="Please explain the reason for this leave application..."
                className="mt-1.5 block w-full resize-y rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium text-[#061D42] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#FFA928] focus:ring-2 focus:ring-amber-100"
              />
              <span className="mt-1 block text-right text-[10px] font-medium text-slate-400">
                {reason.length}/3000
              </span>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Supporting Attachment <span className="font-medium text-slate-400">(Optional)</span>
              <span className="mt-1.5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3">
                <Paperclip size={18} className="text-[#061D42]" />
                <input
                  id="parent-leave-attachment"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(event) =>
                    setAttachment(event.target.files?.[0] || null)
                  }
                  className="min-w-0 flex-1 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#061D42] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#0a2b5f]"
                />
              </span>
              <span className="mt-1.5 block text-[10px] font-medium text-slate-400">
                PDF, JPG, PNG or WebP · Maximum 10 MB
              </span>
              {attachment && (
                <span className="mt-1 block break-all text-xs font-semibold text-slate-600">
                  Selected: {attachment.name}
                </span>
              )}
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs leading-5 text-slate-500">
                Your application will be sent to the school for review.
              </p>
              <button
                type="submit"
                disabled={submitting || children.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0a2b5f] disabled:cursor-wait disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={16} />
                )}
                {submitting ? "Submitting..." : "Submit Application"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#061D42]">
              My Leave Applications
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Application history, current status and school remarks
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadRequests();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-sm font-semibold text-slate-500">
            <Loader2 size={18} className="mr-2 animate-spin" />
            Loading leave history...
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <CalendarDays size={28} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-bold text-[#061D42]">
              No leave applications yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Your submitted applications will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((request) => {
              const linkedStudents = requestStudents(request);
              const status = request.leave_status || "pending";
              return (
                <article
                  key={request.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {request.leave_type}
                      </p>
                      <h4 className="mt-1 text-sm font-extrabold text-[#061D42]">
                        {formatDate(request.start_date)} – {formatDate(request.end_date)}
                      </h4>
                      <p className="mt-1 text-xs text-slate-500">
                        Submitted {formatDate(request.created_at)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-extrabold capitalize ring-1 ${statusClasses(status)}`}
                    >
                      {statusIcon(status)}
                      {status}
                    </span>
                  </div>

                  {linkedStudents.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {linkedStudents.map((student, index) => (
                        <span
                          key={student.id || student.student_id || `${request.id}-${index}`}
                          className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#123968]"
                        >
                          {studentLabel(student)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 rounded-xl bg-slate-50 p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Reason
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {request.reason}
                    </p>
                  </div>

                  {request.admin_remarks && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                        School Administration Remarks
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-amber-950">
                        {request.admin_remarks}
                      </p>
                    </div>
                  )}

                  {request.attachment_url && (
                    <a
                      href={request.attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-[#123968] underline underline-offset-4 hover:text-amber-700"
                    >
                      <Paperclip size={14} />
                      View Attachment
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}