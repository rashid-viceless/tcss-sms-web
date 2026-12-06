"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  Plus,
  Search,
  RefreshCw,
  Eye,
  Pencil,
  Trash2,
  CheckCircle2,
  Circle,
  X,
  Save,
  GraduationCap,
  AlertCircle,
  Clock,
  ShieldCheck,
  Loader2,
  CalendarCheck,
  Info,
  Power,
} from "lucide-react";

type AcademicSession = {
  id: string;
  session_name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at?: string;
};

type ApiResponse = {
  success?: boolean;
  message?: string;
  error?: string;
  sessions?: AcademicSession[];
  active_session?: AcademicSession | null;
  total_sessions?: number;
  session?: AcademicSession;
};

type ModalType = "create" | "edit" | "view" | "activate" | "delete" | null;

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10";

const labelClass =
  "mb-2 block text-sm font-semibold text-slate-700";

function formatDate(date: string) {
  if (!date) return "—";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getErrorMessage(data: ApiResponse) {
  return data.error || data.message || "Something went wrong. Please try again.";
}

export default function AcademicSessionsPage() {
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [activeSession, setActiveSession] =
    useState<AcademicSession | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const [modal, setModal] = useState<ModalType>(null);
  const [selectedSession, setSelectedSession] =
    useState<AcademicSession | null>(null);

  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [form, setForm] = useState({
    session_name: "",
    start_date: "",
    end_date: "",
    auto_copy: true,
    source_session_id: "",
  });

  async function loadSessions() {
    setLoading(true);

    try {
      const response = await fetch("/api/academic-sessions", {
        method: "GET",
        cache: "no-store",
      });

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(getErrorMessage(data));
      }

      const sessionList = data.sessions || [];

      setSessions(sessionList);
      setActiveSession(
        data.active_session ||
          sessionList.find((session) => session.is_active) ||
          null
      );
    } catch (error) {
      setNotification({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to load academic sessions.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    const fetchSessions = async () => {
      if (!active) return;
      await loadSessions();
    };

    void fetchSessions();

    return () => {
      active = false;
    };
  }, []);

  const filteredSessions = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return sessions;

    return sessions.filter((session) =>
      session.session_name.toLowerCase().includes(query)
    );
  }, [sessions, search]);

  const inactiveCount = sessions.filter(
    (session) => !session.is_active
  ).length;

  function openCreateModal() {
    setSelectedSession(null);

    setForm({
      session_name: "",
      start_date: "",
      end_date: "",
      auto_copy: true,
      source_session_id: activeSession?.id || "",
    });

    setModal("create");
  }

  function openEditModal(session: AcademicSession) {
    setSelectedSession(session);

    setForm({
      session_name: session.session_name,
      start_date: session.start_date,
      end_date: session.end_date,
      auto_copy: false,
      source_session_id: "",
    });

    setModal("edit");
  }

  function closeModal() {
    if (saving) return;

    setModal(null);
    setSelectedSession(null);
  }

  function showSuccess(message: string) {
    setNotification({ type: "success", message });

    window.setTimeout(() => {
      setNotification(null);
    }, 4500);
  }

  function showError(message: string) {
    setNotification({ type: "error", message });

    window.setTimeout(() => {
      setNotification(null);
    }, 6000);
  }

  async function handleCreate() {
    if (!form.session_name.trim()) {
      showError("Please enter an academic session name.");
      return;
    }

    if (!form.start_date || !form.end_date) {
      showError("Please select both start date and end date.");
      return;
    }

    if (form.end_date <= form.start_date) {
      showError("End date must be after the start date.");
      return;
    }

    if (form.auto_copy && !form.source_session_id) {
      showError("Please select a source session for automatic copy.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/academic-sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          session_name: form.session_name.trim(),
          start_date: form.start_date,
          end_date: form.end_date,
          auto_copy: form.auto_copy,
          ...(form.auto_copy
            ? { source_session_id: form.source_session_id }
            : {}),
        }),
      });

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(getErrorMessage(data));
      }

      setModal(null);

      showSuccess(
        data.message || "Academic session created successfully."
      );

      await loadSessions();
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Unable to create academic session."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit() {
    if (!selectedSession) return;

    if (!form.session_name.trim()) {
      showError("Please enter an academic session name.");
      return;
    }

    if (!form.start_date || !form.end_date) {
      showError("Please select both start date and end date.");
      return;
    }

    if (form.end_date <= form.start_date) {
      showError("End date must be after the start date.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/academic-sessions", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: selectedSession.id,
          session_name: form.session_name.trim(),
          start_date: form.start_date,
          end_date: form.end_date,
        }),
      });

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(getErrorMessage(data));
      }

      setModal(null);
      showSuccess(data.message || "Academic session updated successfully.");

      await loadSessions();
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Unable to update academic session."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleActivate() {
    if (!selectedSession) return;

    setSaving(true);

    try {
      const response = await fetch("/api/academic-sessions", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: selectedSession.id,
          is_active: true,
        }),
      });

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(getErrorMessage(data));
      }

      setModal(null);

      showSuccess(
        data.message || "Active academic session changed successfully."
      );

      await loadSessions();
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Unable to activate academic session."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!selectedSession) return;

    setSaving(true);

    try {
      const response = await fetch(
        `/api/academic-sessions?id=${encodeURIComponent(
          selectedSession.id
        )}`,
        {
          method: "DELETE",
        }
      );

      const data: ApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(getErrorMessage(data));
      }

      setModal(null);

      showSuccess(data.message || "Academic session deleted successfully.");

      await loadSessions();
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Unable to delete academic session."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f5f6fa] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-600">
              <CalendarRange size={16} />
              School Administration
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-[#14243d] md:text-3xl">
              Academic Session Management
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
              Manage academic years, configure sessions, and control
              your school&apos;s active academic period.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => void loadSessions()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                size={17}
                className={loading ? "animate-spin" : ""}
              />
              Refresh
            </button>

            <button
              onClick={openCreateModal}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#14243d] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-slate-900/10 transition hover:bg-[#203858]"
            >
              <Plus size={18} />
              Create Session
            </button>
          </div>
        </div>

        {/* Notification */}
        {notification && (
          <div
            className={`mb-6 flex items-start gap-3 rounded-xl border p-4 ${
              notification.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {notification.type === "success" ? (
              <CheckCircle2 size={20} className="mt-0.5 shrink-0" />
            ) : (
              <AlertCircle size={20} className="mt-0.5 shrink-0" />
            )}

            <p className="flex-1 text-sm font-medium">
              {notification.message}
            </p>

            <button
              onClick={() => setNotification(null)}
              className="opacity-60 hover:opacity-100"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Statistics */}
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Total Sessions
                </p>
                <h2 className="mt-2 text-3xl font-extrabold text-[#14243d]">
                  {loading ? "—" : sessions.length}
                </h2>
              </div>

              <div className="rounded-2xl bg-blue-50 p-3 text-blue-700">
                <CalendarDays size={25} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              All academic sessions
            </p>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Active Session
                </p>
                <h2 className="mt-2 text-xl font-extrabold text-emerald-700">
                  {loading
                    ? "Loading..."
                    : activeSession?.session_name || "Not Set"}
                </h2>
              </div>

              <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-700">
                <CalendarCheck size={25} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Currently selected academic session
            </p>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Inactive Sessions
                </p>
                <h2 className="mt-2 text-3xl font-extrabold text-amber-600">
                  {loading ? "—" : inactiveCount}
                </h2>
              </div>

              <div className="rounded-2xl bg-amber-50 p-3 text-amber-600">
                <Clock size={25} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Available for future activation
            </p>
          </div>
        </div>

        {/* Active Session Banner */}
        {activeSession && (
          <div className="mb-8 overflow-hidden rounded-2xl bg-[#14243d] p-6 text-white shadow-lg md:p-7">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div className="flex items-start gap-4">
                <div className="rounded-xl bg-white/10 p-3 text-amber-400">
                  <ShieldCheck size={28} />
                </div>

                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-amber-400">
                      Currently Active
                    </span>

                    <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-[10px] font-bold uppercase text-emerald-300">
                      Active
                    </span>
                  </div>

                  <h2 className="text-2xl font-extrabold">
                    {activeSession.session_name}
                  </h2>

                  <p className="mt-2 text-sm text-slate-300">
                    {formatDate(activeSession.start_date)} —{" "}
                    {formatDate(activeSession.end_date)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 px-5 py-4">
                <p className="text-xs text-slate-400">
                  Academic Year Status
                </p>
                <p className="mt-1 text-sm font-bold text-emerald-300">
                  <CheckCircle2
                    size={15}
                    className="mr-1 inline"
                  />
                  System Active
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Sessions Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center md:p-6">
            <div>
              <h2 className="text-lg font-extrabold text-[#14243d]">
                All Academic Sessions
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                View and manage your academic session records.
              </p>
            </div>

            <div className="relative w-full md:max-w-xs">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search session..."
                className={`${inputClass} pl-10`}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3">
              <Loader2
                size={32}
                className="animate-spin text-amber-500"
              />
              <p className="text-sm text-slate-500">
                Loading academic sessions...
              </p>
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
              <div className="mb-4 rounded-2xl bg-slate-100 p-4 text-slate-400">
                <CalendarRange size={32} />
              </div>

              <h3 className="font-bold text-slate-700">
                No Academic Sessions Found
              </h3>

              <p className="mt-2 max-w-sm text-sm text-slate-400">
                {search
                  ? "No sessions match your search."
                  : "Create your first academic session to get started."}
              </p>

              {!search && (
                <button
                  onClick={openCreateModal}
                  className="mt-5 rounded-xl bg-[#14243d] px-5 py-3 text-sm font-bold text-white"
                >
                  <Plus size={16} className="mr-2 inline" />
                  Create Session
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left">
                  <thead className="bg-slate-50">
                    <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-6 py-4">Academic Session</th>
                      <th className="px-6 py-4">Start Date</th>
                      <th className="px-6 py-4">End Date</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {filteredSessions.map((session) => (
                      <tr
                        key={session.id}
                        className="transition hover:bg-slate-50/70"
                      >
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-[#14243d]/5 p-2.5 text-[#14243d]">
                              <GraduationCap size={20} />
                            </div>

                            <div>
                              <p className="font-bold text-slate-800">
                                {session.session_name}
                              </p>

                              <p className="mt-1 text-xs text-slate-400">
                                Academic Year
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-5 text-sm text-slate-600">
                          {formatDate(session.start_date)}
                        </td>

                        <td className="px-6 py-5 text-sm text-slate-600">
                          {formatDate(session.end_date)}
                        </td>

                        <td className="px-6 py-5">
                          {session.is_active ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                              <CheckCircle2 size={14} />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">
                              <Circle size={12} />
                              Inactive
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              title="View Session"
                              onClick={() => {
                                setSelectedSession(session);
                                setModal("view");
                              }}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                            >
                              <Eye size={17} />
                            </button>

                            <button
                              title="Edit Session"
                              onClick={() => openEditModal(session)}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pencil size={17} />
                            </button>

                            {!session.is_active && (
                              <>
                                <button
                                  title="Set Active"
                                  onClick={() => {
                                    setSelectedSession(session);
                                    setModal("activate");
                                  }}
                                  className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700"
                                >
                                  <Power size={17} />
                                </button>

                                <button
                                  title="Delete Session"
                                  onClick={() => {
                                    setSelectedSession(session);
                                    setModal("delete");
                                  }}
                                  className="rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 size={17} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Session Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {filteredSessions.map((session) => (
                  <div key={session.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-[#14243d]/5 p-2.5 text-[#14243d]">
                          <GraduationCap size={21} />
                        </div>

                        <div>
                          <h3 className="font-bold text-slate-800">
                            {session.session_name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatDate(session.start_date)} —{" "}
                            {formatDate(session.end_date)}
                          </p>
                        </div>
                      </div>

                      {session.is_active ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                          Active
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
                          Inactive
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        onClick={() => {
                          setSelectedSession(session);
                          setModal("view");
                        }}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
                      >
                        <Eye size={14} className="mr-1 inline" />
                        View
                      </button>

                      <button
                        onClick={() => openEditModal(session)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
                      >
                        <Pencil size={14} className="mr-1 inline" />
                        Edit
                      </button>

                      {!session.is_active && (
                        <>
                          <button
                            onClick={() => {
                              setSelectedSession(session);
                              setModal("activate");
                            }}
                            className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700"
                          >
                            <Power size={14} className="mr-1 inline" />
                            Activate
                          </button>

                          <button
                            onClick={() => {
                              setSelectedSession(session);
                              setModal("delete");
                            }}
                            className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600"
                          >
                            <Trash2 size={14} className="mr-1 inline" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-xs text-slate-400">
            Showing {filteredSessions.length} of {sessions.length} academic
            sessions
          </div>
        </div>

        {/* Create / Edit Modal */}
        {(modal === "create" || modal === "edit") && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm">
            <div className="my-auto w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 bg-[#14243d] px-6 py-5 text-white">
                <div>
                  <h2 className="text-lg font-extrabold">
                    {modal === "create"
                      ? "Create Academic Session"
                      : "Edit Academic Session"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Configure your academic year details.
                  </p>
                </div>

                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <X size={21} />
                </button>
              </div>

              <div className="space-y-5 p-6">
                <div>
                  <label className={labelClass}>
                    Academic Session Name *
                  </label>

                  <input
                    type="text"
                    value={form.session_name}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        session_name: event.target.value,
                      })
                    }
                    placeholder="Example: 2028–2029"
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Start Date *</label>
                    <input
                      type="date"
                      value={form.start_date}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          start_date: event.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>End Date *</label>
                    <input
                      type="date"
                      value={form.end_date}
                      min={form.start_date || undefined}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          end_date: event.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                {modal === "create" && (
                  <>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={form.auto_copy}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              auto_copy: event.target.checked,
                            })
                          }
                          className="mt-1 h-4 w-4 accent-amber-600"
                        />

                        <span>
                          <span className="block text-sm font-bold text-slate-800">
                            Copy Previous Session Configuration
                          </span>

                          <span className="mt-1 block text-xs leading-5 text-slate-600">
                            Automatically copy classes, sections, subjects,
                            and fee structures from another session.
                          </span>
                        </span>
                      </label>
                    </div>

                    {form.auto_copy && (
                      <div>
                        <label className={labelClass}>
                          Copy Configuration From *
                        </label>

                        <select
                          value={form.source_session_id}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              source_session_id: event.target.value,
                            })
                          }
                          className={inputClass}
                        >
                          <option value="">
                            Select source academic session
                          </option>

                          {sessions.map((session) => (
                            <option
                              key={session.id}
                              value={session.id}
                            >
                              {session.session_name}
                              {session.is_active ? " (Active)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                      <div className="flex items-start gap-3">
                        <Info
                          size={19}
                          className="mt-0.5 shrink-0 text-blue-600"
                        />

                        <div>
                          <p className="text-sm font-bold text-blue-900">
                            Automatic Copy Information
                          </p>

                          <p className="mt-1 text-xs leading-5 text-blue-800">
                            Classes, sections, class subjects, and fee
                            structures will be copied with new IDs.
                            Students, attendance, examination results,
                            invoices, and financial transactions will
                            not be copied.
                          </p>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {modal === "edit" && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <p className="text-xs leading-5 text-blue-800">
                      Editing session details will not copy or remove
                      existing academic records.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  onClick={() =>
                    modal === "create"
                      ? void handleCreate()
                      : void handleEdit()
                  }
                  disabled={saving}
                  className="rounded-xl bg-[#14243d] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#203858] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? (
                    <>
                      <Loader2
                        size={16}
                        className="mr-2 inline animate-spin"
                      />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save size={16} className="mr-2 inline" />
                      {modal === "create"
                        ? "Create Session"
                        : "Save Changes"}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* View Modal */}
        {modal === "view" && selectedSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between bg-[#14243d] px-6 py-5 text-white">
                <div>
                  <h2 className="text-lg font-extrabold">
                    Session Details
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Academic session overview
                  </p>
                </div>

                <button
                  onClick={closeModal}
                  className="rounded-lg p-2 text-white/70 hover:bg-white/10"
                >
                  <X size={21} />
                </button>
              </div>

              <div className="p-6">
                <div className="mb-5 flex items-center gap-4">
                  <div className="rounded-2xl bg-amber-50 p-4 text-amber-600">
                    <GraduationCap size={30} />
                  </div>

                  <div>
                    <h3 className="text-xl font-extrabold text-[#14243d]">
                      {selectedSession.session_name}
                    </h3>

                    <span
                      className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${
                        selectedSession.is_active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {selectedSession.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                    <span className="text-sm text-slate-500">
                      Start Date
                    </span>
                    <span className="text-sm font-bold text-slate-800">
                      {formatDate(selectedSession.start_date)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                    <span className="text-sm text-slate-500">
                      End Date
                    </span>
                    <span className="text-sm font-bold text-slate-800">
                      {formatDate(selectedSession.end_date)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="mb-2 text-xs font-semibold text-slate-500">
                      Session ID
                    </p>
                    <p className="break-all font-mono text-xs text-slate-700">
                      {selectedSession.id}
                    </p>
                  </div>

                  {selectedSession.created_at && (
                    <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                      <span className="text-sm text-slate-500">
                        Created On
                      </span>
                      <span className="text-sm font-bold text-slate-800">
                        {new Date(
                          selectedSession.created_at
                        ).toLocaleDateString("en-GB")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 bg-slate-50 p-4 text-right">
                <button
                  onClick={closeModal}
                  className="rounded-xl bg-[#14243d] px-6 py-3 text-sm font-bold text-white"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Activate Confirmation */}
        {modal === "activate" && selectedSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Power size={27} />
              </div>

              <h2 className="text-xl font-extrabold text-[#14243d]">
                Activate Academic Session?
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                You are about to activate{" "}
                <strong className="text-slate-800">
                  {selectedSession.session_name}
                </strong>
                . The previously active session will become inactive.
              </p>

              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs leading-5 text-amber-800">
                  The active session controls which academic session
                  is used by session-aware school modules.
                </p>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-600"
                >
                  Cancel
                </button>

                <button
                  onClick={() => void handleActivate()}
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? "Activating..." : "Yes, Activate"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation */}
        {modal === "delete" && selectedSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                <Trash2 size={27} />
              </div>

              <h2 className="text-xl font-extrabold text-[#14243d]">
                Delete Academic Session?
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Are you sure you want to delete{" "}
                <strong className="text-slate-800">
                  {selectedSession.session_name}
                </strong>
                ?
              </p>

              <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4">
                <p className="text-xs leading-5 text-red-700">
                  For data protection, the system only allows deletion
                  of inactive sessions that have no linked academic
                  records. Sessions containing records cannot be deleted.
                </p>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-600"
                >
                  Cancel
                </button>

                <button
                  onClick={() => void handleDelete()}
                  disabled={saving}
                  className="rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {saving ? "Deleting..." : "Yes, Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center justify-between gap-2 text-xs text-slate-400 sm:flex-row">
          <p>
            The Creative Schooling System™
          </p>

          <p className="flex items-center gap-1">
            <ShieldCheck size={13} />
            Academic Session Management
          </p>
        </div>
      </div>
    </main>
  );
}