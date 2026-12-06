"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Search,
  Plus,
  GraduationCap,
  Layers3,
  Users,
  Pencil,
  X,
  Save,
  RefreshCw,
  Printer,
  Download,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  LayoutGrid,
  Sparkles,
  Building2,
  UsersRound,
} from "lucide-react";

type Section = {
  id: string;
  class_id: string;
  section_name: string;
  capacity: number | null;
  created_at?: string;
};

type SchoolClass = {
  id: string;
  class_name: string;
  class_order: number;
  created_at?: string;
  sections: Section[];
  total_sections: number;
  total_capacity: number;
};

type ModalType = "class" | "section" | null;

const emptyClassForm = {
  id: "",
  class_name: "",
  class_order: "",
};

const emptySectionForm = {
  id: "",
  class_id: "",
  section_name: "",
  capacity: "40",
};

const cardAccents = [
  {
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
    icon: "bg-blue-100",
    dot: "bg-blue-500",
  },
  {
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
    icon: "bg-amber-100",
    dot: "bg-amber-500",
  },
  {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
    icon: "bg-emerald-100",
    dot: "bg-emerald-500",
  },
  {
    bg: "bg-violet-50",
    text: "text-violet-700",
    border: "border-violet-200",
    icon: "bg-violet-100",
    dot: "bg-violet-500",
  },
  {
    bg: "bg-cyan-50",
    text: "text-cyan-700",
    border: "border-cyan-200",
    icon: "bg-cyan-100",
    dot: "bg-cyan-500",
  },
];

export default function ClassesWorkspacePage() {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<ModalType>(null);
  const [editing, setEditing] = useState(false);

  const [classForm, setClassForm] = useState(emptyClassForm);
  const [sectionForm, setSectionForm] = useState(emptySectionForm);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/classes", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
        },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load classes.");
      }

      setClasses(
        Array.isArray(result.classes)
          ? result.classes.map((item: SchoolClass) => ({
              ...item,
              sections: Array.isArray(item.sections)
                ? item.sections
                : [],
              total_sections: item.total_sections || 0,
              total_capacity: item.total_capacity || 0,
            }))
          : []
      );
    } catch (err) {
      console.error("Classes loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Classes & Sections."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadClasses();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loadClasses]);

  const totalSections = useMemo(
    () => classes.reduce((total, item) => total + item.total_sections, 0),
    [classes]
  );

  const totalCapacity = useMemo(
    () => classes.reduce((total, item) => total + item.total_capacity, 0),
    [classes]
  );

  const classesWithoutSections = useMemo(
    () => classes.filter((item) => item.total_sections === 0).length,
    [classes]
  );

  const filteredClasses = useMemo(() => {
    const value = search.trim().toLowerCase();

    if (!value) return classes;

    return classes.filter((item) => {
      const classMatch = item.class_name.toLowerCase().includes(value);

      const sectionMatch = item.sections.some((section) =>
        section.section_name.toLowerCase().includes(value)
      );

      return classMatch || sectionMatch;
    });
  }, [classes, search]);

  const showMessage = (message: string) => {
    setSuccess(message);
    window.setTimeout(() => setSuccess(""), 3500);
  };

  const openAddClass = () => {
    setEditing(false);

    setClassForm({
      ...emptyClassForm,
      class_order: String(
        classes.length
          ? Math.max(...classes.map((item) => item.class_order)) + 1
          : 1
      ),
    });

    setError("");
    setModal("class");
  };

  const openEditClass = (item: SchoolClass) => {
    setEditing(true);

    setClassForm({
      id: item.id,
      class_name: item.class_name,
      class_order: String(item.class_order),
    });

    setError("");
    setModal("class");
  };

  const openAddSection = (classId: string) => {
    setEditing(false);

    setSectionForm({
      ...emptySectionForm,
      class_id: classId,
    });

    setError("");
    setModal("section");
  };

  const openEditSection = (section: Section) => {
    setEditing(true);

    setSectionForm({
      id: section.id,
      class_id: section.class_id,
      section_name: section.section_name,
      capacity: String(section.capacity ?? 40),
    });

    setError("");
    setModal("section");
  };

  const closeModal = () => {
    if (saving) return;

    setModal(null);
    setError("");
  };

  const saveClass = async () => {
    setError("");

    const className = classForm.class_name.trim();
    const classOrder = Number(classForm.class_order);

    if (!className) {
      setError("Class name is required.");
      return;
    }

    if (
      !Number.isInteger(classOrder) ||
      classOrder < 1 ||
      classOrder > 1000
    ) {
      setError("Class order must be a whole number between 1 and 1000.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/classes", {
        method: editing ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ...(editing ? { id: classForm.id } : {}),
          class_name: className,
          class_order: classOrder,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save class.");
      }

      setModal(null);

      await loadClasses();

      showMessage(
        editing
          ? "Class updated successfully."
          : "Class registered successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save class."
      );
    } finally {
      setSaving(false);
    }
  };

  const saveSection = async () => {
    setError("");

    const sectionName = sectionForm.section_name.trim();
    const capacity = Number(sectionForm.capacity);

    if (!sectionForm.class_id) {
      setError("Please select a class.");
      return;
    }

    if (!sectionName) {
      setError("Section name is required.");
      return;
    }

    if (
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 500
    ) {
      setError("Capacity must be between 1 and 500.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/sections", {
        method: editing ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ...(editing ? { id: sectionForm.id } : {}),
          class_id: sectionForm.class_id,
          section_name: sectionName,
          capacity,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save section.");
      }

      setModal(null);

      await loadClasses();

      showMessage(
        editing
          ? "Section updated successfully."
          : "Section registered successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save section."
      );
    } finally {
      setSaving(false);
    }
  };

  const exportCSV = () => {
    const rows: string[][] = [
      ["Class Name", "Class Order", "Section Name", "Capacity"],
    ];

    classes.forEach((item) => {
      if (item.sections.length === 0) {
        rows.push([
          item.class_name,
          String(item.class_order),
          "-",
          "0",
        ]);
      } else {
        item.sections.forEach((section) => {
          rows.push([
            item.class_name,
            String(item.class_order),
            section.section_name,
            String(section.capacity ?? 0),
          ]);
        });
      }
    });

    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "TCSS-Classes-and-Sections.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  const printDirectory = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#F3F5F9] p-3 text-slate-800 sm:p-5 lg:p-6">

      {/* PREMIUM HEADER */}

      <section className="relative mb-5 overflow-hidden rounded-2xl bg-[#071C3B] px-5 py-6 text-white shadow-xl sm:px-7">
        <div className="pointer-events-none absolute -right-10 -top-24 h-64 w-64 rounded-full border-[35px] border-white/[0.04]" />
        <div className="pointer-events-none absolute -bottom-28 right-48 h-52 w-52 rounded-full border-[25px] border-amber-400/[0.08]" />

        <div className="relative z-10 flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[2.5px] text-amber-400">
              <Sparkles size={14} />
              The Creative Schooling System
            </div>

            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              Academic Command Center
            </h1>

            <p className="mt-2 max-w-xl text-xs leading-5 text-blue-100/75">
              Complete academic overview. Manage classes, sections and
              classroom capacity from one professional workspace.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={openAddClass}
              className="flex items-center gap-2 rounded-lg bg-[#F6AE35] px-4 py-3 text-[11px] font-extrabold text-[#071C3B] shadow-lg transition hover:bg-amber-300"
            >
              <Plus size={16} />
              Add New Class
            </button>

            <button
              onClick={() => openAddSection("")}
              disabled={classes.length === 0}
              className="flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-[11px] font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
            >
              <Layers3 size={16} />
              Add Section
            </button>
          </div>
        </div>
      </section>

      {/* ALERTS */}

      {success && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
          <CheckCircle2 size={17} />
          {success}
        </div>
      )}

      {error && !modal && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertCircle size={17} />
          {error}
        </div>
      )}

      {/* COMPACT STATISTICS */}

      <section className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          title="Total Classes"
          value={classes.length}
          subtitle="Academic classes"
          icon={<GraduationCap size={19} />}
          color="blue"
        />

        <StatCard
          title="Total Sections"
          value={totalSections}
          subtitle="Registered sections"
          icon={<Layers3 size={19} />}
          color="orange"
        />

        <StatCard
          title="Total Capacity"
          value={totalCapacity.toLocaleString()}
          subtitle="Student capacity"
          icon={<Users size={19} />}
          color="green"
        />

        <StatCard
          title="Without Sections"
          value={classesWithoutSections}
          subtitle="Awaiting sections"
          icon={<Building2 size={19} />}
          color="purple"
        />
      </section>

      {/* DIRECTORY CONTROL BAR */}

      <section className="mb-5 rounded-xl border border-slate-200/70 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#071C3B] text-amber-400">
              <LayoutGrid size={20} />
            </div>

            <div>
              <h2 className="text-sm font-black text-[#071C3B]">
                Academic Class Directory
              </h2>

              <p className="text-[10px] text-slate-400">
                {filteredClasses.length} classes available
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 xl:w-64 xl:flex-none">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search classes or sections..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-[11px] outline-none transition focus:border-amber-400 focus:bg-white"
              />
            </div>

            <button
              onClick={loadClasses}
              disabled={loading}
              title="Refresh"
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={loading ? "animate-spin" : ""}
              />
              Refresh
            </button>

            <button
              onClick={exportCSV}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50"
            >
              <Download size={14} />
              Export
            </button>

            <button
              onClick={printDirectory}
              className="flex items-center gap-2 rounded-lg bg-[#071C3B] px-3 py-2.5 text-[10px] font-bold text-white transition hover:bg-blue-900"
            >
              <Printer size={14} />
              Print
            </button>
          </div>
        </div>
      </section>

      {/* CLASS GRID */}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-black text-[#071C3B]">
              Classes Overview
            </h2>

            <p className="mt-1 text-[10px] text-slate-400">
              Complete details at a glance
            </p>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
            <LayoutGrid size={14} />
            Five-column layout
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <RefreshCw
              size={28}
              className="mx-auto animate-spin text-amber-500"
            />

            <p className="mt-3 text-xs font-bold text-[#071C3B]">
              Loading academic records...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-100 bg-white p-10 text-center shadow-sm">
            <AlertCircle size={28} className="mx-auto text-red-500" />

            <p className="mt-3 text-xs font-semibold text-red-600">
              {error}
            </p>

            <button
              onClick={loadClasses}
              className="mt-4 rounded-lg bg-[#071C3B] px-5 py-2.5 text-[10px] font-bold text-white"
            >
              Try Again
            </button>
          </div>
        ) : filteredClasses.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <BookOpen size={30} className="mx-auto text-slate-300" />

            <p className="mt-3 text-sm font-bold text-[#071C3B]">
              No classes found
            </p>

            <p className="mt-1 text-[10px] text-slate-400">
              Try another search term.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 print:grid-cols-5">
            {filteredClasses.map((item, index) => {
              const accent = cardAccents[index % cardAccents.length];

              return (
                <article
                  key={item.id}
                  className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-amber-300 hover:shadow-lg"
                >
                  {/* CARD TOP */}

                  <div className="relative overflow-hidden bg-[#071C3B] px-3.5 pb-4 pt-3.5 text-white">
                    <div className="pointer-events-none absolute -right-5 -top-8 h-24 w-24 rounded-full border-[12px] border-white/[0.05]" />

                    <div className="relative flex items-center justify-between gap-2">
                      <span className="rounded-md border border-white/15 bg-white/10 px-2 py-1 text-[8px] font-extrabold uppercase tracking-wider text-amber-300">
                        CLASS {item.class_order}
                      </span>

                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400 text-[#071C3B]">
                        <GraduationCap size={18} />
                      </div>
                    </div>

                    <h3
                      title={item.class_name}
                      className="relative mt-3 min-h-[38px] break-words text-sm font-black leading-5 text-white"
                    >
                      {item.class_name}
                    </h3>
                  </div>

                  {/* CARD BODY */}

                  <div className="flex flex-1 flex-col p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-slate-50 p-2">
                        <div className="flex items-center gap-1 text-[8px] font-bold uppercase text-slate-400">
                          <Layers3 size={11} />
                          Sections
                        </div>

                        <p className="mt-1 text-lg font-black text-[#071C3B]">
                          {item.total_sections}
                        </p>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-2">
                        <div className="flex items-center gap-1 text-[8px] font-bold uppercase text-slate-400">
                          <UsersRound size={11} />
                          Capacity
                        </div>

                        <p className="mt-1 text-lg font-black text-[#071C3B]">
                          {item.total_capacity}
                        </p>
                      </div>
                    </div>

                    {/* SECTION DETAILS */}

                    <div className="mt-3 flex-1">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500">
                          Section Details
                        </span>

                        <span className="text-[9px] font-bold text-slate-400">
                          {item.sections.length}
                        </span>
                      </div>

                      {item.sections.length === 0 ? (
                        <div className="flex min-h-[65px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2 py-3 text-center">
                          <Layers3
                            size={17}
                            className="text-slate-300"
                          />

                          <p className="mt-1 text-[9px] font-semibold text-slate-400">
                            No sections added
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {item.sections.map((section) => (
                            <div
                              key={section.id}
                              className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-2 py-2"
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${accent.dot}`}
                                />

                                <span className="truncate text-[10px] font-bold text-slate-700">
                                  Section {section.section_name}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                <span className="text-[9px] font-bold text-slate-400">
                                  {section.capacity ?? 0}
                                </span>

                                <button
                                  onClick={() => openEditSection(section)}
                                  title="Edit Section"
                                  className="rounded p-1 text-blue-600 transition hover:bg-blue-100"
                                >
                                  <Pencil size={11} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* CARD ACTIONS */}

                    <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3">
                      <button
                        onClick={() => openAddSection(item.id)}
                        className="flex items-center justify-center gap-1 rounded-lg bg-amber-50 px-2 py-2 text-[9px] font-extrabold text-amber-800 transition hover:bg-amber-100"
                      >
                        <Plus size={12} />
                        Add Section
                      </button>

                      <button
                        onClick={() => openEditClass(item)}
                        className="flex items-center justify-center gap-1 rounded-lg bg-blue-50 px-2 py-2 text-[9px] font-extrabold text-blue-800 transition hover:bg-blue-100"
                      >
                        <Pencil size={12} />
                        Edit Class
                      </button>
                    </div>
                  </div>

                  {/* CARD ACCENT */}

                  <div className="h-1 w-full bg-gradient-to-r from-[#071C3B] via-amber-400 to-[#071C3B]" />
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* COMPACT FOOTER */}

      <footer className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-slate-200 py-4 text-center sm:flex-row sm:text-left">
        <div>
          <p className="text-[10px] font-black tracking-wide text-[#071C3B]">
            THE CREATIVE SCHOOLING SYSTEM™
          </p>

          <p className="mt-0.5 text-[9px] text-slate-400">
            Academic Administration • A Project of RHB Group
          </p>
        </div>

        <p className="text-[9px] font-semibold text-slate-400">
          Classes & Sections Management
        </p>
      </footer>

      {/* MODALS */}

      {modal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#071C3B]/70 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#071C3B] px-6 py-5 text-white">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-white/10 p-2 text-amber-400">
                  {modal === "class" ? (
                    <GraduationCap size={22} />
                  ) : (
                    <Layers3 size={22} />
                  )}
                </div>

                <div>
                  <h3 className="font-extrabold">
                    {modal === "class"
                      ? editing
                        ? "Edit Class"
                        : "Register New Class"
                      : editing
                        ? "Edit Section"
                        : "Register New Section"}
                  </h3>

                  <p className="mt-1 text-[10px] text-blue-200">
                    TCSS Academic Management
                  </p>
                </div>
              </div>

              <button
                onClick={closeModal}
                disabled={saving}
                className="rounded-lg p-2 text-white transition hover:bg-white/10 disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  {error}
                </div>
              )}

              {modal === "class" ? (
                <>
                  <FormField label="Class Name" required>
                    <input
                      value={classForm.class_name}
                      onChange={(event) =>
                        setClassForm({
                          ...classForm,
                          class_name: event.target.value,
                        })
                      }
                      maxLength={100}
                      placeholder="e.g. Playgroup, Nursery, Class 1"
                      className="form-input"
                    />
                  </FormField>

                  <FormField label="Class Order" required>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={classForm.class_order}
                      onChange={(event) =>
                        setClassForm({
                          ...classForm,
                          class_order: event.target.value,
                        })
                      }
                      placeholder="e.g. 1"
                      className="form-input"
                    />

                    <p className="mt-1 text-[10px] text-slate-400">
                      Determines the display sequence of classes.
                    </p>
                  </FormField>
                </>
              ) : (
                <>
                  <FormField label="Select Class" required>
                    <select
                      value={sectionForm.class_id}
                      onChange={(event) =>
                        setSectionForm({
                          ...sectionForm,
                          class_id: event.target.value,
                        })
                      }
                      className="form-input"
                    >
                      <option value="">Choose a class</option>

                      {classes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.class_name}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField label="Section Name" required>
                    <input
                      value={sectionForm.section_name}
                      onChange={(event) =>
                        setSectionForm({
                          ...sectionForm,
                          section_name: event.target.value,
                        })
                      }
                      maxLength={50}
                      placeholder="e.g. A, B, C"
                      className="form-input"
                    />
                  </FormField>

                  <FormField label="Student Capacity" required>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={sectionForm.capacity}
                      onChange={(event) =>
                        setSectionForm({
                          ...sectionForm,
                          capacity: event.target.value,
                        })
                      }
                      placeholder="40"
                      className="form-input"
                    />

                    <p className="mt-1 text-[10px] text-slate-400">
                      Enter a whole number between 1 and 500.
                    </p>
                  </FormField>
                </>
              )}

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 px-5 py-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  onClick={modal === "class" ? saveClass : saveSection}
                  disabled={saving}
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#071C3B] px-6 py-3 text-xs font-bold text-white transition hover:bg-blue-900 disabled:opacity-50"
                >
                  {saving ? (
                    <RefreshCw size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}

                  {saving
                    ? "Saving..."
                    : editing
                      ? "Update Record"
                      : "Save Record"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GLOBAL FORM + PRINT STYLES */}

      <style jsx global>{`
        .form-input {
          width: 100%;
          border: 1px solid #e2e8f0;
          border-radius: 9px;
          padding: 12px 13px;
          font-size: 13px;
          color: #071c3b;
          background: #f8fafc;
          outline: none;
          transition: all 0.2s ease;
        }

        .form-input:focus {
          border-color: #f6ae35;
          background: #ffffff;
          box-shadow: 0 0 0 3px rgba(246, 174, 53, 0.12);
        }

        @media print {
          body {
            background: white !important;
          }

          aside,
          header,
          button,
          input,
          footer {
            display: none !important;
          }

          main {
            padding: 0 !important;
          }

          article {
            break-inside: avoid;
            box-shadow: none !important;
            border: 1px solid #ddd !important;
          }
        }
      `}</style>
    </div>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
  color,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ReactNode;
  color: "blue" | "orange" | "green" | "purple";
}) {
  const colorStyles = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    orange: "bg-amber-50 text-amber-700 border-amber-100",
    green: "bg-emerald-50 text-emerald-700 border-emerald-100",
    purple: "bg-violet-50 text-violet-700 border-violet-100",
  };

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white px-3 py-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:px-4">
      <div className="min-w-0">
        <p className="truncate text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
          {title}
        </p>

        <h3 className="mt-1 text-2xl font-black tracking-tight text-[#071C3B] sm:text-3xl">
          {value}
        </h3>

        <p className="mt-0.5 truncate text-[9px] text-slate-400">
          {subtitle}
        </p>
      </div>

      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:h-11 sm:w-11 ${colorStyles[color]}`}
      >
        {icon}
      </div>
    </div>
  );
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-2 block text-xs font-bold text-[#071C3B]">
        {label}

        {required && (
          <span className="ml-1 text-red-500">*</span>
        )}
      </label>

      {children}
    </div>
  );
}