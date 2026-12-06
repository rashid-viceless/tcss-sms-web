
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  CustomReportConfig,
  DashboardAnalyticsData,
  DatePreset,
  FilterOptions,
  GlobalFilters,
  ReportColumn,
  ReportResultPayload,
  ReportTab,
} from "@/lib/reports-types";
import {
  AreaLineChart,
  BarChartWidget,
  DonutChartWidget,
  DoubleBarChartWidget,
} from "./ReportsCharts";
import ReportsPrintModal from "./ReportsPrintModal";

type UserProfileProps = {
  fullName: string;
  email: string;
  roleCode: string;
  isSuperAdmin: boolean;
};

// -------------------------------------------------------------
// NAVIGATION DEFINITION FOR THE 14 MODULE MENU ITEMS
// -------------------------------------------------------------

const MENU_ITEMS: Array<{
  id: ReportTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultSub: string;
  subReports: Array<{ id: string; label: string }>;
}> = [
  {
    id: "dashboard",
    label: "Reports Dashboard",
    icon: LayoutDashboard,
    defaultSub: "overview",
    subReports: [],
  },
  {
    id: "students",
    label: "Student Reports",
    icon: GraduationCap,
    defaultSub: "directory",
    subReports: [
      { id: "directory", label: "Student Directory" },
      { id: "admissions", label: "Student Admission Report" },
      { id: "class-wise", label: "Class-wise Students" },
      { id: "section-wise", label: "Section-wise Students" },
      { id: "gender-wise", label: "Gender-wise Students" },
      { id: "active-inactive", label: "Active / Inactive Students" },
      { id: "session-wise", label: "Session-wise Students" },
      { id: "birthdays", label: "Student Birthday Report" },
      { id: "family-wise", label: "Family-wise Students" },
      { id: "transfers", label: "Student Transfers" },
      { id: "withdrawals", label: "Student Withdrawals" },
    ],
  },
  {
    id: "staff",
    label: "Teacher & Staff Reports",
    icon: UserRound,
    defaultSub: "staff-directory",
    subReports: [
      { id: "staff-directory", label: "Staff Directory" },
      { id: "teacher-directory", label: "Teacher Directory" },
      { id: "department-wise", label: "Department-wise Staff" },
      { id: "designation-wise", label: "Designation-wise Staff" },
      { id: "active-inactive", label: "Active / Inactive Staff" },
      { id: "joining-date", label: "Joining Date Report" },
      { id: "employment-type", label: "Employment Type Report" },
      { id: "staff-attendance", label: "Staff Attendance Summary" },
      { id: "teacher-profile", label: "Teacher Profiles & Qualifications" },
    ],
  },
  {
    id: "families",
    label: "Parent & Family Reports",
    icon: Users,
    defaultSub: "directory",
    subReports: [
      { id: "directory", label: "Family Directory" },
      { id: "father-info", label: "Father Information" },
      { id: "mother-info", label: "Mother Information" },
      { id: "father-contact", label: "Father Contact Report" },
      { id: "mother-contact", label: "Mother Contact Report" },
      { id: "registration", label: "Family Registration Report" },
      { id: "linked", label: "Linked Families" },
      { id: "unlinked", label: "Unlinked Families" },
      { id: "family-students", label: "Family-wise Students" },
    ],
  },
  {
    id: "student-attendance",
    label: "Student Attendance Reports",
    icon: CalendarCheck,
    defaultSub: "daily",
    subReports: [
      { id: "daily", label: "Daily Attendance" },
      { id: "student-wise", label: "Student-wise Attendance" },
      { id: "class-wise", label: "Class-wise Attendance" },
      { id: "percentage", label: "Attendance Percentage" },
      { id: "low-attendance", label: "Low Attendance (<75%)" },
      { id: "marking-method", label: "Manual / QR Summary" },
    ],
  },
  {
    id: "staff-attendance",
    label: "Staff Attendance Reports",
    icon: CalendarDays,
    defaultSub: "daily",
    subReports: [
      { id: "daily", label: "Daily Staff Attendance" },
      { id: "teacher-wise", label: "Teacher-wise Attendance" },
      { id: "percentage", label: "Attendance Percentage" },
    ],
  },
  {
    id: "expenses",
    label: "Expense Reports",
    icon: CircleDollarSign,
    defaultSub: "register",
    subReports: [
      { id: "register", label: "Expense Register" },
      { id: "daily", label: "Daily Expenses" },
      { id: "monthly", label: "Monthly Expenses" },
      { id: "annual", label: "Annual Expenses" },
      { id: "category-wise", label: "Category-wise Expenses" },
      { id: "payment-method", label: "Payment Method Report" },
    ],
  },
  {
    id: "examinations",
    label: "Examination & Results Reports",
    icon: ClipboardList,
    defaultSub: "schedule",
    subReports: [
      { id: "schedule", label: "Examination Schedule" },
      { id: "upcoming", label: "Upcoming Examinations" },
      { id: "completed", label: "Completed Examinations" },
      { id: "pass-fail", label: "Pass / Fail Analysis" },
      { id: "statistics", label: "Examination Statistics" },
    ],
  },
  {
    id: "id-documents",
    label: "ID Card & Certificate Reports",
    icon: CreditCard,
    defaultSub: "certificates",
    subReports: [
      { id: "certificates", label: "Certificates Issued" },
      { id: "student-cards", label: "Student ID Cards" },
      { id: "teacher-cards", label: "Teacher ID Cards" },
      { id: "parent-cards", label: "Parent ID Cards" },
      { id: "admit-cards", label: "Admit Cards" },
    ],
  },
  {
    id: "notifications",
    label: "Notifications Reports",
    icon: Bell,
    defaultSub: "total",
    subReports: [
      { id: "total", label: "All Notifications" },
      { id: "sent", label: "Sent Notifications" },
      { id: "pending", label: "Pending Notifications" },
      { id: "failed", label: "Failed Notifications" },
      { id: "role-wise", label: "Role-wise Notifications" },
      { id: "read-unread", label: "Read / Unread Status" },
    ],
  },
  {
    id: "audit",
    label: "System & Audit Reports",
    icon: ShieldCheck,
    defaultSub: "audit-logs",
    subReports: [
      { id: "audit-logs", label: "Financial Audit Logs" },
      { id: "user-directory", label: "User Directory" },
      { id: "role-users", label: "Role-wise Users" },
      { id: "active-inactive-users", label: "Active / Inactive Users" },
    ],
  },
  {
    id: "builder",
    label: "Custom Report Builder",
    icon: Settings,
    defaultSub: "builder",
    subReports: [],
  },
  {
    id: "history",
    label: "Saved Reports & History",
    icon: History,
    defaultSub: "saved",
    subReports: [],
  },
];

export default function ReportsWorkspace({
  userProfile,
}: {
  userProfile: UserProfileProps;
}) {
  // Navigation State
  const [activeTab, setActiveTab] = useState<ReportTab>("dashboard");
  const [activeSubReport, setActiveSubReport] = useState<string>("overview");

  // Filter States
  const [filters, setFilters] = useState<GlobalFilters>({
    academicSessionId: "",
    classId: "",
    sectionId: "",
    departmentId: "",
    designationId: "",
    status: "",
    paymentMethod: "",
    startDate: "",
    endDate: "",
    datePreset: "all",
    search: "",
    page: 1,
    pageSize: 25,
    sortBy: "",
    sortDirection: "asc",
  });

  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    academicSessions: [],
    classes: [],
    sections: [],
    departments: [],
    designations: [],
  });

  // Data States
  const [dashboardData, setDashboardData] =
    useState<DashboardAnalyticsData | null>(null);
  const [reportData, setReportData] =
    useState<ReportResultPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Table selection & Modals
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(
    new Set(),
  );
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);

  // Custom Report Builder State
  const [builderCategory, setBuilderCategory] =
    useState<ReportTab>("students");
  const [builderReportName, setBuilderReportName] = useState<string>(
    "Custom Student Report",
  );
  const [builderSelectedFields, setBuilderSelectedFields] = useState<
    string[]
  >([
    "admission_number",
    "name",
    "class_name",
    "section_name",
    "gender",
    "status",
  ]);

  // Saved Reports & History
  const [savedConfigs, setSavedConfigs] = useState<CustomReportConfig[]>(() => {
    if (typeof window === "undefined") return [];

    try {
      const stored = window.localStorage.getItem(
        "TCSS_SAVED_REPORT_CONFIGS",
      );

      if (!stored) return [];

      const parsed: unknown = JSON.parse(stored);

      return Array.isArray(parsed)
        ? (parsed as CustomReportConfig[])
        : [];
    } catch {
      return [];
    }
  });

  // Load Filter Options
  useEffect(() => {
    async function loadOptions() {
      try {
        const res = await fetch("/api/reports?tab=options");

        if (res.ok) {
          const opts: FilterOptions = await res.json();

          setFilterOptions(opts);

          if (opts.activeSessionId) {
            setFilters((current) =>
              current.academicSessionId
                ? current
                : {
                    ...current,
                    academicSessionId: opts.activeSessionId,
                  },
            );
          }
        }
      } catch (err) {
        console.error("Filter options loading failed:", err);
      }
    }

    void loadOptions();
  }, []);

  // Primary Data Fetcher
  const fetchActiveReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setSelectedRowIds(new Set());

    try {
      if (activeTab === "dashboard") {
        const res = await fetch("/api/reports?tab=dashboard");

        if (!res.ok) {
          const errData = await res
            .json()
            .catch(() => ({ error: "Failed to load dashboard" }));

          throw new Error(
            errData.error || "Dashboard loading failed.",
          );
        }

        const data: DashboardAnalyticsData = await res.json();
        setDashboardData(data);
      } else if (activeTab === "builder" || activeTab === "history") {
        // Special screens do not need the default report query.
      } else {
        const params = new URLSearchParams();

        params.set("tab", activeTab);
        params.set("subReport", activeSubReport);

        if (filters.academicSessionId) {
          params.set("academicSessionId", filters.academicSessionId);
        }

        if (filters.classId) {
          params.set("classId", filters.classId);
        }

        if (filters.sectionId) {
          params.set("sectionId", filters.sectionId);
        }

        if (filters.departmentId) {
          params.set("departmentId", filters.departmentId);
        }

        if (filters.designationId) {
          params.set("designationId", filters.designationId);
        }

        if (filters.status) {
          params.set("status", filters.status);
        }

        if (filters.paymentMethod) {
          params.set("paymentMethod", filters.paymentMethod);
        }

        if (filters.startDate) {
          params.set("startDate", filters.startDate);
        }

        if (filters.endDate) {
          params.set("endDate", filters.endDate);
        }

        if (filters.search) {
          params.set("search", filters.search);
        }

        params.set("page", String(filters.page || 1));
        params.set("pageSize", String(filters.pageSize || 25));

        if (filters.sortBy) {
          params.set("sortBy", filters.sortBy);
        }

        if (filters.sortDirection) {
          params.set("sortDirection", filters.sortDirection);
        }

        const res = await fetch(`/api/reports?${params.toString()}`);

        if (!res.ok) {
          const errData = await res
            .json()
            .catch(() => ({ error: "Report request failed" }));

          throw new Error(errData.error || "Report request failed.");
        }

        const data: ReportResultPayload = await res.json();
        setReportData(data);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "An error occurred fetching reports.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, activeSubReport, filters]);

  useEffect(() => {
    // This effect starts the report request when its inputs change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchActiveReport();
  }, [fetchActiveReport]);

  // Tab switch handler
  const handleTabChange = (tabId: ReportTab) => {
    setActiveTab(tabId);

    const item = MENU_ITEMS.find((m) => m.id === tabId);

    if (item && item.subReports.length > 0) {
      setActiveSubReport(item.subReports[0].id);
    } else {
      setActiveSubReport(item?.defaultSub || "overview");
    }

    setFilters((current) => ({
      ...current,
      page: 1,
      search: "",
    }));
  };

  // Date Preset handler
  const handleDatePreset = (preset: DatePreset) => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);

    let start = "";
    let end = todayStr;

    if (preset === "today") {
      start = todayStr;
      end = todayStr;
    } else if (preset === "this-week") {
      const d = new Date(today);
      d.setDate(d.getDate() - 7);
      start = d.toISOString().slice(0, 10);
    } else if (preset === "this-month") {
      start = `${today.getFullYear()}-${String(
        today.getMonth() + 1,
      ).padStart(2, "0")}-01`;
    } else if (preset === "this-year") {
      start = `${today.getFullYear()}-01-01`;
    } else if (preset === "all") {
      start = "";
      end = "";
    }

    setFilters((current) => ({
      ...current,
      datePreset: preset,
      startDate: start,
      endDate: end,
      page: 1,
    }));
  };

  // Clear all filters
  const handleClearFilters = () => {
    setFilters((current) => ({
      ...current,
      classId: "",
      sectionId: "",
      departmentId: "",
      designationId: "",
      status: "",
      paymentMethod: "",
      startDate: "",
      endDate: "",
      datePreset: "all",
      search: "",
      page: 1,
    }));
  };

  // Sort Table Column
  const handleSort = (columnKey: string) => {
    setFilters((current) => {
      const isAsc =
        current.sortBy === columnKey &&
        current.sortDirection === "asc";

      return {
        ...current,
        sortBy: columnKey,
        sortDirection: isAsc ? "desc" : "asc",
      };
    });
  };

  // Table Row Selection
  const toggleSelectAll = () => {
    if (!reportData) return;

    if (selectedRowIds.size === reportData.rows.length) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(
        new Set(reportData.rows.map((row) => String(row.id))),
      );
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedRowIds((previous) => {
      const next = new Set(previous);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  };

  // Custom Report Builder Executor
  const handleRunCustomBuilder = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const payload: CustomReportConfig = {
        id: `config_${Date.now()}`,
        name: builderReportName,
        category: builderCategory,
        selectedFields: builderSelectedFields,
        filters,
        createdAt: new Date().toISOString(),
      };

      const res = await fetch("/api/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Custom report execution failed.");
      }

      const data: ReportResultPayload = await res.json();
      setReportData(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to execute custom report.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Save Custom Report Configuration
  const handleSaveCustomBuilder = () => {
    const newConfig: CustomReportConfig = {
      id: `config_${Date.now()}`,
      name: builderReportName,
      category: builderCategory,
      selectedFields: builderSelectedFields,
      filters,
      createdAt: new Date().toISOString(),
      lastRunAt: new Date().toISOString(),
      lastRecordCount: reportData?.totalRecords || 0,
    };

    const updated = [newConfig, ...savedConfigs];

    setSavedConfigs(updated);

    try {
      localStorage.setItem(
        "TCSS_SAVED_REPORT_CONFIGS",
        JSON.stringify(updated),
      );

      alert(
        `Report configuration "${builderReportName}" saved successfully!`,
      );
    } catch (err) {
      console.error("Save config error:", err);
    }
  };

  // Delete saved config
  const handleDeleteConfig = (id: string) => {
    const updated = savedConfigs.filter((config) => config.id !== id);

    setSavedConfigs(updated);

    try {
      localStorage.setItem(
        "TCSS_SAVED_REPORT_CONFIGS",
        JSON.stringify(updated),
      );
    } catch (err) {
      console.error("Delete config error:", err);
    }
  };

  // Filter sections by selected class
  const filteredSections = useMemo(() => {
    if (!filters.classId) return filterOptions.sections;

    return filterOptions.sections.filter(
      (section) => section.class_id === filters.classId,
    );
  }, [filters.classId, filterOptions.sections]);

  const activeMenuItem = MENU_ITEMS.find(
    (item) => item.id === activeTab,
  );

  return (
    <div className="flex min-h-screen bg-slate-50 font-sans text-slate-900">
      {/* -------------------------------------------------------- */}
      {/* 1. MODULE SIDEBAR */}
      {/* -------------------------------------------------------- */}

      <aside className="fixed inset-y-0 left-0 z-30 flex w-72 flex-col bg-[#061D42] text-white shadow-xl transition-all">
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6">
          <Image
            src="/logo.png"
            alt="The Creative Schooling System Logo"
            width={48}
            height={48}
            unoptimized
            className="h-11 w-11 object-contain drop-shadow"
          />

          <div className="overflow-hidden">
            <h1 className="truncate text-sm font-extrabold tracking-wide text-white">
              The Creative Schooling System™
            </h1>

            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FFA928]">
              Reports &amp; Analytics
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4 text-xs">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Analytics &amp; Modules
          </div>

          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left font-medium transition duration-150 ${
                  isActive
                    ? "bg-[#FFA928] text-[#061D42] font-bold shadow-md"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition ${
                    isActive
                      ? "text-[#061D42]"
                      : "text-slate-400 group-hover:text-white"
                  }`}
                />

                <span className="truncate">{item.label}</span>

                {item.subReports.length > 0 && (
                  <span
                    className={`ml-auto rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                      isActive
                        ? "bg-[#061D42] text-[#FFA928]"
                        : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {item.subReports.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <Link
            href="/"
            className="mb-3 flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4 text-[#FFA928]" />
            Return to ERP Dashboard
          </Link>

          <div className="flex items-center gap-3 px-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFA928] text-xs font-bold text-[#061D42]">
              {userProfile.fullName.charAt(0).toUpperCase()}
            </div>

            <div className="overflow-hidden text-xs">
              <div className="truncate font-semibold text-white">
                {userProfile.fullName}
              </div>

              <div className="truncate text-[10px] text-slate-400">
                {userProfile.roleCode}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* -------------------------------------------------------- */}
      {/* 2. MAIN WORKSPACE */}
      {/* -------------------------------------------------------- */}

      <div className="ml-72 flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-200 bg-white/95 px-8 shadow-xs backdrop-blur">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-[#061D42]">
                {activeMenuItem?.label}
              </h2>

              {filterOptions.activeSessionId && (
                <span className="rounded-full bg-[#FFA928]/15 px-2.5 py-0.5 text-xs font-bold text-[#061D42]">
                  {filterOptions.academicSessions.find(
                    (session) =>
                      session.id === filterOptions.activeSessionId,
                  )?.session_name || "Active Session"}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-400">
              The Creative Schooling System™ &bull; Reports, Analytics &amp;
              Verified Records
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void fetchActiveReport()}
              disabled={isLoading}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-slate-500 ${
                  isLoading ? "animate-spin" : ""
                }`}
              />
              Refresh Data
            </button>

            {reportData &&
              activeTab !== "dashboard" &&
              activeTab !== "builder" &&
              activeTab !== "history" && (
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-[#061D42] px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-[#0a2c63]"
                >
                  <Printer className="h-3.5 w-3.5 text-[#FFA928]" />
                  Print &amp; Export
                </button>
              )}
          </div>
        </header>

        {/* Sub-report Selector */}
        {activeMenuItem && activeMenuItem.subReports.length > 0 && (
          <div className="border-b border-slate-200 bg-white px-8 py-3">
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
              {activeMenuItem.subReports.map((sub) => {
                const isSubActive = activeSubReport === sub.id;

                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setActiveSubReport(sub.id);
                      setFilters((current) => ({
                        ...current,
                        page: 1,
                      }));
                    }}
                    className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      isSubActive
                        ? "bg-[#061D42] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Global Filter Bar */}
        {activeTab !== "dashboard" && activeTab !== "history" && (
          <div className="border-b border-slate-200 bg-white px-8 py-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Session Filter */}
              <div className="min-w-[140px]">
                <select
                  value={filters.academicSessionId || ""}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      academicSessionId: event.target.value,
                      page: 1,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                >
                  <option value="">All Academic Sessions</option>

                  {filterOptions.academicSessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.session_name}{" "}
                      {session.is_active ? "(Active)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Class Filter */}
              {[
                "students",
                "student-attendance",
                "fees",
                "examinations",
                "builder",
              ].includes(activeTab) && (
                <div className="min-w-[130px]">
                  <select
                    value={filters.classId || ""}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        classId: event.target.value,
                        sectionId: "",
                        page: 1,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                  >
                    <option value="">All Classes</option>

                    {filterOptions.classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.class_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Section Filter */}
              {filters.classId &&
                ["students", "student-attendance", "builder"].includes(
                  activeTab,
                ) && (
                  <div className="min-w-[120px]">
                    <select
                      value={filters.sectionId || ""}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          sectionId: event.target.value,
                          page: 1,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                    >
                      <option value="">All Sections</option>

                      {filteredSections.map((section) => (
                        <option key={section.id} value={section.id}>
                          Section {section.section_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              {/* Department Filter */}
              {activeTab === "staff" && (
                <div className="min-w-[130px]">
                  <select
                    value={filters.departmentId || ""}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        departmentId: event.target.value,
                        page: 1,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                  >
                    <option value="">All Departments</option>

                    {filterOptions.departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.department_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Designation Filter */}
              {activeTab === "staff" && (
                <div className="min-w-[130px]">
                  <select
                    value={filters.designationId || ""}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        designationId: event.target.value,
                        page: 1,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                  >
                    <option value="">All Designations</option>

                    {filterOptions.designations.map((designation) => (
                      <option
                        key={designation.id}
                        value={designation.id}
                      >
                        {designation.designation_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Status Filter */}
              {[
                "students",
                "staff",
                "fees",
                "examinations",
                "notifications",
              ].includes(activeTab) && (
                <div className="min-w-[120px]">
                  <select
                    value={filters.status || ""}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        status: event.target.value,
                        page: 1,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                  >
                    <option value="">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>

                    {activeTab === "fees" && (
                      <>
                        <option value="paid">Paid</option>
                        <option value="unpaid">Unpaid</option>
                        <option value="partial">Partial</option>
                        <option value="cancelled">Cancelled</option>
                      </>
                    )}

                    {activeTab === "examinations" && (
                      <>
                        <option value="planned">Planned</option>
                        <option value="completed">Completed</option>
                      </>
                    )}
                  </select>
                </div>
              )}

              {/* Payment Method Filter */}
              {["fees", "expenses"].includes(activeTab) && (
                <div className="min-w-[130px]">
                  <select
                    value={filters.paymentMethod || ""}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        paymentMethod: event.target.value,
                        page: 1,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                  >
                    <option value="">All Payment Modes</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                    <option value="online">Online Payment</option>
                  </select>
                </div>
              )}

              {/* Date Presets */}
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                {(
                  [
                    "all",
                    "today",
                    "this-week",
                    "this-month",
                    "this-year",
                  ] as DatePreset[]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleDatePreset(preset)}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition ${
                      filters.datePreset === preset
                        ? "bg-[#061D42] text-white shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {preset.replace("-", " ")}
                  </button>
                ))}
              </div>

              {/* Custom Date Inputs */}
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <input
                  type="date"
                  value={filters.startDate || ""}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      startDate: event.target.value,
                      datePreset: "custom",
                      page: 1,
                    }))
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                />

                <span>to</span>

                <input
                  type="date"
                  value={filters.endDate || ""}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      endDate: event.target.value,
                      datePreset: "custom",
                      page: 1,
                    }))
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                />
              </div>

              {/* Search */}
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />

                <input
                  type="text"
                  placeholder="Search records..."
                  value={filters.search || ""}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      search: event.target.value,
                      page: 1,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-700 outline-none focus:border-[#FFA928] focus:bg-white"
                />

                {filters.search && (
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((current) => ({
                        ...current,
                        search: "",
                        page: 1,
                      }))
                    }
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Reset Filters */}
              <button
                type="button"
                onClick={handleClearFilters}
                className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Workspace Body */}
        <main className="flex-1 p-8">
          {error && (
            <div className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
              <span>{error}</span>

              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-500 hover:text-rose-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="flex h-96 flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-[#061D42]" />

              <p className="text-xs font-semibold text-slate-500">
                Calculating real records from Supabase...
              </p>
            </div>
          ) : activeTab === "dashboard" ? (
            // -------------------------------------------------------------
            // VIEW 1: REPORTS DASHBOARD
            // -------------------------------------------------------------

            <div className="space-y-8">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#061D42]">
                    Campus Executive Summary
                  </h3>

                  <span className="text-xs text-slate-400">
                    Calculated from verified database ledger
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
                  <SummaryCard
                    label="Total Students"
                    value={
                      dashboardData?.summaryCards.totalStudents || 0
                    }
                    icon={GraduationCap}
                    color="blue"
                  />

                  <SummaryCard
                    label="Active Students"
                    value={
                      dashboardData?.summaryCards.activeStudents || 0
                    }
                    icon={UserCheck}
                    color="green"
                  />

                  <SummaryCard
                    label="Total Teachers"
                    value={
                      dashboardData?.summaryCards.totalTeachers || 0
                    }
                    icon={Users}
                    color="gold"
                  />

                  <SummaryCard
                    label="Total Staff"
                    value={dashboardData?.summaryCards.totalStaff || 0}
                    icon={UserRound}
                    color="purple"
                  />

                  <SummaryCard
                    label="Total Families"
                    value={
                      dashboardData?.summaryCards.totalFamilies || 0
                    }
                    icon={Users}
                    color="indigo"
                  />

                  <SummaryCard
                    label="Classes"
                    value={dashboardData?.summaryCards.totalClasses || 0}
                    icon={BookOpen}
                    color="blue"
                  />

                  <SummaryCard
                    label="Sections"
                    value={
                      dashboardData?.summaryCards.totalSections || 0
                    }
                    icon={BookOpen}
                    color="gold"
                  />

                  <SummaryCard
                    label="Student Attendance"
                    value={
                      dashboardData?.summaryCards.todayStudentAttendance
                        .hasRecords
                        ? `${dashboardData.summaryCards.todayStudentAttendance.rate}%`
                        : "No Roster"
                    }
                    subtitle={
                      dashboardData?.summaryCards.todayStudentAttendance
                        .hasRecords
                        ? `${dashboardData.summaryCards.todayStudentAttendance.present} / ${dashboardData.summaryCards.todayStudentAttendance.total}`
                        : "Today"
                    }
                    icon={CalendarCheck}
                    color="green"
                  />

                  <SummaryCard
                    label="Staff Attendance"
                    value={
                      dashboardData?.summaryCards.todayStaffAttendance
                        .hasRecords
                        ? `${dashboardData.summaryCards.todayStaffAttendance.rate}%`
                        : "No Roster"
                    }
                    subtitle={
                      dashboardData?.summaryCards.todayStaffAttendance
                        .hasRecords
                        ? `${dashboardData.summaryCards.todayStaffAttendance.present} / ${dashboardData.summaryCards.todayStaffAttendance.total}`
                        : "Today"
                    }
                    icon={CalendarDays}
                    color="green"
                  />

                  <SummaryCard
                    label="Fee Collection"
                    value={`PKR ${
                      dashboardData?.summaryCards.totalFeeCollection.toLocaleString() ||
                      0
                    }`}
                    icon={Wallet}
                    color="gold"
                  />

                  <SummaryCard
                    label="Outstanding Fees"
                    value={`PKR ${
                      dashboardData?.summaryCards.outstandingFees.toLocaleString() ||
                      0
                    }`}
                    icon={CircleDollarSign}
                    color="rose"
                  />

                  <SummaryCard
                    label="Total Expenses"
                    value={`PKR ${
                      dashboardData?.summaryCards.totalExpenses.toLocaleString() ||
                      0
                    }`}
                    icon={CreditCard}
                    color="indigo"
                  />

                  <SummaryCard
                    label="Examinations"
                    value={
                      dashboardData?.summaryCards.totalExaminations || 0
                    }
                    icon={ClipboardList}
                    color="purple"
                  />

                  <SummaryCard
                    label="Certificates Issued"
                    value={
                      dashboardData?.summaryCards.totalIssuedCertificates ||
                      0
                    }
                    icon={ShieldCheck}
                    color="gold"
                  />
                </div>
              </div>

              {/* Analytics Charts */}
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#061D42]">
                    Visual Trend &amp; Distribution Analytics
                  </h3>

                  <span className="text-xs text-slate-400">
                    Interactive live SVG visualizations
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <AreaLineChart
                    title="Student Enrollment Growth"
                    subtitle="Cumulative student admission trajectory over time"
                    data={
                      dashboardData?.charts.studentEnrollmentGrowth || []
                    }
                    strokeColor="#061D42"
                    fillColor="rgba(6, 29, 66, 0.08)"
                    unit="Students"
                  />

                  <BarChartWidget
                    title="Monthly Admissions"
                    subtitle="New student registrations finalized per month"
                    data={dashboardData?.charts.monthlyAdmissions || []}
                    barColor="#FFA928"
                  />

                  <BarChartWidget
                    title="Class-wise Student Distribution"
                    subtitle="Student enrollment load across academic grades"
                    data={dashboardData?.charts.classDistribution || []}
                    barColor="#061D42"
                  />

                  <DonutChartWidget
                    title="Gender Distribution"
                    subtitle="Campus demographic breakdown by gender"
                    data={dashboardData?.charts.genderDistribution || []}
                  />

                  <AreaLineChart
                    title="Student Attendance Trends"
                    subtitle="Daily attendance percentage over recent session dates"
                    data={
                      dashboardData?.charts.studentAttendanceTrends || []
                    }
                    strokeColor="#10B981"
                    fillColor="rgba(16, 185, 129, 0.10)"
                    unit="%"
                  />

                  <AreaLineChart
                    title="Staff Attendance Trends"
                    subtitle="Faculty clock-in attendance percentage"
                    data={
                      dashboardData?.charts.staffAttendanceTrends || []
                    }
                    strokeColor="#8B5CF6"
                    fillColor="rgba(139, 92, 246, 0.10)"
                    unit="%"
                  />

                  <BarChartWidget
                    title="Monthly Fee Collection"
                    subtitle="Actual verified fee revenues collected (PKR)"
                    data={
                      dashboardData?.charts.monthlyFeeCollection || []
                    }
                    barColor="#10B981"
                    isCurrency={true}
                  />

                  <BarChartWidget
                    title="Outstanding Fee Analysis"
                    subtitle="Receivables segmented by invoice status"
                    data={
                      dashboardData?.charts.outstandingFeeAnalysis || []
                    }
                    barColor="#F43F5E"
                    isCurrency={true}
                  />

                  <DoubleBarChartWidget
                    title="Income vs Expense"
                    subtitle="Comparative audit of fee income against campus expenses"
                    data={dashboardData?.charts.incomeVsExpense || []}
                    labelPrimary="Fee Income"
                    labelSecondary="Operating Expenses"
                  />

                  <BarChartWidget
                    title="Examination Performance"
                    subtitle="Average aggregate scores recorded across evaluations"
                    data={
                      dashboardData?.charts.examinationPerformance || []
                    }
                    barColor="#FFA928"
                  />
                </div>
              </div>
            </div>
          ) : activeTab === "builder" ? (
            // -------------------------------------------------------------
            // VIEW 13: CUSTOM REPORT BUILDER
            // -------------------------------------------------------------

            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-[#061D42]">
                  Predefined Custom Report Builder
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Select a category, configure column outputs, apply global
                  criteria, and generate custom analytics safely.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      1. Report Category
                    </label>

                    <select
                      value={builderCategory}
                      onChange={(event) => {
                        const category = event.target.value as ReportTab;

                        setBuilderCategory(category);

                        if (category === "students") {
                          setBuilderSelectedFields([
                            "admission_number",
                            "name",
                            "class_name",
                            "section_name",
                            "gender",
                            "status",
                          ]);
                        } else if (category === "staff") {
                          setBuilderSelectedFields([
                            "employee_number",
                            "name",
                            "department",
                            "designation",
                            "phone",
                            "status",
                          ]);
                        } else if (category === "fees") {
                          setBuilderSelectedFields([
                            "invoice_number",
                            "student_name",
                            "class_name",
                            "total_amount_formatted",
                            "paid_amount_formatted",
                            "balance_formatted",
                            "status",
                          ]);
                        } else if (category === "expenses") {
                          setBuilderSelectedFields([
                            "expense_number",
                            "expense_date",
                            "category_name",
                            "expense_title",
                            "amount_formatted",
                            "payment_method",
                          ]);
                        }
                      }}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="students">Students</option>
                      <option value="staff">Staff &amp; Faculty</option>
                      <option value="families">Parents &amp; Families</option>
                      <option value="student-attendance">
                        Student Attendance
                      </option>
                      <option value="staff-attendance">
                        Staff Attendance
                      </option>
                      <option value="fees">Fee Collections &amp; Invoices</option>
                      <option value="expenses">Operating Expenses</option>
                      <option value="examinations">Examinations</option>
                      <option value="id-documents">
                        ID Cards &amp; Certificates
                      </option>
                      <option value="notifications">
                        Notifications &amp; Alerts
                      </option>
                      <option value="audit">System Audit Logs</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      2. Custom Report Title
                    </label>

                    <input
                      type="text"
                      value={builderReportName}
                      onChange={(event) =>
                        setBuilderReportName(event.target.value)
                      }
                      placeholder="e.g. Q4 Campus Fee Receivables"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
                    />
                  </div>

                  <div className="flex items-end gap-3">
                    <button
                      type="button"
                      onClick={handleRunCustomBuilder}
                      className="flex-1 rounded-xl bg-[#061D42] px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-[#0a2c63]"
                    >
                      Generate Preview
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveCustomBuilder}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                    >
                      Save Configuration
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Preview Table */}
              {reportData && (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">
                        {reportData.title}
                      </h4>

                      <p className="text-xs text-slate-400">
                        {reportData.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPrintModalOpen(true)}
                      className="flex items-center gap-1.5 rounded-xl bg-[#061D42] px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      <Printer className="h-3.5 w-3.5 text-[#FFA928]" />
                      Print / Export
                    </button>
                  </div>

                  <DataTable
                    columns={reportData.columns}
                    rows={reportData.rows}
                    selectedRowIds={selectedRowIds}
                    toggleSelectAll={toggleSelectAll}
                    toggleSelectRow={toggleSelectRow}
                    handleSort={handleSort}
                    sortBy={filters.sortBy}
                    sortDirection={filters.sortDirection}
                  />
                </div>
              )}
            </div>
          ) : activeTab === "history" ? (
            // -------------------------------------------------------------
            // VIEW 14: SAVED REPORTS & HISTORY
            // -------------------------------------------------------------

            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-[#061D42]">
                  Saved Configurations &amp; Generation History
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Pre-configured report templates and history saved in secure
                  session persistence.
                </p>

                {savedConfigs.length === 0 ? (
                  <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-12 text-center">
                    <History className="h-10 w-10 text-slate-300" />

                    <p className="mt-3 text-xs font-semibold text-slate-600">
                      No saved configurations found
                    </p>

                    <p className="mt-1 text-[11px] text-slate-400">
                      Build a custom report in the Report Builder and click
                      &ldquo;Save Configuration&rdquo;.
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 divide-y divide-slate-100">
                    {savedConfigs.map((config) => (
                      <div
                        key={config.id}
                        className="flex items-center justify-between py-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-800">
                              {config.name}
                            </h4>

                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                              {config.category}
                            </span>
                          </div>

                          <p className="mt-1 text-xs text-slate-400">
                            Saved on{" "}
                            {new Date(
                              config.createdAt,
                            ).toLocaleDateString()}{" "}
                            &bull; {config.selectedFields.length} columns
                            &bull; Last record count:{" "}
                            {config.lastRecordCount || "-"}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab(config.category);
                              setFilters(config.filters);
                            }}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
                          >
                            Open Report
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteConfig(config.id)}
                            className="rounded-xl p-2 text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            // -------------------------------------------------------------
            // STANDARD REPORT DATA TABLE VIEW
            // -------------------------------------------------------------

            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div>
                  <h3 className="text-base font-bold text-[#061D42]">
                    {reportData?.title}
                  </h3>

                  <p className="text-xs text-slate-500">
                    {reportData?.description}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs font-medium">
                  {selectedRowIds.size > 0 && (
                    <span className="rounded-lg bg-[#FFA928]/20 px-3 py-1 font-bold text-[#061D42]">
                      {selectedRowIds.size} selected
                    </span>
                  )}

                  <span className="text-slate-500">
                    Showing{" "}
                    <strong className="text-slate-800">
                      {reportData?.rows.length || 0}
                    </strong>{" "}
                    of{" "}
                    <strong className="text-slate-800">
                      {reportData?.totalRecords || 0}
                    </strong>{" "}
                    records
                  </span>

                  {reportData?.summary &&
                    Object.entries(reportData.summary).map(([key, value]) => (
                      <span
                        key={key}
                        className="border-l border-slate-200 pl-4 text-slate-500"
                      >
                        {key}:{" "}
                        <strong className="text-[#061D42]">{value}</strong>
                      </span>
                    ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                {!reportData || reportData.rows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-16 text-center">
                    <FileText className="h-12 w-12 text-slate-300" />

                    <h4 className="mt-4 text-sm font-bold text-slate-700">
                      No Matching Records
                    </h4>

                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      {reportData?.emptyReason ||
                        "No database records matched your active filter criteria."}
                    </p>

                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
                    >
                      Clear Active Filters
                    </button>
                  </div>
                ) : (
                  <>
                    <DataTable
                      columns={reportData.columns}
                      rows={reportData.rows}
                      selectedRowIds={selectedRowIds}
                      toggleSelectAll={toggleSelectAll}
                      toggleSelectRow={toggleSelectRow}
                      handleSort={handleSort}
                      sortBy={filters.sortBy}
                      sortDirection={filters.sortDirection}
                    />

                    {/* Pagination */}
                    <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/50 px-6 py-4 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">
                          Rows per page:
                        </span>

                        <select
                          value={filters.pageSize || 25}
                          onChange={(event) =>
                            setFilters((current) => ({
                              ...current,
                              pageSize: Number(event.target.value),
                              page: 1,
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                        >
                          <option value="10">10</option>
                          <option value="25">25</option>
                          <option value="50">50</option>
                          <option value="100">100</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">
                          Page <strong>{reportData.page}</strong> of{" "}
                          <strong>{reportData.totalPages}</strong>
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={reportData.page <= 1}
                            onClick={() =>
                              setFilters((current) => ({
                                ...current,
                                page: (current.page || 1) - 1,
                              }))
                            }
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            disabled={
                              reportData.page >= reportData.totalPages
                            }
                            onClick={() =>
                              setFilters((current) => ({
                                ...current,
                                page: (current.page || 1) + 1,
                              }))
                            }
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* -------------------------------------------------------- */}
      {/* 3. PRINT PREVIEW & EXPORT MODAL */}
      {/* -------------------------------------------------------- */}

      {reportData && (
        <ReportsPrintModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          reportData={reportData}
          selectedRows={selectedRowIds}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------
// SUMMARY CARD COMPONENT
// -------------------------------------------------------------

function SummaryCard({
  label,
  value,
  subtitle,
  icon: Icon,
  color,
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  color: "blue" | "gold" | "green" | "purple" | "rose" | "indigo";
}) {
  const colorMap = {
    blue: "bg-[#061D42]/10 text-[#061D42] border-[#061D42]/20",
    gold: "bg-[#FFA928]/20 text-[#061D42] border-[#FFA928]/30",
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    purple: "bg-purple-50 text-purple-700 border-purple-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  };

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition hover:shadow-md">
      <div className="flex items-center justify-between">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>

        <div
          className={`flex h-8 w-8 items-center justify-center rounded-xl border ${colorMap[color]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="mt-3">
        <div className="truncate text-lg font-extrabold tracking-tight text-slate-900">
          {value}
        </div>

        {subtitle && (
          <p className="mt-0.5 truncate text-[10px] font-medium text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// REUSABLE DATA TABLE COMPONENT
// -------------------------------------------------------------

function DataTable({
  columns,
  rows,
  selectedRowIds,
  toggleSelectAll,
  toggleSelectRow,
  handleSort,
  sortBy,
  sortDirection,
}: {
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  selectedRowIds: Set<string>;
  toggleSelectAll: () => void;
  toggleSelectRow: (id: string) => void;
  handleSort: (key: string) => void;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
}) {
  const allSelected =
    rows.length > 0 && selectedRowIds.size === rows.length;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <th className="w-10 px-4 py-3">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleSelectAll}
                className="rounded border-slate-300 text-[#061D42] focus:ring-[#FFA928]"
              />
            </th>

            {columns.map((column) => {
              const isSorted = sortBy === column.key;

              return (
                <th
                  key={column.key}
                  onClick={() => handleSort(column.key)}
                  className={`cursor-pointer select-none px-4 py-3 text-[11px] font-bold uppercase tracking-wider transition hover:text-[#061D42] ${
                    column.align === "right"
                      ? "text-right"
                      : column.align === "center"
                        ? "text-center"
                        : "text-left"
                  }`}
                >
                  <div
                    className={`inline-flex items-center gap-1.5 ${
                      column.align === "right" ? "justify-end" : ""
                    }`}
                  >
                    <span>{column.label}</span>

                    <ArrowUpDown
                      aria-label={
                        isSorted
                          ? `Sorted ${sortDirection || "asc"}`
                          : "Not sorted"
                      }
                      className={`h-3 w-3 ${
                        isSorted
                          ? "text-[#061D42]"
                          : "text-slate-300"
                      }`}
                    />
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {rows.map((row, index) => {
            const isSelected = selectedRowIds.has(String(row.id));

            return (
              <tr
                key={String(row.id || index)}
                className={`transition-colors ${
                  isSelected
                    ? "bg-amber-50/50"
                    : index % 2 === 1
                      ? "bg-slate-50/30"
                      : "bg-white"
                } hover:bg-slate-50`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectRow(String(row.id))}
                    className="rounded border-slate-300 text-[#061D42] focus:ring-[#FFA928]"
                  />
                </td>

                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3 text-slate-700 ${
                      column.align === "right"
                        ? "text-right font-mono"
                        : column.align === "center"
                          ? "text-center"
                          : "text-left"
                    }`}
                  >
                    {renderTableCell(row[column.key], column)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// -------------------------------------------------------------
// TABLE CELL FORMATTER
// -------------------------------------------------------------

function renderTableCell(val: unknown, col: ReportColumn) {
  if (val === null || val === undefined || val === "") {
    return <span className="text-slate-300">-</span>;
  }

  if (col.format === "badge") {
    const status = String(val).toLowerCase();

    let badgeClass = "bg-slate-100 text-slate-700";

    if (
      [
        "active",
        "paid",
        "present",
        "satisfactory",
        "completed",
        "sent",
        "delivered",
      ].includes(status)
    ) {
      badgeClass = "bg-emerald-100 text-emerald-800";
    } else if (
      [
        "inactive",
        "unpaid",
        "absent",
        "defaulter",
        "failed",
        "cancelled",
      ].includes(status)
    ) {
      badgeClass = "bg-rose-100 text-rose-800";
    } else if (
      ["late", "partial", "pending", "queued"].includes(status)
    ) {
      badgeClass = "bg-amber-100 text-amber-800";
    }

    return (
      <span
        className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}
      >
        {String(val)}
      </span>
    );
  }

  return String(val);
}
