"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  Filter,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";

type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

type LeaveChild = {
  id?: string;
  student_id?: string;
  admission_number?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
};

type LeaveApplication = {
  id: string;
  parent_id?: string;
  submitted_by?: string;
  leave_type?: string;
  start_date?: string;
  end_date?: string;
  reason?: string;
  attachment_path?: string | null;
  attachment_url?: string | null;
  leave_status?: LeaveStatus | string;
  admin_remarks?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at?: string;
  updated_at?: string;
  parent?: {
    id?: string;
    father_name?: string;
    mother_name?: string;
    primary_phone?: string;
    secondary_phone?: string;
    email?: string;
    address?: string;
  };
  profile?: {
    full_name?: string;
    email?: string;
    phone?: string;
  };
  children?: LeaveChild[];
  [key: string]: unknown;
};

type Summary = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
};

const EMPTY_SUMMARY: Summary = {
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  cancelled: 0,
};

function formatDate(value?: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function getParentName(application: LeaveApplication) {
  return (
    application.profile?.full_name ||
    application.parent?.father_name ||
    application.parent?.mother_name ||
    "Parent"
  );
}

function getChildren(application: LeaveApplication): LeaveChild[] {
  return Array.isArray(application.children) ? application.children : [];
}

function getChildName(child: LeaveChild) {
  return (
    child.full_name ||
    [child.first_name, child.last_name].filter(Boolean).join(" ") ||
    "Student"
  );
}

function getStatus(status?: string) {
  switch (status?.toLowerCase()) {
    case "approved":
      return {
        label: "Approved",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: CheckCircle2,
      };
    case "rejected":
      return {
        label: "Rejected",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        icon: XCircle,
      };
    case "cancelled":
      return {
        label: "Cancelled",
        className: "bg-slate-100 text-slate-600 border-slate-200",
        icon: XCircle,
      };
    default:
      return {
        label: "Pending",
        className: "bg-amber-50 text-amber-700 border-amber-200",
        icon: Clock3,
      };
  }
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
  description,
}: {
  title: string;
  value: number;
  icon: typeof FileText;
  color: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#061D42]">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-400">{description}</p>
        </div>
        <div className={`rounded-xl p-3 ${color}`}>
          <Icon size={22} />
        </div>
      </div>
    </div>
  );
}

export default function ParentLeaveManagementPage() {
  const [applications, setApplications] = useState<LeaveApplication[]>([]);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selected, setSelected] = useState<LeaveApplication | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [decision, setDecision] = useState<"approved" | "rejected" | null>(
    null
  );
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const fetchApplications = useCallback(async () => {
    const response = await fetch("/api/admin/parent-leave", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.error || result.message || "Unable to load leave applications."
      );
    }

    return {
      rows: Array.isArray(result.applications) ? result.applications : [],
      summary: result.summary || EMPTY_SUMMARY,
    };
  }, []);

  const loadApplications = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const { rows, summary: nextSummary } = await fetchApplications();
        setApplications(rows);
        setSummary(nextSummary);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchApplications]
  );

  useEffect(() => {
    let active = true;

    fetchApplications()
      .then(({ rows, summary: nextSummary }) => {
        if (!active) return;
        setApplications(rows);
        setSummary(nextSummary);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Something went wrong.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchApplications]);

  const filteredApplications = useMemo(() => {
    const term = search.trim().toLowerCase();

    return applications.filter((application) => {
      const status = (application.leave_status || "pending").toLowerCase();

      if (statusFilter !== "all" && status !== statusFilter) {
        return false;
      }

      if (!term) return true;

      const parent = application.parent || {};
      const profile = application.profile || {};
      const children = getChildren(application);

      const searchable = [
        getParentName(application),
        parent.father_name,
        parent.mother_name,
        parent.primary_phone,
        parent.secondary_phone,
        parent.email,
        profile.email,
        profile.phone,
        application.leave_type,
        application.reason,
        application.leave_status,
        ...children.flatMap((child) => [
          getChildName(child),
          child.admission_number,
        ]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchable.includes(term);
    });
  }, [applications, search, statusFilter]);

  const openDetails = async (application: LeaveApplication) => {
    setSelected(application);
    setDecision(null);
    setRemarks(application.admin_remarks || "");
    setActionError("");
    setNotice("");
    setDetailLoading(true);

    try {
      const response = await fetch(
        `/api/admin/parent-leave/${encodeURIComponent(application.id)}`,
        {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error || result.message || "Unable to load application details."
        );
      }

      if (result.application) {
        setSelected(result.application);
        setRemarks(result.application.admin_remarks || "");
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to load details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetails = () => {
    if (saving) return;

    setSelected(null);
    setDecision(null);
    setRemarks("");
    setActionError("");
    setDetailLoading(false);
  };

  const submitDecision = async () => {
    if (!selected || !decision) return;

    setSaving(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/admin/parent-leave/${encodeURIComponent(selected.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            decision,
            admin_remarks: remarks.trim(),
          }),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error || result.message || "Unable to update application."
        );
      }

      setNotice(
        decision === "approved"
          ? "Leave application approved successfully."
          : "Leave application rejected successfully."
      );

      setDecision(null);

      await loadApplications(true);

      setSelected((current) =>
        current
          ? {
              ...current,
              leave_status: decision,
              admin_remarks: remarks.trim(),
              reviewed_at: new Date().toISOString(),
            }
          : null
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to update application."
      );
    } finally {
      setSaving(false);
    }
  };

  const pendingCount = applications.filter(
    (item) => (item.leave_status || "").toLowerCase() === "pending"
  ).length;

  return (
    <main className="min-h-screen bg-[#F5F7FB] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        {/* Page Header */}
        <div className="overflow-hidden rounded-3xl bg-[#061D42] shadow-lg">
          <div className="relative px-6 py-7 sm:px-8 sm:py-9">
            <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full border-[35px] border-white/5" />
            <div className="absolute -bottom-28 right-48 h-64 w-64 rounded-full border-[30px] border-[#FFA928]/10" />

            <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#FFD18A]">
                  <ShieldCheck size={14} />
                  SUPER ADMIN CONTROL PANEL
                </div>

                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Parent Leave Management
                </h1>

                <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100/75">
                  Review parent leave applications, check student details,
                  and manage approval decisions from one place.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
                  <p className="text-xs text-blue-100/70">Awaiting review</p>
                  <p className="mt-1 text-2xl font-bold text-[#FFA928]">
                    {pendingCount}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void loadApplications(true)}
                  disabled={refreshing || loading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFA928] px-4 py-3 text-sm font-bold text-[#061D42] shadow-sm transition hover:bg-[#ffbb50] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw
                    size={17}
                    className={refreshing ? "animate-spin" : ""}
                  />
                  Refresh
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Notifications */}
        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <AlertCircle size={19} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Unable to load applications</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void loadApplications()}
                className="mt-2 font-semibold underline"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {/* Statistics */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Applications"
            value={summary.total ?? applications.length}
            icon={FileText}
            color="bg-blue-50 text-blue-700"
            description="All submitted applications"
          />
          <StatCard
            title="Pending Review"
            value={summary.pending ?? pendingCount}
            icon={Clock3}
            color="bg-amber-50 text-amber-700"
            description="Waiting for your decision"
          />
          <StatCard
            title="Approved"
            value={summary.approved ?? 0}
            icon={CheckCircle2}
            color="bg-emerald-50 text-emerald-700"
            description="Approved leave applications"
          />
          <StatCard
            title="Rejected"
            value={summary.rejected ?? 0}
            icon={XCircle}
            color="bg-rose-50 text-rose-700"
            description="Rejected leave applications"
          />
        </section>

        {/* Applications */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#061D42]">
                Leave Applications
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Review and manage submitted parent requests.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 sm:w-72">
                <Search
                  size={17}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search parent, student..."
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#FFA928] focus:bg-white focus:ring-2 focus:ring-[#FFA928]/20"
                />
              </div>

              <div className="relative sm:w-48">
                <Filter
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-sm font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 sm:px-6">
            <span>
              Showing{" "}
              <strong className="text-slate-800">
                {filteredApplications.length}
              </strong>{" "}
              of{" "}
              <strong className="text-slate-800">
                {applications.length}
              </strong>{" "}
              applications
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FFA928]" />
              Pending applications require review
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 size={30} className="animate-spin text-[#FFA928]" />
              <p className="text-sm font-medium">
                Loading leave applications...
              </p>
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="flex min-h-72 flex-col items-center justify-center px-5 text-center">
              <div className="rounded-2xl bg-slate-100 p-4 text-slate-400">
                <CalendarDays size={30} />
              </div>
              <h3 className="mt-4 font-bold text-[#061D42]">
                No Applications Found
              </h3>
              <p className="mt-1 max-w-sm text-sm text-slate-500">
                {applications.length === 0
                  ? "Parent leave applications will appear here when parents submit them."
                  : "Try changing your search or status filter."}
              </p>
              {(search || statusFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                  }}
                  className="mt-4 text-sm font-semibold text-[#0A3974] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[950px] text-left">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-4 font-semibold">Parent</th>
                      <th className="px-5 py-4 font-semibold">Children</th>
                      <th className="px-5 py-4 font-semibold">Leave Type</th>
                      <th className="px-5 py-4 font-semibold">Leave Dates</th>
                      <th className="px-5 py-4 font-semibold">Submitted</th>
                      <th className="px-5 py-4 font-semibold">Status</th>
                      <th className="px-6 py-4 text-right font-semibold">
                        Action
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {filteredApplications.map((application) => {
                      const status = getStatus(application.leave_status);
                      const StatusIcon = status.icon;
                      const children = getChildren(application);

                      return (
                        <tr
                          key={application.id}
                          className="transition hover:bg-blue-50/30"
                        >
                          <td className="px-6 py-4">
                            <p className="font-semibold text-[#061D42]">
                              {getParentName(application)}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {application.parent?.primary_phone ||
                                application.profile?.phone ||
                                "No phone provided"}
                            </p>
                          </td>

                          <td className="px-5 py-4">
                            <div className="flex items-center gap-2 text-sm text-slate-700">
                              <Users size={15} className="text-slate-400" />
                              <span>
                                {children.length > 0
                                  ? children.map(getChildName).join(", ")
                                  : "—"}
                              </span>
                            </div>
                            {children[0]?.admission_number && (
                              <p className="mt-1 text-xs text-slate-400">
                                {children[0].admission_number}
                              </p>
                            )}
                          </td>

                          <td className="px-5 py-4">
                            <span className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700">
                              {application.leave_type || "General"}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <p className="text-sm font-medium text-slate-700">
                              {formatDate(application.start_date)}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              to {formatDate(application.end_date)}
                            </p>
                          </td>

                          <td className="px-5 py-4 text-sm text-slate-500">
                            {formatDate(application.created_at)}
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold ${status.className}`}
                            >
                              <StatusIcon size={13} />
                              {status.label}
                            </span>
                          </td>

                          <td className="px-6 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => void openDetails(application)}
                              className="inline-flex items-center gap-2 rounded-xl border border-[#061D42]/10 bg-white px-3.5 py-2 text-xs font-bold text-[#061D42] shadow-sm transition hover:border-[#FFA928] hover:bg-[#FFF8EC]"
                            >
                              <Eye size={15} />
                              View Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="grid gap-3 p-4 lg:hidden">
                {filteredApplications.map((application) => {
                  const status = getStatus(application.leave_status);
                  const StatusIcon = status.icon;
                  const children = getChildren(application);

                  return (
                    <article
                      key={application.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#061D42]">
                            {getParentName(application)}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {application.parent?.primary_phone ||
                              application.profile?.phone ||
                              "No phone provided"}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${status.className}`}
                        >
                          <StatusIcon size={12} />
                          {status.label}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                        <div>
                          <p className="text-[11px] text-slate-400">
                            Leave Type
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-700">
                            {application.leave_type || "General"}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Dates</p>
                          <p className="mt-1 text-sm font-semibold text-slate-700">
                            {formatDate(application.start_date)}
                          </p>
                          <p className="text-xs text-slate-500">
                            to {formatDate(application.end_date)}
                          </p>
                        </div>
                        <div className="col-span-2">
                          <p className="text-[11px] text-slate-400">
                            Children
                          </p>
                          <p className="mt-1 text-sm font-medium text-slate-700">
                            {children.length
                              ? children.map(getChildName).join(", ")
                              : "—"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-xs text-slate-400">
                          Submitted: {formatDate(application.created_at)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void openDetails(application)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#061D42] px-3 py-2 text-xs font-semibold text-white"
                        >
                          <Eye size={14} />
                          View
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Details Modal */}
        {selected && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#061D42]/60 p-3 backdrop-blur-sm sm:p-6"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDetails();
            }}
          >
            <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-4 bg-[#061D42] px-5 py-5 sm:px-7">
                <div>
                  <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFA928]">
                    <FileText size={14} />
                    LEAVE APPLICATION DETAILS
                  </div>
                  <h2 className="text-xl font-bold text-white">
                    Application Review
                  </h2>
                  <p className="mt-1 text-xs text-blue-100/70">
                    ID: {selected.id}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeDetails}
                  disabled={saving}
                  aria-label="Close details"
                  className="rounded-xl border border-white/15 bg-white/10 p-2 text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="overflow-y-auto p-5 sm:p-7">
                {detailLoading ? (
                  <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-slate-500">
                    <Loader2
                      size={28}
                      className="animate-spin text-[#FFA928]"
                    />
                    <p className="text-sm">Loading application details...</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {actionError && (
                      <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                        <AlertCircle size={17} className="mt-0.5 shrink-0" />
                        {actionError}
                      </div>
                    )}

                    {notice && (
                      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
                        <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                        {notice}
                      </div>
                    )}

                    {/* Parent Information */}
                    <section>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]">
                        <Users size={17} className="text-[#C17A12]" />
                        Parent Information
                      </h3>

                      <div className="grid gap-3 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-slate-400">Parent Name</p>
                          <p className="mt-1 font-semibold text-slate-800">
                            {getParentName(selected)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Father Name</p>
                          <p className="mt-1 font-medium text-slate-700">
                            {selected.parent?.father_name || "—"}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Mother Name</p>
                          <p className="mt-1 font-medium text-slate-700">
                            {selected.parent?.mother_name || "—"}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Phone</p>
                          <p className="mt-1 flex items-center gap-2 font-medium text-slate-700">
                            <Phone size={14} className="text-slate-400" />
                            {selected.parent?.primary_phone ||
                              selected.profile?.phone ||
                              "—"}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Email</p>
                          <p className="mt-1 flex items-center gap-2 break-all font-medium text-slate-700">
                            <Mail size={14} className="shrink-0 text-slate-400" />
                            {selected.parent?.email ||
                              selected.profile?.email ||
                              "—"}
                          </p>
                        </div>

                        <div className="sm:col-span-2">
                          <p className="text-xs text-slate-400">Address</p>
                          <p className="mt-1 flex items-start gap-2 font-medium text-slate-700">
                            <MapPin
                              size={14}
                              className="mt-0.5 shrink-0 text-slate-400"
                            />
                            {selected.parent?.address || "—"}
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* Leave Information */}
                    <section>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]">
                        <CalendarDays size={17} className="text-[#C17A12]" />
                        Leave Information
                      </h3>

                      <div className="grid gap-3 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-slate-400">Leave Type</p>
                          <p className="mt-1 font-semibold capitalize text-slate-800">
                            {selected.leave_type || "General"}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Current Status</p>
                          <div className="mt-1">
                            {(() => {
                              const status = getStatus(selected.leave_status);
                              const StatusIcon = status.icon;
                              return (
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${status.className}`}
                                >
                                  <StatusIcon size={13} />
                                  {status.label}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Start Date</p>
                          <p className="mt-1 font-semibold text-slate-800">
                            {formatDate(selected.start_date)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">End Date</p>
                          <p className="mt-1 font-semibold text-slate-800">
                            {formatDate(selected.end_date)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Submitted On</p>
                          <p className="mt-1 font-medium text-slate-700">
                            {formatDate(selected.created_at)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-slate-400">Reviewed On</p>
                          <p className="mt-1 font-medium text-slate-700">
                            {formatDate(selected.reviewed_at ?? undefined)}
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* Children */}
                    <section>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]">
                        <Users size={17} className="text-[#C17A12]" />
                        Related Students
                      </h3>

                      {getChildren(selected).length > 0 ? (
                        <div className="space-y-2">
                          {getChildren(selected).map((child, index) => (
                            <div
                              key={child.id || child.student_id || index}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                            >
                              <div>
                                <p className="font-semibold text-slate-800">
                                  {getChildName(child)}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  Admission No: {child.admission_number || "—"}
                                </p>
                              </div>
                              <span className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
                                Student {index + 1}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                          No linked student details available.
                        </p>
                      )}
                    </section>

                    {/* Reason */}
                    <section>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]">
                        <MessageSquare
                          size={17}
                          className="text-[#C17A12]"
                        />
                        Reason for Leave
                      </h3>
                      <div className="whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-7 text-slate-700">
                        {selected.reason || "No reason provided."}
                      </div>
                    </section>

                    {/* Attachment */}
                    <section>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]">
                        <Paperclip size={17} className="text-[#C17A12]" />
                        Supporting Attachment
                      </h3>

                      {selected.attachment_url ? (
                        <a
                          href={selected.attachment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                        >
                          <span className="flex items-center gap-2">
                            <FileText size={19} />
                            View / Open Attachment
                          </span>
                          <Eye size={17} />
                        </a>
                      ) : (
                        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                          No attachment submitted.
                        </p>
                      )}
                    </section>

                    {/* Admin Remarks */}
                    <section>
                      <label
                        htmlFor="admin-remarks"
                        className="mb-3 flex items-center gap-2 text-sm font-bold text-[#061D42]"
                      >
                        <MessageSquare
                          size={17}
                          className="text-[#C17A12]"
                        />
                        Admin Remarks
                      </label>

                      <textarea
                        id="admin-remarks"
                        value={remarks}
                        onChange={(event) => setRemarks(event.target.value)}
                        maxLength={5000}
                        rows={4}
                        disabled={selected.leave_status !== "pending" || saving}
                        placeholder="Write your remarks for the parent..."
                        className="w-full resize-y rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100 disabled:text-slate-500"
                      />
                      <p className="mt-1 text-right text-xs text-slate-400">
                        {remarks.length}/5000
                      </p>
                    </section>

                    {/* Review Actions */}
                    {selected.leave_status === "pending" ? (
                      <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
                        <div className="mb-4">
                          <h3 className="font-bold text-[#061D42]">
                            Review Decision
                          </h3>
                          <p className="mt-1 text-xs leading-5 text-slate-500">
                            Select an action to approve or reject this
                            application. Your remarks will be saved with the
                            decision.
                          </p>
                        </div>

                        {!decision ? (
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDecision("approved");
                                setActionError("");
                              }}
                              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                            >
                              <CheckCircle2 size={18} />
                              Approve Application
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setDecision("rejected");
                                setActionError("");
                              }}
                              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700"
                            >
                              <XCircle size={18} />
                              Reject Application
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
                              You are about to{" "}
                              <strong
                                className={
                                  decision === "approved"
                                    ? "text-emerald-700"
                                    : "text-rose-700"
                                }
                              >
                                {decision}
                              </strong>{" "}
                              this parent leave application.
                            </div>

                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setDecision(null)}
                                className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                              >
                                Go Back
                              </button>

                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void submitDecision()}
                                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 ${
                                  decision === "approved"
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : "bg-rose-600 hover:bg-rose-700"
                                }`}
                              >
                                {saving ? (
                                  <Loader2 size={17} className="animate-spin" />
                                ) : decision === "approved" ? (
                                  <CheckCircle2 size={17} />
                                ) : (
                                  <XCircle size={17} />
                                )}
                                {saving
                                  ? "Saving..."
                                  : `Confirm ${decision === "approved" ? "Approval" : "Rejection"}`}
                              </button>
                            </div>
                          </div>
                        )}
                      </section>
                    ) : (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm font-semibold text-slate-700">
                          This application has already been reviewed.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          The review decision cannot be changed from this
                          screen.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-7">
                <span className="text-xs text-slate-400">
                  The Creative Schooling System
                </span>
                <button
                  type="button"
                  onClick={closeDetails}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}