"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Banknote,
  Check,
  Download,
  FileText,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

type SalaryItem = {
  id: string;
  payroll_id: string;
  component_type: "allowance" | "deduction";
  component_name: string;
  amount: number;
  source: string;
  remarks: string | null;
};

type SalaryPayment = {
  id: string;
  payroll_id: string;
  payment_number: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  transaction_reference?: string | null;
  remarks?: string | null;
};

type RecurringComponent = {
  id: string;
  staff_id: string;
  component_type: "allowance" | "deduction";
  component_name: string;
  amount: number;
  is_active: boolean;
  effective_from: string;
  effective_to: string | null;
};

type SalaryRow = {
  id: string;
  staff_id: string;
  salary_month: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  payroll_status: string;
  raw_payroll_status: string;
  generated_at: string | null;
  salary_slip_number: string | null;
  employee_number: string;
  employee_name: string;
  photo_url: string | null;
  designation_name: string | null;
  employment_status: string;
  present_days: number;
  absent_days: number;
  leave_days: number;
  late_days: number;
  paid_amount: number;
  remaining_amount: number;
  items: SalaryItem[];
  payments: SalaryPayment[];
  remarks: string | null;
};

type Summary = {
  total_basic_salary: number;
  total_allowances: number;
  total_deductions: number;
  total_net_salary: number;
  total_paid_amount: number;
  total_remaining_amount: number;
  draft_count: number;
  cancelled_count: number;
};

type DashboardPayload = {
  is_teacher: boolean;
  can_manage: boolean;
  salary_month: string;
  rows: SalaryRow[];
  year_rows: SalaryRow[];
  monthly_summary: Summary;
  yearly_summary: Summary;
  status_overview?: Array<{ status: string; count: number }>;
  recent_payments?: Array<SalaryPayment & { employee_name: string; employee_number: string }>;
  staff?: {
    id: string;
    employee_number: string;
    employee_name: string;
    photo_url: string | null;
    designation_name: string | null;
  };
};

type AdjustmentDraft = {
  id: string | null;
  component_type: "allowance" | "deduction";
  component_name: string;
  amount: string;
  remarks: string;
};

const cardClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#FFA928] focus:ring-4 focus:ring-amber-500/10 disabled:bg-slate-100";
const labelClass = "mb-1.5 block text-xs font-semibold text-slate-600";
const months = [
  ["01", "January"], ["02", "February"], ["03", "March"], ["04", "April"],
  ["05", "May"], ["06", "June"], ["07", "July"], ["08", "August"],
  ["09", "September"], ["10", "October"], ["11", "November"], ["12", "December"],
];
const paymentMethods = [
  ["cash", "Cash"], ["bank", "Bank"], ["online", "Online"],
  ["cheque", "Cheque"], ["card", "Card"],
];

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatMonth(month: string) {
  const [year, value] = month.slice(0, 7).split("-");
  const label = months.find(([key]) => key === value)?.[1];
  return label ? `${label} ${year}` : month;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function exportSalaryCsv(rows: SalaryRow[], filename: string) {
  const headers = [
    "Salary Month", "Employee Number", "Staff Name", "Designation", "Basic Salary",
    "Present Days", "Absent Days", "Leave Days", "Late Days", "Allowances",
    "Manual Deductions", "Net Salary", "Paid Amount", "Remaining Amount", "Status",
  ];
  const csvCell = (value: string | number) => {
    let text = String(value);
    if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const lines = [
    headers,
    ...rows.map((row) => [
      formatMonth(row.salary_month), row.employee_number, row.employee_name,
      row.designation_name || "", row.basic_salary, row.present_days, row.absent_days,
      row.leave_days, row.late_days, row.allowances, row.deductions, row.net_salary,
      row.paid_amount, row.remaining_amount, statusLabel(row.payroll_status),
    ]),
  ];
  const blob = new Blob([lines.map((line) => line.map(csvCell).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    not_started: "Not prepared",
    draft: "Draft",
    approved: "Approved",
    partially_paid: "Partially Paid",
    paid: "Paid",
    cancelled: "Cancelled",
  };
  return labels[status] || status;
}

function statusClass(status: string) {
  const styles: Record<string, string> = {
    not_started: "bg-slate-100 text-slate-600",
    draft: "bg-blue-100 text-blue-800",
    approved: "bg-amber-100 text-amber-800",
    partially_paid: "bg-violet-100 text-violet-800",
    paid: "bg-emerald-100 text-emerald-800",
    cancelled: "bg-rose-100 text-rose-800",
  };
  return styles[status] || styles.not_started;
}

function SummaryCard({ title, amount }: { title: string; amount: number }) {
  return (
    <article className={cardClass}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 text-xl font-black text-[#061D42]">{formatMoney(amount)}</p>
    </article>
  );
}

function SalaryAvatar({ row, size = 40 }: { row: SalaryRow; size?: number }) {
  return row.photo_url ? (
    <Image
      src={row.photo_url}
      alt={`${row.employee_name} profile`}
      width={size}
      height={size}
      unoptimized
      className="rounded-full object-cover ring-1 ring-slate-200"
    />
  ) : (
    <span
      aria-label={`${row.employee_name} photo unavailable`}
      className="flex items-center justify-center rounded-full bg-blue-50 font-bold text-[#17447A]"
      style={{ width: size, height: size }}
    >
      {row.employee_name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function PayrollWorkspace({ isTeacher }: { isTeacher: boolean }) {
  const now = new Date();
  const initialSalaryMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1).padStart(2, "0"));
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<SalaryRow | null>(null);
  const [editing, setEditing] = useState<SalaryRow | null>(null);
  const [basicSalary, setBasicSalary] = useState("");
  const [adjustment, setAdjustment] = useState<AdjustmentDraft>({
    id: null,
    component_type: "deduction",
    component_name: "",
    amount: "",
    remarks: "",
  });
  const [paymentTarget, setPaymentTarget] = useState<SalaryRow | null>(null);
  const [payment, setPayment] = useState({
    amount: "",
    payment_date: new Date().toISOString().slice(0, 10),
    payment_method: "bank",
    transaction_reference: "",
    remarks: "",
  });
  const [printRow, setPrintRow] = useState<SalaryRow | null>(null);
  const [printRegister, setPrintRegister] = useState(false);
  const [printYear, setPrintYear] = useState(false);
  const [recurringComponents, setRecurringComponents] = useState<RecurringComponent[]>([]);
  const [componentDraft, setComponentDraft] = useState({
    id: "",
    staff_id: "",
    component_type: "allowance" as "allowance" | "deduction",
    component_name: "",
    amount: "",
    effective_from: `${initialSalaryMonth}-01`,
    effective_to: "",
    is_active: true,
  });
  const [componentEditing, setComponentEditing] = useState(false);

  const salaryMonth = `${year}-${month}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ salary_month: salaryMonth, year });
      const response = await fetch(`/api/payroll?${query}`, {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load salary information.");
      setData(result as DashboardPayload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load salary information.");
    } finally {
      setLoading(false);
    }
  }, [salaryMonth, year]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visibleRows = useMemo(() => {
    const rows = isTeacher ? data?.year_rows || [] : data?.rows || [];
    const normalized = search.trim().toLocaleLowerCase();
    return rows.filter((row) => {
      if (row.salary_month.slice(0, 4) !== year) return false;
      if (!isTeacher && row.salary_month !== salaryMonth) return false;
      if (statusFilter && row.payroll_status !== statusFilter) return false;
      return !normalized || `${row.employee_name} ${row.employee_number} ${row.designation_name || ""}`
        .toLocaleLowerCase()
        .includes(normalized);
    });
  }, [data, isTeacher, salaryMonth, search, statusFilter, year]);

  const selectedSummary = data?.monthly_summary;
  const yearlySummary = data?.yearly_summary;
  const canViewReports = !isTeacher && Boolean(data);
  const manager = !isTeacher && Boolean(data?.can_manage);

  const loadComponents = useCallback(async () => {
    const response = await fetch("/api/payroll/components", {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load recurring salary components.");
    setRecurringComponents(result.components as RecurringComponent[]);
  }, []);

  useEffect(() => {
    if (!manager) return;
    const timer = window.setTimeout(() => {
      void loadComponents().catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : "Unable to load recurring salary components.");
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadComponents, manager]);

  async function send(
    url: string,
    method: string,
    body?: Record<string, unknown>
  ) {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Salary action failed.");
    return result;
  }

  async function runAction(action: () => Promise<string | void>, successMessage: string) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const actionMessage = await action();
      setNotice(actionMessage || successMessage);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Salary action failed.");
    } finally {
      setSaving(false);
    }
  }

  function prepareMonth() {
    if (!window.confirm(
      `Prepare salary drafts for all active staff for ${formatMonth(salaryMonth)}? This creates real draft salary records. Attendance will not be used to calculate deductions.`
    )) return;
    void runAction(
      async () => {
        const result = await send("/api/payroll", "POST", { salary_month: salaryMonth });
        return result.message as string;
      },
      "Salary preparation completed."
    );
  }

  function approve(row: SalaryRow) {
    if (!window.confirm(`Approve ${row.employee_name}'s ${formatMonth(row.salary_month)} salary?`)) return;
    void runAction(
      async () => { await send(`/api/payroll/${row.id}/approve`, "POST", {}); },
      "Salary approved."
    );
  }

  function cancel(row: SalaryRow) {
    if (!window.confirm(
      `Cancel ${row.employee_name}'s ${formatMonth(row.salary_month)} salary? This is allowed only when no payment has been recorded.`
    )) return;
    void runAction(
      async () => { await send(`/api/payroll/${row.id}/cancel`, "POST", { remarks: "Cancelled by authorized salary manager." }); },
      "Salary cancelled."
    );
  }

  function openEdit(row: SalaryRow) {
    setEditing(row);
    setBasicSalary(String(row.basic_salary));
    setAdjustment({
      id: null,
      component_type: "deduction",
      component_name: "",
      amount: "",
      remarks: "",
    });
  }

  function openPayment(row: SalaryRow) {
    setPaymentTarget(row);
    setPayment({
      amount: String(row.remaining_amount),
      payment_date: new Date().toISOString().slice(0, 10),
      payment_method: "bank",
      transaction_reference: "",
      remarks: "",
    });
  }

  function editRecurringComponent(component: RecurringComponent) {
    setComponentEditing(true);
    setComponentDraft({
      id: component.id,
      staff_id: component.staff_id,
      component_type: component.component_type,
      component_name: component.component_name,
      amount: String(component.amount),
      effective_from: component.effective_from.slice(0, 10),
      effective_to: component.effective_to?.slice(0, 10) || "",
      is_active: component.is_active,
    });
  }

  function resetRecurringComponent() {
    setComponentEditing(false);
    setComponentDraft({
      id: "",
      staff_id: "",
      component_type: "allowance",
      component_name: "",
      amount: "",
      effective_from: `${salaryMonth}-01`,
      effective_to: "",
      is_active: true,
    });
  }

  function openPrint(row: SalaryRow) {
    setPrintRow(row);
    setPrintRegister(false);
    setPrintYear(false);
    window.setTimeout(() => window.print(), 80);
  }

  function printSalaryRegister(yearly = false) {
    setPrintRow(null);
    setPrintRegister(true);
    setPrintYear(yearly);
    window.setTimeout(() => window.print(), 80);
  }

  const printRows = printYear
    ? (data?.year_rows || []).filter((row) => row.salary_month.slice(0, 4) === year)
    : data?.rows || [];
  const rowsForPrint = printRows;
  const summaryForPrint = printYear ? yearlySummary : selectedSummary;

  const years = Array.from({ length: 16 }, (_, index) => String(now.getFullYear() - index));

  return (
    <>
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          body { background: white !important; }
          .salary-screen { display: none !important; }
          .salary-print { display: block !important; }
          .salary-print table { width: 100%; border-collapse: collapse; }
          .salary-print thead { display: table-header-group; }
          .salary-print tr { break-inside: avoid; }
          .salary-print th, .salary-print td { border: 1px solid #cbd5e1; padding: 5px 6px; font-size: 8pt; }
          .salary-print th { background: #eaf0f7 !important; color: #061D42 !important; }
          .salary-slip { page-break-after: always; }
          .salary-register-signatures { break-inside: avoid; }
        }
      `}</style>

      <main className="salary-screen min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-9">
        <div className="mx-auto max-w-[1600px] space-y-5">
          <header className="rounded-3xl bg-[#061D42] px-5 py-6 text-white shadow-sm sm:px-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <Image src="/logo.png" alt="The Creative Schooling System logo" width={60} height={60} className="rounded-xl bg-white p-1" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFA928]">The Creative Schooling System™</p>
                  <h1 className="mt-1 text-2xl font-black sm:text-3xl">Salary Management</h1>
                  <p className="mt-1 text-sm text-blue-100">A Project of RHB Group · PKR · Monthly salary register</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold hover:bg-white/10 disabled:opacity-60">
                  <RefreshCw size={16} /> Refresh
                </button>
                {canViewReports && (
                  <>
                    <button type="button" onClick={() => printSalaryRegister(false)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold hover:bg-white/10">
                      <Printer size={16} /> Print monthly register
                    </button>
                    <button type="button" onClick={() => printSalaryRegister(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#FFA928] px-4 py-2.5 text-sm font-extrabold text-[#061D42] hover:bg-amber-300">
                      <Printer size={16} /> Print yearly report
                    </button>
                  </>
                )}
              </div>
            </div>
          </header>

          {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}
          {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check size={18} className="mt-0.5 shrink-0" />{notice}</div>}

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <SummaryCard title="Basic Salary" amount={selectedSummary?.total_basic_salary || 0} />
            <SummaryCard title="Allowances" amount={selectedSummary?.total_allowances || 0} />
            <SummaryCard title="Deductions" amount={selectedSummary?.total_deductions || 0} />
            <SummaryCard title="Net Salary" amount={selectedSummary?.total_net_salary || 0} />
            <SummaryCard title="Paid Amount" amount={selectedSummary?.total_paid_amount || 0} />
            <SummaryCard title="Remaining Amount" amount={selectedSummary?.total_remaining_amount || 0} />
          </section>
          <p className="-mt-3 px-1 text-xs text-slate-500">
            {isTeacher
              ? "Totals reflect your saved salary records for the selected month."
              : "Totals reflect saved salary records only; unprepared staff previews are not included."}
          </p>

          <section className={`${cardClass} space-y-4`}>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[#061D42]">{isTeacher ? "My Salary History" : "Monthly Salary Register"}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Attendance is informational only. Net salary equals basic salary plus allowances minus manual deductions.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label>
                  <span className={labelClass}>Year</span>
                  <select className={inputClass} value={year} onChange={(event) => setYear(event.target.value)}>
                    {years.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>Month</span>
                  <select className={inputClass} value={month} onChange={(event) => setMonth(event.target.value)}>
                    {months.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>Salary status</span>
                  <select className={inputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} disabled={isTeacher}>
                    <option value="">All statuses</option>
                    <option value="not_started">Not prepared</option>
                    <option value="draft">Draft</option>
                    <option value="approved">Approved</option>
                    <option value="partially_paid">Partially Paid</option>
                    <option value="paid">Paid</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label>
                  <span className={labelClass}>Search staff</span>
                  <span className="relative block">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input className={`${inputClass} pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or employee #" />
                  </span>
                </label>
              </div>
            </div>

            {manager && (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-bold text-[#061D42]">Prepare salary for {formatMonth(salaryMonth)}</p>
                  <p className="mt-1 text-xs text-slate-600">Creates draft records for all active staff. Existing month records are protected from duplicates.</p>
                </div>
                <button type="button" onClick={prepareMonth} disabled={saving} className="shrink-0 rounded-xl bg-[#FFA928] px-5 py-2.5 text-sm font-extrabold text-[#061D42] disabled:opacity-60">
                  {saving ? "Please wait…" : "Create / Prepare Salary"}
                </button>
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" />Loading salary records…</div>
            ) : visibleRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                <FileText className="mx-auto text-slate-400" size={26} />
                <p className="mt-3 font-semibold text-slate-700">No salary records for this selection.</p>
                <p className="mt-1 text-sm text-slate-500">{isTeacher ? "Your salary history will appear here when available." : "Prepare the selected month to review draft salaries."}</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[1500px] text-left text-xs">
                  <thead className="bg-[#061D42] text-white">
                    <tr>
                      <th className="px-3 py-3">Staff Member</th>
                      <th className="px-3 py-3">Designation</th>
                      <th className="px-3 py-3">Basic</th>
                      <th className="px-3 py-3">Present</th>
                      <th className="px-3 py-3">Absent</th>
                      <th className="px-3 py-3">Leave</th>
                      <th className="px-3 py-3">Late</th>
                      <th className="px-3 py-3">Allowances</th>
                      <th className="px-3 py-3">Manual Deduction</th>
                      <th className="px-3 py-3">Net Salary</th>
                      <th className="px-3 py-3">Paid</th>
                      <th className="px-3 py-3">Remaining</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.map((row) => (
                      <tr key={row.id || `${row.staff_id}:${row.salary_month}`} className="align-top hover:bg-slate-50">
                        <td className="px-3 py-3">
                          <div className="flex min-w-[190px] items-center gap-2">
                            <SalaryAvatar row={row} size={38} />
                            <span>
                              <strong className="block text-slate-800">{row.employee_name}</strong>
                              <span className="text-slate-500">{row.employee_number} · {formatMonth(row.salary_month)}</span>
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">{row.designation_name || "—"}</td>
                        <td className="px-3 py-3 font-medium">{formatMoney(row.basic_salary)}</td>
                        <td className="px-3 py-3 text-center">{row.present_days}</td>
                        <td className="px-3 py-3 text-center">{row.absent_days}</td>
                        <td className="px-3 py-3 text-center">{row.leave_days}</td>
                        <td className="px-3 py-3 text-center">{row.late_days}</td>
                        <td className="px-3 py-3 text-emerald-700">{formatMoney(row.allowances)}</td>
                        <td className="px-3 py-3 text-rose-700">{formatMoney(row.deductions)}</td>
                        <td className="px-3 py-3 font-extrabold text-[#061D42]">{formatMoney(row.net_salary)}</td>
                        <td className="px-3 py-3 text-emerald-700">{formatMoney(row.paid_amount)}</td>
                        <td className="px-3 py-3 font-bold">{formatMoney(row.remaining_amount)}</td>
                        <td className="px-3 py-3"><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 font-bold ${statusClass(row.payroll_status)}`}>{statusLabel(row.payroll_status)}</span></td>
                        <td className="px-3 py-3">
                          <div className="flex min-w-[250px] flex-wrap gap-1.5">
                            <button type="button" onClick={() => setDetail(row)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold hover:bg-slate-50">View Salary</button>
                            {manager && row.raw_payroll_status === "draft" && (
                              <button type="button" onClick={() => openEdit(row)} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 font-bold text-blue-800"><Pencil size={12} />Edit</button>
                            )}
                            {manager && row.raw_payroll_status === "draft" && (
                              <button type="button" onClick={() => approve(row)} disabled={saving} className="rounded-lg bg-[#061D42] px-2.5 py-1.5 font-bold text-white disabled:opacity-60">Approve</button>
                            )}
                            {manager && ["approved", "partially_paid"].includes(row.payroll_status) && row.remaining_amount > 0 && (
                              <button type="button" onClick={() => openPayment(row)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-800"><Banknote size={13} />Paid</button>
                            )}
                            {manager && ["draft", "approved"].includes(row.raw_payroll_status) && row.paid_amount === 0 && (
                              <button type="button" onClick={() => cancel(row)} disabled={saving} className="rounded-lg bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 disabled:opacity-60">Cancel</button>
                            )}
                            {row.id && (
                              <button type="button" onClick={() => openPrint(row)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold hover:bg-slate-50"><Printer size={12} />Print Slip</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canViewReports && (
            <section className="grid gap-5 lg:grid-cols-2">
              <div className={cardClass}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-[#061D42]">Monthly Report · {formatMonth(salaryMonth)}</h2>
                    <p className="mt-1 text-xs text-slate-500">Totals for the selected month’s saved salary records.</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => exportSalaryCsv(data?.rows || [], `salary-register-${salaryMonth}.csv`)} aria-label="Export monthly salary report as CSV" className="rounded-lg border border-slate-200 p-2"><Download size={16} /></button>
                    <button type="button" onClick={() => printSalaryRegister(false)} aria-label="Print monthly salary report" className="rounded-lg border border-slate-200 p-2"><Printer size={16} /></button>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <p>Basic <strong className="block">{formatMoney(selectedSummary?.total_basic_salary || 0)}</strong></p>
                  <p>Allowances <strong className="block">{formatMoney(selectedSummary?.total_allowances || 0)}</strong></p>
                  <p>Deductions <strong className="block">{formatMoney(selectedSummary?.total_deductions || 0)}</strong></p>
                  <p>Net <strong className="block">{formatMoney(selectedSummary?.total_net_salary || 0)}</strong></p>
                  <p>Paid <strong className="block">{formatMoney(selectedSummary?.total_paid_amount || 0)}</strong></p>
                  <p>Remaining <strong className="block">{formatMoney(selectedSummary?.total_remaining_amount || 0)}</strong></p>
                </div>
              </div>
              <div className={cardClass}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-[#061D42]">Yearly Report · {year}</h2>
                    <p className="mt-1 text-xs text-slate-500">Cancelled records are excluded from financial totals.</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => exportSalaryCsv(data?.year_rows || [], `salary-report-${year}.csv`)} aria-label="Export yearly salary report as CSV" className="rounded-lg border border-slate-200 p-2"><Download size={16} /></button>
                    <button type="button" onClick={() => printSalaryRegister(true)} aria-label="Print yearly salary report" className="rounded-lg border border-slate-200 p-2"><Printer size={16} /></button>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <p>Basic <strong className="block">{formatMoney(yearlySummary?.total_basic_salary || 0)}</strong></p>
                  <p>Allowances <strong className="block">{formatMoney(yearlySummary?.total_allowances || 0)}</strong></p>
                  <p>Deductions <strong className="block">{formatMoney(yearlySummary?.total_deductions || 0)}</strong></p>
                  <p>Net <strong className="block">{formatMoney(yearlySummary?.total_net_salary || 0)}</strong></p>
                  <p>Paid <strong className="block">{formatMoney(yearlySummary?.total_paid_amount || 0)}</strong></p>
                  <p>Remaining <strong className="block">{formatMoney(yearlySummary?.total_remaining_amount || 0)}</strong></p>
                </div>
              </div>
            </section>
          )}

          {manager && (
            <section className={`${cardClass} space-y-4`}>
              <div>
                <h2 className="font-extrabold text-[#061D42]">Recurring Salary Components</h2>
                <p className="mt-1 text-xs text-slate-500">Active components are included by the existing monthly salary generation RPC when their effective dates apply. Attendance never changes these amounts.</p>
              </div>
              <form className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => {
                event.preventDefault();
                void runAction(async () => {
                  await send("/api/payroll/components", "POST", {
                    ...componentDraft,
                    id: componentDraft.id || undefined,
                    amount: Number(componentDraft.amount),
                    effective_to: componentDraft.effective_to || null,
                    is_active: componentDraft.is_active,
                  });
                  await loadComponents();
                  resetRecurringComponent();
                }, componentEditing ? "Recurring component updated." : "Recurring component added.");
              }}>
                <label>
                  <span className={labelClass}>Staff member</span>
                  <select className={inputClass} value={componentDraft.staff_id} onChange={(event) => setComponentDraft((current) => ({ ...current, staff_id: event.target.value }))} required>
                    <option value="">Select active staff</option>
                    {componentEditing && componentDraft.staff_id && !data?.rows.some((row) => row.staff_id === componentDraft.staff_id) && (
                      <option value={componentDraft.staff_id}>Existing staff record</option>
                    )}
                    {(data?.rows || []).filter((row) => row.employment_status === "active").map((row) => (
                      <option key={row.staff_id} value={row.staff_id}>{row.employee_number} · {row.employee_name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={labelClass}>Component type</span>
                  <select className={inputClass} value={componentDraft.component_type} onChange={(event) => setComponentDraft((current) => ({ ...current, component_type: event.target.value as "allowance" | "deduction" }))}>
                    <option value="allowance">Allowance</option>
                    <option value="deduction">Deduction</option>
                  </select>
                </label>
                <label>
                  <span className={labelClass}>Component name</span>
                  <input className={inputClass} value={componentDraft.component_name} onChange={(event) => setComponentDraft((current) => ({ ...current, component_name: event.target.value }))} required />
                </label>
                <label>
                  <span className={labelClass}>Amount (PKR)</span>
                  <input className={inputClass} type="number" min="0.01" step="0.01" value={componentDraft.amount} onChange={(event) => setComponentDraft((current) => ({ ...current, amount: event.target.value }))} required />
                </label>
                <label>
                  <span className={labelClass}>Effective from</span>
                  <input className={inputClass} type="date" value={componentDraft.effective_from} onChange={(event) => setComponentDraft((current) => ({ ...current, effective_from: event.target.value }))} required />
                </label>
                <label>
                  <span className={labelClass}>Effective to (optional)</span>
                  <input className={inputClass} type="date" value={componentDraft.effective_to} onChange={(event) => setComponentDraft((current) => ({ ...current, effective_to: event.target.value }))} />
                </label>
                <div className="flex gap-2 sm:col-span-2 xl:col-span-3">
                  <button type="submit" disabled={saving} className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{componentEditing ? "Save component" : "Add recurring component"}</button>
                  {componentEditing && <button type="button" onClick={resetRecurringComponent} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold">Cancel edit</button>}
                </div>
              </form>

              {recurringComponents.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-500">No recurring salary components are recorded.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[800px] text-left text-xs">
                    <thead className="bg-[#061D42] text-white">
                      <tr>{["Staff", "Component", "Type", "Amount", "Effective period", "Status", "Actions"].map((item) => <th key={item} className="px-3 py-2.5">{item}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recurringComponents.map((component) => {
                        const staffRow = data?.rows.find((row) => row.staff_id === component.staff_id);
                        return (
                          <tr key={component.id}>
                            <td className="px-3 py-2.5">{staffRow ? `${staffRow.employee_number} · ${staffRow.employee_name}` : "Staff record"}</td>
                            <td className="px-3 py-2.5">{component.component_name}</td>
                            <td className="px-3 py-2.5 capitalize">{component.component_type}</td>
                            <td className="px-3 py-2.5">{formatMoney(component.amount)}</td>
                            <td className="px-3 py-2.5">{formatDate(component.effective_from)} – {component.effective_to ? formatDate(component.effective_to) : "No end date"}</td>
                            <td className="px-3 py-2.5">{component.is_active ? "Active" : "Inactive"}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex gap-2">
                                <button type="button" onClick={() => editRecurringComponent(component)} className="rounded-md border border-slate-200 px-2 py-1 font-semibold">Edit</button>
                                <button type="button" disabled={saving} onClick={() => void runAction(async () => {
                                  await send("/api/payroll/components", "POST", { action: "toggle", id: component.id });
                                  await loadComponents();
                                }, component.is_active ? "Recurring component deactivated." : "Recurring component activated.")} className="rounded-md border border-slate-200 px-2 py-1 font-semibold disabled:opacity-60">{component.is_active ? "Deactivate" : "Activate"}</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {isTeacher && (
            <section className={cardClass}>
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-600" />
                <h2 className="font-extrabold text-[#061D42]">Private salary history</h2>
              </div>
              <p className="mt-2 text-sm text-slate-600">This page is limited to the salary records and payment history linked to your authenticated Teacher account.</p>
              <h3 className="mt-5 font-bold text-[#061D42]">Yearly Salary Summary · {year}</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ["Basic", yearlySummary?.total_basic_salary],
                  ["Allowances", yearlySummary?.total_allowances],
                  ["Deductions", yearlySummary?.total_deductions],
                  ["Net", yearlySummary?.total_net_salary],
                  ["Paid", yearlySummary?.total_paid_amount],
                  ["Remaining", yearlySummary?.total_remaining_amount],
                ].map(([label, amount]) => (
                  <p key={label} className="rounded-lg bg-slate-50 p-3 text-slate-500">
                    {label}<strong className="mt-1 block text-slate-800">{formatMoney(Number(amount || 0))}</strong>
                  </p>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <section className={`salary-print ${printRow || printRegister ? "hidden" : "hidden"} bg-white text-slate-900`}>
        {printRegister && (
          <div className="salary-print mx-auto max-w-full bg-white p-3 text-slate-900">
            <PrintHeader title={printYear ? "Yearly Salary Report" : "Monthly Salary Register"} period={printYear ? year : formatMonth(salaryMonth)} />
            <p className="mb-3 text-xs">Scope: all active staff and existing historical salary records · Currency: PKR</p>
            <table>
              <thead>
                <tr>
                  <th>Employee #</th><th>Staff Name</th><th>Basic</th><th>Attendance (P/A/L/Lt)</th>
                  <th>Allowances</th><th>Deduction</th><th>Net</th><th>Paid</th><th>Remaining</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rowsForPrint.map((row) => (
                  <tr key={`${row.id}:${row.salary_month}`}>
                    <td>{row.employee_number}</td>
                    <td>{row.employee_name}</td>
                    <td>{formatMoney(row.basic_salary)}</td>
                    <td>{row.present_days}/{row.absent_days}/{row.leave_days}/{row.late_days}</td>
                    <td>{formatMoney(row.allowances)}</td>
                    <td>{formatMoney(row.deductions)}</td>
                    <td>{formatMoney(row.net_salary)}</td>
                    <td>{formatMoney(row.paid_amount)}</td>
                    <td>{formatMoney(row.remaining_amount)}</td>
                    <td>{statusLabel(row.payroll_status)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={2}>Totals</th>
                  <th>{formatMoney(summaryForPrint?.total_basic_salary || 0)}</th>
                  <th>Informational</th>
                  <th>{formatMoney(summaryForPrint?.total_allowances || 0)}</th>
                  <th>{formatMoney(summaryForPrint?.total_deductions || 0)}</th>
                  <th>{formatMoney(summaryForPrint?.total_net_salary || 0)}</th>
                  <th>{formatMoney(summaryForPrint?.total_paid_amount || 0)}</th>
                  <th>{formatMoney(summaryForPrint?.total_remaining_amount || 0)}</th>
                  <th />
                </tr>
              </tfoot>
            </table>
            <div className="salary-register-signatures mt-14 grid grid-cols-2 gap-12 text-center text-xs">
              {["Prepared By", "Accountant", "Principal / School Director", "Authorized Signature"].map((signature) => (
                <div key={signature} className="border-t border-slate-600 pt-2">{signature}</div>
              ))}
            </div>
          </div>
        )}
        {printRow && <SalarySlip row={printRow} />}
      </section>

      {detail && (
        <Modal title="Salary Details" onClose={() => setDetail(null)}>
          <SalaryDetails row={detail} />
        </Modal>
      )}

      {editing && (
        <Modal title={`Edit Draft · ${editing.employee_name}`} onClose={() => setEditing(null)}>
          <div className="space-y-5">
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <p><strong>{editing.employee_number}</strong> · {formatMonth(editing.salary_month)}</p>
              <p className="mt-1 text-xs text-slate-600">Attendance is not used to calculate salary deductions.</p>
            </div>
            <form className="space-y-3" onSubmit={(event) => {
              event.preventDefault();
              void runAction(async () => {
                await send(`/api/payroll/${editing.id}/basic`, "PATCH", { basic_salary: Number(basicSalary) });
                setEditing(null);
              }, "Draft salary updated.");
            }}>
              <label className="block">
                <span className={labelClass}>Basic salary (PKR)</span>
                <input className={inputClass} type="number" min="0" step="0.01" value={basicSalary} onChange={(event) => setBasicSalary(event.target.value)} required />
              </label>
              <p className="text-xs text-slate-500">Net salary = basic salary + allowances − deductions.</p>
              <button type="submit" disabled={saving} className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">Save basic salary</button>
            </form>

            <div className="border-t border-slate-200 pt-4">
              <h3 className="mb-3 font-bold text-[#061D42]">Allowances &amp; manual deductions</h3>
              <div className="space-y-2">
                {editing.items.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                    <span><strong>{item.component_name}</strong><span className="ml-2 text-xs text-slate-500">{item.component_type}</span></span>
                    <span className="font-bold">{formatMoney(item.amount)}</span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setAdjustment({ id: item.id, component_type: item.component_type, component_name: item.component_name, amount: String(item.amount), remarks: item.remarks || "" })} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold">Edit</button>
                      <button type="button" onClick={() => void runAction(async () => {
                        await send(`/api/payroll/${editing.id}/items?item_id=${item.id}`, "DELETE");
                        setEditing(null);
                      }, "Salary adjustment removed.")} className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-bold text-rose-700">Remove</button>
                    </div>
                  </div>
                ))}
                {editing.items.length === 0 && <p className="text-sm text-slate-500">No adjustments are recorded for this draft.</p>}
              </div>
            </div>

            <form className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2" onSubmit={(event) => {
              event.preventDefault();
              void runAction(async () => {
                const endpoint = adjustment.id
                  ? `/api/payroll/${editing.id}/items?item_id=${adjustment.id}`
                  : `/api/payroll/${editing.id}/items`;
                await send(endpoint, adjustment.id ? "PATCH" : "POST", {
                  component_type: adjustment.component_type,
                  component_name: adjustment.component_name,
                  amount: Number(adjustment.amount),
                  remarks: adjustment.remarks,
                });
                setAdjustment({ id: null, component_type: "deduction", component_name: "", amount: "", remarks: "" });
                setEditing(null);
              }, "Salary adjustment saved.");
            }}>
              <label>
                <span className={labelClass}>{adjustment.id ? "Adjustment type" : "New adjustment type"}</span>
                <select className={inputClass} value={adjustment.component_type} onChange={(event) => setAdjustment((current) => ({ ...current, component_type: event.target.value as "allowance" | "deduction" }))}>
                  <option value="deduction">Manual deduction</option>
                  <option value="allowance">Allowance</option>
                </select>
              </label>
              <label>
                <span className={labelClass}>Amount (PKR)</span>
                <input className={inputClass} type="number" min="0.01" step="0.01" value={adjustment.amount} onChange={(event) => setAdjustment((current) => ({ ...current, amount: event.target.value }))} required />
              </label>
              <label className="sm:col-span-2">
                <span className={labelClass}>Description</span>
                <input className={inputClass} value={adjustment.component_name} onChange={(event) => setAdjustment((current) => ({ ...current, component_name: event.target.value }))} required />
              </label>
              <label className="sm:col-span-2">
                <span className={labelClass}>Remarks (optional)</span>
                <input className={inputClass} value={adjustment.remarks} onChange={(event) => setAdjustment((current) => ({ ...current, remarks: event.target.value }))} />
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" disabled={saving} className="rounded-xl bg-[#FFA928] px-4 py-2.5 text-sm font-extrabold text-[#061D42] disabled:opacity-60">{adjustment.id ? "Save adjustment" : "Add adjustment"}</button>
                {adjustment.id && <button type="button" onClick={() => setAdjustment({ id: null, component_type: "deduction", component_name: "", amount: "", remarks: "" })} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold">Clear</button>}
              </div>
            </form>
          </div>
        </Modal>
      )}

      {paymentTarget && (
        <Modal title={`Record payment · ${paymentTarget.employee_name}`} onClose={() => setPaymentTarget(null)}>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            void runAction(async () => {
              await send(`/api/payroll/${paymentTarget.id}/payments`, "POST", payment);
              setPaymentTarget(null);
            }, "Salary payment recorded.");
          }}>
            <p className="rounded-xl bg-amber-50 p-3 text-sm">Remaining balance: <strong>{formatMoney(paymentTarget.remaining_amount)}</strong></p>
            <label className="block"><span className={labelClass}>Payment amount (PKR)</span><input className={inputClass} type="number" min="0.01" max={paymentTarget.remaining_amount} step="0.01" value={payment.amount} onChange={(event) => setPayment((current) => ({ ...current, amount: event.target.value }))} required /></label>
            <label className="block"><span className={labelClass}>Payment method</span><select className={inputClass} value={payment.payment_method} onChange={(event) => setPayment((current) => ({ ...current, payment_method: event.target.value }))}>{paymentMethods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="block"><span className={labelClass}>Payment date</span><input className={inputClass} type="date" value={payment.payment_date} onChange={(event) => setPayment((current) => ({ ...current, payment_date: event.target.value }))} required /></label>
            <label className="block"><span className={labelClass}>Transaction reference (optional)</span><input className={inputClass} value={payment.transaction_reference} onChange={(event) => setPayment((current) => ({ ...current, transaction_reference: event.target.value }))} /></label>
            <label className="block"><span className={labelClass}>Remarks (optional)</span><textarea className={inputClass} rows={2} value={payment.remarks} onChange={(event) => setPayment((current) => ({ ...current, remarks: event.target.value }))} /></label>
            <button type="submit" disabled={saving} className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{saving ? "Recording…" : "Record real payment"}</button>
          </form>
        </Modal>
      )}
    </>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="salary-screen fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="font-extrabold text-[#061D42]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-2 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function SalaryDetails({ row }: { row: SalaryRow }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <SalaryAvatar row={row} size={52} />
        <div>
          <h3 className="font-bold text-[#061D42]">{row.employee_name}</h3>
          <p className="text-sm text-slate-500">{row.employee_number} · {row.designation_name || "—"} · {formatMonth(row.salary_month)}</p>
          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${statusClass(row.payroll_status)}`}>{statusLabel(row.payroll_status)}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
        <p>Basic<strong className="mt-1 block">{formatMoney(row.basic_salary)}</strong></p>
        <p>Allowances<strong className="mt-1 block">{formatMoney(row.allowances)}</strong></p>
        <p>Deduction<strong className="mt-1 block">{formatMoney(row.deductions)}</strong></p>
        <p>Net<strong className="mt-1 block">{formatMoney(row.net_salary)}</strong></p>
        <p>Present<strong className="mt-1 block">{row.present_days}</strong></p>
        <p>Absent<strong className="mt-1 block">{row.absent_days}</strong></p>
        <p>Leave<strong className="mt-1 block">{row.leave_days}</strong></p>
        <p>Late<strong className="mt-1 block">{row.late_days}</strong></p>
        <p>Paid<strong className="mt-1 block">{formatMoney(row.paid_amount)}</strong></p>
        <p>Remaining<strong className="mt-1 block">{formatMoney(row.remaining_amount)}</strong></p>
      </div>
      <div>
        <h3 className="mb-2 font-bold text-[#061D42]">Salary breakdown</h3>
        {row.items.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {row.items.map((item) => <li key={item.id} className="flex justify-between gap-3 p-3 text-sm"><span>{item.component_name} · {item.component_type}</span><strong>{formatMoney(item.amount)}</strong></li>)}
          </ul>
        ) : <p className="text-sm text-slate-500">No allowance or deduction breakdown recorded.</p>}
      </div>
      <div>
        <h3 className="mb-2 font-bold text-[#061D42]">Payment history</h3>
        {row.payments.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {row.payments.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>{item.payment_number} · {formatDate(item.payment_date)} · {item.payment_method}</span><strong>{formatMoney(item.amount)}</strong></li>)}
          </ul>
        ) : <p className="text-sm text-slate-500">No payments recorded.</p>}
      </div>
    </div>
  );
}

function PrintHeader({ title, period }: { title: string; period: string }) {
  return (
    <header className="mb-4 flex items-center gap-3 border-b-2 border-[#061D42] pb-3">
      <Image src="/logo.png" alt="TCSS Logo" width={58} height={58} />
      <div>
        <h1 className="text-lg font-black text-[#061D42]">The Creative Schooling System™</h1>
        <p className="text-xs text-slate-600">A Project of RHB Group</p>
        <h2 className="mt-1 text-sm font-extrabold text-[#061D42]">{title} · {period}</h2>
      </div>
    </header>
  );
}

function SalarySlip({ row }: { row: SalaryRow }) {
  const lastPayment = row.payments[0];
  return (
    <article className="salary-slip mx-auto min-h-[260mm] max-w-[186mm] bg-white p-4 text-slate-900">
      <PrintHeader title="Official Salary Slip" period={formatMonth(row.salary_month)} />
      <div className="mb-5 flex items-center gap-4 rounded-lg border border-slate-200 p-4">
        <SalaryAvatar row={row} size={72} />
        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-xs">
          <p><strong>Staff member:</strong> {row.employee_name}</p>
          <p><strong>Employee #:</strong> {row.employee_number}</p>
          <p><strong>Designation:</strong> {row.designation_name || "—"}</p>
          <p><strong>Salary month:</strong> {formatMonth(row.salary_month)}</p>
          <p><strong>Slip #:</strong> {row.salary_slip_number || "—"}</p>
          <p><strong>Payment status:</strong> {statusLabel(row.payroll_status)}</p>
        </div>
      </div>
      <table className="w-full border-collapse text-sm">
        <thead><tr><th className="bg-slate-100 p-2 text-left">Salary details</th><th className="bg-slate-100 p-2 text-right">Amount (PKR)</th></tr></thead>
        <tbody>
          <tr><td className="p-2">Basic salary</td><td className="p-2 text-right">{formatMoney(row.basic_salary)}</td></tr>
          <tr><td className="p-2">Allowances</td><td className="p-2 text-right">{formatMoney(row.allowances)}</td></tr>
          <tr><td className="p-2">Manual deductions</td><td className="p-2 text-right">{formatMoney(row.deductions)}</td></tr>
          <tr className="border-t-2 border-[#061D42] font-black"><td className="p-2">Net salary</td><td className="p-2 text-right">{formatMoney(row.net_salary)}</td></tr>
          <tr><td className="p-2">Paid amount</td><td className="p-2 text-right">{formatMoney(row.paid_amount)}</td></tr>
          <tr className="font-bold"><td className="p-2">Remaining amount</td><td className="p-2 text-right">{formatMoney(row.remaining_amount)}</td></tr>
        </tbody>
      </table>
      <section className="mt-5 rounded-lg border border-slate-200 p-3">
        <h3 className="mb-2 font-bold text-[#061D42]">Attendance summary · informational only</h3>
        <div className="grid grid-cols-4 gap-2 text-center text-xs">
          <p>Present<strong className="block text-sm">{row.present_days}</strong></p>
          <p>Absent<strong className="block text-sm">{row.absent_days}</strong></p>
          <p>Leave<strong className="block text-sm">{row.leave_days}</strong></p>
          <p>Late<strong className="block text-sm">{row.late_days}</strong></p>
        </div>
      </section>
      <section className="mt-5">
        <h3 className="mb-2 font-bold text-[#061D42]">Payment history</h3>
        {row.payments.length ? (
          <table className="w-full border-collapse text-xs">
            <thead><tr><th className="p-2 text-left">Payment #</th><th className="p-2 text-left">Date</th><th className="p-2 text-left">Method</th><th className="p-2 text-right">Amount</th></tr></thead>
            <tbody>{row.payments.map((payment) => <tr key={payment.id}><td className="p-2">{payment.payment_number}</td><td className="p-2">{formatDate(payment.payment_date)}</td><td className="p-2">{payment.payment_method}</td><td className="p-2 text-right">{formatMoney(payment.amount)}</td></tr>)}</tbody>
          </table>
        ) : <p className="text-xs text-slate-500">No payments recorded.</p>}
      </section>
      {lastPayment && <p className="mt-3 text-xs text-slate-600">Last payment date: {formatDate(lastPayment.payment_date)}</p>}
      <div className="mt-24 grid grid-cols-2 gap-x-16 gap-y-10 text-center text-xs">
        <div className="border-t border-slate-700 pt-2">Teacher Signature</div>
        <div className="border-t border-slate-700 pt-2">Accountant</div>
        <div className="border-t border-slate-700 pt-2">Principal / School Director</div>
        <div className="border-t border-slate-700 pt-2">Authorized Signature</div>
      </div>
    </article>
  );
}
