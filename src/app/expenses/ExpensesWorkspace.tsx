"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  BarChart3,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Eye,
  FileText,
  LoaderCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Tags,
  X,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CHEQUE" | "ONLINE_PAYMENT";
type ExpenseCategory = {
  id: string;
  category_name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};
type Expense = {
  id: string;
  expense_number: string;
  expense_date: string;
  category_id: string;
  expense_title: string;
  description: string | null;
  amount: number;
  paid_to: string | null;
  payment_method: PaymentMethod;
  reference_number: string | null;
  remarks: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  category?: { category_name: string } | { category_name: string }[] | null;
};
type Dashboard = {
  statistics: {
    total_expenses: number;
    total_amount: number;
    today_count: number;
    today_amount: number;
    month_count: number;
    month_amount: number;
    year_count: number;
    year_amount: number;
  };
  recent_expenses: Expense[];
  category_summary: { category_name: string; amount: number; count: number }[];
};
type ExpenseForm = {
  expense_date: string;
  category_id: string;
  expense_title: string;
  description: string;
  amount: string;
  paid_to: string;
  payment_method: PaymentMethod;
  reference_number: string;
  remarks: string;
};
type CategoryForm = { category_name: string; description: string };
type Section = "overview" | "register" | "categories" | "reports";
type ReportMode = "daily" | "monthly" | "yearly" | "date-range" | "category" | "payment";
type ExpenseFilters = {
  dateFrom: string;
  dateTo: string;
  categoryFilter: string;
  methodFilter: string;
  search: string;
};

const paymentOptions: { value: PaymentMethod; label: string }[] = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "ONLINE_PAYMENT", label: "Online Payment" },
];
const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20 disabled:bg-slate-100";

function todayString() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function categoryName(expense: Expense) {
  const category = Array.isArray(expense.category) ? expense.category[0] : expense.category;
  return category?.category_name || "Unavailable category";
}

function blankExpense(): ExpenseForm {
  return {
    expense_date: todayString(),
    category_id: "",
    expense_title: "",
    description: "",
    amount: "",
    paid_to: "",
    payment_method: "CASH",
    reference_number: "",
    remarks: "",
  };
}

function expenseToForm(expense: Expense): ExpenseForm {
  return {
    expense_date: expense.expense_date.slice(0, 10),
    category_id: expense.category_id,
    expense_title: expense.expense_title,
    description: expense.description || "",
    amount: String(expense.amount),
    paid_to: expense.paid_to || "",
    payment_method: expense.payment_method,
    reference_number: expense.reference_number || "",
    remarks: expense.remarks || "",
  };
}

async function responseJson<T>(response: Response): Promise<T> {
  let payload: T & { error?: string };
  try {
    payload = (await response.json()) as T & { error?: string };
  } catch {
    throw new Error("The Expense Management service returned an unreadable response.");
  }
  if (!response.ok) {
    throw new Error(
      payload.error ||
        (response.status === 401
          ? "Your session has expired. Please sign in again."
          : response.status === 403
            ? "You do not have permission to access Expense Management."
            : "The request could not be completed.")
    );
  }
  return payload;
}

function PrintVoucher({ expense }: { expense: Expense }) {
  return (
    <article className="expense-print-voucher">
      <header className="expense-voucher-header">
        <Image src="/logo.png" alt="TCSS school logo" width={76} height={76} loading="eager" unoptimized />
        <div>
          <h1>The Creative Schooling System™</h1>
          <p>A Project of RHB Group</p>
        </div>
        <strong>EXPENSE VOUCHER</strong>
      </header>
      <div className="expense-voucher-rule" />
      <div className="expense-voucher-number">
        <span>Expense Number</span>
        <strong>{expense.expense_number}</strong>
      </div>
      <dl className="expense-voucher-details">
        <div><dt>Expense Date</dt><dd>{formatDate(expense.expense_date)}</dd></div>
        <div><dt>Category</dt><dd>{categoryName(expense)}</dd></div>
        <div><dt>Paid To</dt><dd>{expense.paid_to || "—"}</dd></div>
        <div><dt>Payment Method</dt><dd>{paymentOptions.find((item) => item.value === expense.payment_method)?.label}</dd></div>
        <div><dt>Reference Number</dt><dd>{expense.reference_number || "—"}</dd></div>
      </dl>
      <section className="expense-voucher-description">
        <h2>{expense.expense_title}</h2>
        <p>{expense.description || "No description provided."}</p>
      </section>
      <div className="expense-voucher-amount">
        <span>Amount (PKR)</span><strong>{formatCurrency(expense.amount)}</strong>
      </div>
      <section className="expense-voucher-remarks">
        <h3>Remarks</h3><p>{expense.remarks || "—"}</p>
      </section>
      <footer className="expense-voucher-signature">
        <span>Authorized Signature</span>
      </footer>
    </article>
  );
}

function PrintReport({
  expenses,
  total,
  title,
  groups,
}: {
  expenses: Expense[];
  total: number;
  title: string;
  groups: { label: string; count: number; amount: number }[];
}) {
  return (
    <article className="expense-print-report">
      <header className="expense-report-header">
        <Image src="/logo.png" alt="TCSS school logo" width={64} height={64} loading="eager" unoptimized />
        <div><h1>The Creative Schooling System™</h1><p>A Project of RHB Group</p></div>
      </header>
      <h2>{title}</h2>
      <p className="expense-report-generated">Generated {formatDate(todayString())}</p>
      <div className="expense-report-total"><span>Total Expenses</span><strong>{formatCurrency(total)}</strong><span>{expenses.length} records</span></div>
      {groups.length > 0 && <table className="expense-report-groups"><thead><tr><th>Group</th><th>Records</th><th>Total (PKR)</th></tr></thead><tbody>{groups.map((group) => <tr key={group.label}><td>{group.label}</td><td>{group.count}</td><td>{formatCurrency(group.amount)}</td></tr>)}</tbody></table>}
      <table>
        <thead><tr><th>Expense #</th><th>Date</th><th>Category / Title</th><th>Paid To</th><th>Method</th><th>Amount (PKR)</th></tr></thead>
        <tbody>{expenses.map((item) => <tr key={item.id}><td>{item.expense_number}</td><td>{formatDate(item.expense_date)}</td><td>{categoryName(item)}<br />{item.expense_title}</td><td>{item.paid_to || "—"}</td><td>{paymentOptions.find((method) => method.value === item.payment_method)?.label}</td><td className="expense-report-amount">{formatCurrency(item.amount)}</td></tr>)}</tbody>
      </table>
      <footer>The Creative Schooling System™ · A Project of RHB Group</footer>
    </article>
  );
}

export default function ExpensesWorkspace() {
  const [section, setSection] = useState<Section>("overview");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expenseModal, setExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [viewExpense, setViewExpense] = useState<Expense | null>(null);
  const [voucherExpense, setVoucherExpense] = useState<Expense | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseForm>(blankExpense());
  const [categoryModal, setCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm>({ category_name: "", description: "" });
  const [categorySearch, setCategorySearch] = useState("");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [reportMode, setReportMode] = useState<ReportMode>("monthly");
  const [reportDate, setReportDate] = useState(todayString());
  const [reportMonth, setReportMonth] = useState(monthString());
  const [reportYear, setReportYear] = useState(String(new Date().getFullYear()));
  const [reportCategory, setReportCategory] = useState("");
  const [reportMethod, setReportMethod] = useState("");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [reportExpenses, setReportExpenses] = useState<Expense[] | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const printRootRef = useRef<HTMLDivElement>(null);
  const initialLoadRef = useRef(false);
  const expenseRequestRef = useRef(0);
  const reportRequestRef = useRef(0);
  const expenseFiltersRef = useRef<ExpenseFilters>({
    dateFrom,
    dateTo,
    categoryFilter,
    methodFilter,
    search: appliedSearch,
  });

  useEffect(() => {
    expenseFiltersRef.current = { dateFrom, dateTo, categoryFilter, methodFilter, search: appliedSearch };
  }, [categoryFilter, dateFrom, dateTo, methodFilter, appliedSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadCategories = useCallback(async () => {
    const payload = await responseJson<{ categories: ExpenseCategory[] }>(
      await fetch("/api/expenses/categories", { cache: "no-store", credentials: "same-origin" })
    );
    setCategories(payload.categories);
  }, []);

  const loadDashboard = useCallback(async () => {
    const payload = await responseJson<Dashboard>(
      await fetch(`/api/expenses?dashboard=1&as_of=${todayString()}`, { cache: "no-store", credentials: "same-origin" })
    );
    setDashboard(payload);
  }, []);

  const loadExpenses = useCallback(async (nextPage = 1) => {
    const requestId = ++expenseRequestRef.current;
    setLoading(true);
    const filters = expenseFiltersRef.current;
    const query = new URLSearchParams({ page: String(nextPage), page_size: String(pageSize) });
    if (filters.dateFrom) query.set("from", filters.dateFrom);
    if (filters.dateTo) query.set("to", filters.dateTo);
    if (filters.categoryFilter) query.set("category_id", filters.categoryFilter);
    if (filters.methodFilter) query.set("payment_method", filters.methodFilter);
    if (filters.search.trim()) query.set("search", filters.search.trim());
    try {
      const payload = await responseJson<{ expenses: Expense[]; total: number }>(
        await fetch(`/api/expenses?${query}`, { cache: "no-store", credentials: "same-origin" })
      );
      if (requestId !== expenseRequestRef.current) return;
      setExpenses(payload.expenses);
      setTotal(payload.total);
      setPage(nextPage);
    } finally {
      if (requestId === expenseRequestRef.current) setLoading(false);
    }
  }, [pageSize]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadDashboard(), loadCategories(), loadExpenses(1)]);
    } catch (loadError) {
      console.error("Expense Management load error:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Unable to load expenses.");
    } finally {
      setLoading(false);
    }
  }, [loadCategories, loadDashboard, loadExpenses]);

  useEffect(() => {
    if (!initialLoadRef.current) {
      initialLoadRef.current = true;
      void Promise.resolve().then(refresh);
      return;
    }
    void Promise.resolve().then(() => loadExpenses(1)).catch((loadError: unknown) => {
      console.error("Expense register filter error:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Unable to apply register filters.");
    });
  }, [categoryFilter, dateFrom, dateTo, loadExpenses, methodFilter, refresh, appliedSearch]);

  useEffect(() => {
    if (!voucherExpense) return;
    let active = true;
    const afterPrint = () => {
      if (!active) return;
      setVoucherExpense(null);
    };
    window.addEventListener("afterprint", afterPrint, { once: true });
    async function print() {
      try {
        const root = printRootRef.current;
        if (!root) throw new Error("The expense voucher could not be prepared.");
        await Promise.all(Array.from(root.querySelectorAll("img")).map(async (image) => {
          await image.decode();
          if (!image.naturalWidth) throw new Error("The school logo could not be loaded.");
        }));
        await document.fonts.ready;
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
        });
        if (active) window.print();
      } catch (printError) {
        if (!active) return;
        console.error("Expense voucher print error:", printError);
        setError(printError instanceof Error ? printError.message : "Unable to print the voucher.");
        setVoucherExpense(null);
      }
    }
    void print();
    return () => {
      active = false;
      window.removeEventListener("afterprint", afterPrint);
    };
  }, [voucherExpense]);

  const filteredCategories = useMemo(() => {
    const term = categorySearch.trim().toLocaleLowerCase();
    return categories.filter((category) =>
      !term || `${category.category_name} ${category.description || ""}`.toLocaleLowerCase().includes(term)
    );
  }, [categories, categorySearch]);

  async function saveExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        editingExpense ? `/api/expenses/${encodeURIComponent(editingExpense.id)}` : "/api/expenses",
        {
          method: editingExpense ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ ...expenseForm, amount: Number(expenseForm.amount) }),
        }
      );
      const payload = await responseJson<{ expense: Expense }>(response);
      setExpenseModal(false);
      setEditingExpense(null);
      setNotice(`Expense ${payload.expense.expense_number} ${editingExpense ? "updated" : "created"} successfully.`);
      await Promise.all([loadDashboard(), loadExpenses(page)]);
    } catch (saveError) {
      console.error("Expense save error:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Unable to save expense.");
    } finally {
      setSaving(false);
    }
  }

  function startCreate() {
    setEditingExpense(null);
    setExpenseForm(blankExpense());
    setExpenseModal(true);
  }

  function startEdit(expense: Expense) {
    setEditingExpense(expense);
    setExpenseForm(expenseToForm(expense));
    setExpenseModal(true);
  }

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
        editingCategory ? `/api/expenses/categories/${encodeURIComponent(editingCategory.id)}` : "/api/expenses/categories",
        {
          method: editingCategory ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            category_name: categoryForm.category_name,
            description: categoryForm.description,
            ...(editingCategory ? { is_active: editingCategory.is_active } : {}),
          }),
        }
      );
      await responseJson<{ category: ExpenseCategory }>(response);
      setCategoryModal(false);
      setNotice(`Category ${editingCategory ? "updated" : "created"} successfully.`);
      await Promise.all([loadCategories(), loadDashboard()]);
    } catch (saveError) {
      console.error("Expense category save error:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Unable to save category.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleCategory(category: ExpenseCategory) {
    const nextActive = !category.is_active;
    if (!window.confirm(`${nextActive ? "Activate" : "Deactivate"} ${category.category_name}?`)) return;
    setError("");
    try {
      await responseJson(
        await fetch(`/api/expenses/categories/${encodeURIComponent(category.id)}`, {
          method: "PATCH",
          credentials: "same-origin",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            category_name: category.category_name,
            description: category.description,
            is_active: nextActive,
          }),
        })
      );
      setNotice(`${category.category_name} ${nextActive ? "activated" : "deactivated"}.`);
      await loadCategories();
    } catch (toggleError) {
      console.error("Expense category activation error:", toggleError);
      setError(toggleError instanceof Error ? toggleError.message : "Unable to update category.");
    }
  }

  function reportRange() {
    if (reportMode === "daily") return { from: reportDate, to: reportDate };
    if (reportMode === "monthly") {
      const [year, month] = reportMonth.split("-").map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      return { from: `${reportMonth}-01`, to: `${reportMonth}-${String(lastDay).padStart(2, "0")}` };
    }
    if (reportMode === "yearly") return { from: `${reportYear}-01-01`, to: `${reportYear}-12-31` };
    if (reportMode === "date-range") return { from: reportFrom, to: reportTo };
    return { from: "", to: "" };
  }

  function invalidateReport() {
    reportRequestRef.current += 1;
    setReportExpenses(null);
    setReportLoading(false);
  }

  async function runReport() {
    const requestId = ++reportRequestRef.current;
    setReportLoading(true);
    setReportExpenses(null);
    setError("");
    const range = reportRange();
    if (range.from && range.to && range.from > range.to) {
      setError("Report start date must not be later than end date.");
      if (requestId === reportRequestRef.current) setReportLoading(false);
      return;
    }
    try {
      const query = new URLSearchParams({ report: "1", page_size: "100" });
      if (range.from) query.set("from", range.from);
      if (range.to) query.set("to", range.to);
      if (reportMode === "category" && reportCategory) query.set("category_id", reportCategory);
      if (reportMode === "payment" && reportMethod) query.set("payment_method", reportMethod);
      const payload = await responseJson<{ expenses: Expense[] }>(
        await fetch(`/api/expenses?${query}`, { cache: "no-store", credentials: "same-origin" })
      );
      if (requestId === reportRequestRef.current) setReportExpenses(payload.expenses);
    } catch (reportError) {
      if (requestId !== reportRequestRef.current) return;
      console.error("Expense report error:", reportError);
      setError(reportError instanceof Error ? reportError.message : "Unable to load report.");
    } finally {
      if (requestId === reportRequestRef.current) setReportLoading(false);
    }
  }

  function exportReport() {
    if (!reportExpenses?.length) return;
    const headers = ["Expense Number", "Date", "Category", "Title", "Description", "Paid To", "Payment Method", "Amount PKR", "Reference Number", "Remarks"];
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = [
      headers.map(escape).join(","),
      ...reportExpenses.map((row) => [
        row.expense_number, row.expense_date, categoryName(row), row.expense_title,
        row.description || "", row.paid_to || "", row.payment_method,
        Number(row.amount).toFixed(2), row.reference_number || "", row.remarks || "",
      ].map(escape).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `tcss-expense-report-${todayString()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const reportTotal = (reportExpenses || []).reduce((sum, item) => sum + Number(item.amount), 0);
  const reportGroups = useMemo(() => {
    if (!reportExpenses || (reportMode !== "category" && reportMode !== "payment")) return [];
    const groups = new Map<string, { label: string; count: number; amount: number }>();
    for (const expense of reportExpenses) {
      const label = reportMode === "payment"
        ? paymentOptions.find((item) => item.value === expense.payment_method)?.label || expense.payment_method
        : categoryName(expense);
      const group = groups.get(label) || { label, count: 0, amount: 0 };
      group.count += 1;
      group.amount += Number(expense.amount);
      groups.set(label, group);
    }
    return Array.from(groups.values()).sort((left, right) => right.amount - left.amount);
  }, [reportExpenses, reportMode]);
  const reportTitle = reportMode === "daily" ? `Daily Expenses — ${formatDate(reportDate)}`
    : reportMode === "monthly" ? `Monthly Expenses — ${reportMonth}`
      : reportMode === "yearly" ? `Yearly Expenses — ${reportYear}`
        : reportMode === "date-range" ? `Date-wise Expenses — ${reportFrom || "Start"} to ${reportTo || "End"}`
          : reportMode === "category"
            ? `Category-wise Expenses — ${categories.find((category) => category.id === reportCategory)?.category_name || "All Categories"}`
            : `Payment Method-wise Expenses — ${paymentOptions.find((method) => method.value === reportMethod)?.label || "All Payment Methods"}`;
  const statCards = dashboard
    ? [
        { label: "Total expenses", count: dashboard.statistics.total_expenses, amount: dashboard.statistics.total_amount, icon: ClipboardList, color: "bg-blue-50 text-[#061D42]" },
        { label: "Today's expenses", count: dashboard.statistics.today_count, amount: dashboard.statistics.today_amount, icon: CalendarDays, color: "bg-amber-50 text-amber-700" },
        { label: "This month", count: dashboard.statistics.month_count, amount: dashboard.statistics.month_amount, icon: CircleDollarSign, color: "bg-emerald-50 text-emerald-700" },
        { label: "This year", count: dashboard.statistics.year_count, amount: dashboard.statistics.year_amount, icon: BarChart3, color: "bg-violet-50 text-violet-700" },
      ]
    : [];

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-10">
      <style>{`
        .expense-print-root { display: none; }
        .expense-report-print-root { display: none; }
        @page { size: A4 portrait; margin: 14mm; }
        @media print {
          html, body { width: auto !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          main:has(.expense-print-root) { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          main:has(.expense-print-root) > :not(style):not(.expense-print-root), body:has(.expense-print-root) > nextjs-portal { display: none !important; }
          .expense-print-root { display: block !important; position: static !important; width: auto !important; margin: 0 !important; padding: 0 !important; color: #17233b !important; }
          .expense-print-voucher { width: 100% !important; min-height: 267mm !important; padding: 0 !important; overflow: visible !important; background: #fff !important; font-family: Arial, Helvetica, sans-serif !important; }
          .expense-voucher-header { display: flex !important; align-items: center !important; gap: 14px !important; }
          .expense-voucher-header img { display: block !important; width: 64px !important; height: 64px !important; object-fit: contain !important; }
          .expense-voucher-header h1 { margin: 0 !important; color: #061d42 !important; font-size: 18pt !important; font-weight: 800 !important; }
          .expense-voucher-header p { margin: 4px 0 0 !important; color: #64748b !important; font-size: 10pt !important; }
          .expense-voucher-header strong { margin-left: auto !important; color: #061d42 !important; font-size: 12pt !important; }
          .expense-voucher-rule { height: 3px !important; margin: 14px 0 24px !important; background: #ffa928 !important; }
          .expense-voucher-number { display: flex !important; justify-content: space-between !important; padding: 12px 14px !important; border: 1px solid #dbe2ec !important; border-radius: 8px !important; }
          .expense-voucher-number span, .expense-voucher-details dt { color: #64748b !important; font-size: 9pt !important; font-weight: 700 !important; text-transform: uppercase !important; }
          .expense-voucher-number strong, .expense-voucher-details dd { color: #061d42 !important; font-size: 10pt !important; font-weight: 700 !important; }
          .expense-voucher-details { display: grid !important; grid-template-columns: repeat(2, 1fr) !important; gap: 18px !important; margin: 26px 0 !important; }
          .expense-voucher-details dd { margin: 5px 0 0 !important; }
          .expense-voucher-description { padding: 18px 0 !important; border-top: 1px solid #dbe2ec !important; border-bottom: 1px solid #dbe2ec !important; }
          .expense-voucher-description h2 { margin: 0 0 10px !important; color: #061d42 !important; font-size: 15pt !important; }
          .expense-voucher-description p, .expense-voucher-remarks p { margin: 0 !important; color: #17233b !important; font-size: 11pt !important; line-height: 1.65 !important; white-space: pre-wrap !important; overflow-wrap: anywhere !important; }
          .expense-voucher-amount { display: flex !important; justify-content: space-between !important; margin-top: 20px !important; padding: 15px !important; background: #f4f6fa !important; }
          .expense-voucher-amount span { color: #061d42 !important; font-weight: 700 !important; }
          .expense-voucher-amount strong { color: #061d42 !important; font-size: 18pt !important; }
          .expense-voucher-remarks { margin-top: 26px !important; }
          .expense-voucher-remarks h3 { margin: 0 0 8px !important; color: #061d42 !important; font-size: 10pt !important; }
          .expense-voucher-signature { display: flex !important; justify-content: flex-end !important; margin-top: 50mm !important; }
          .expense-voucher-signature span { min-width: 62mm !important; padding-top: 8px !important; border-top: 1px solid #64748b !important; color: #475569 !important; text-align: center !important; font-size: 9pt !important; }
          main:has(.expense-report-print-root) > :not(style):not(.expense-report-print-root), body:has(.expense-report-print-root) > nextjs-portal { display: none !important; }
          .expense-report-print-root { display: block !important; position: static !important; width: auto !important; margin: 0 !important; padding: 0 !important; color: #17233b !important; }
          .expense-print-report { width: 100% !important; font-family: Arial, Helvetica, sans-serif !important; }
          .expense-report-header { display: flex !important; align-items: center !important; gap: 12px !important; }
          .expense-report-header img { display: block !important; width: 56px !important; height: 56px !important; object-fit: contain !important; }
          .expense-report-header h1 { margin: 0 !important; color: #061d42 !important; font-size: 16pt !important; }
          .expense-report-header p { margin: 3px 0 0 !important; color: #64748b !important; font-size: 9pt !important; }
          .expense-print-report > h2 { margin: 22px 0 4px !important; color: #061d42 !important; font-size: 17pt !important; }
          .expense-report-generated { margin: 0 0 14px !important; color: #64748b !important; font-size: 8pt !important; }
          .expense-report-total { display: flex !important; justify-content: space-between !important; margin-bottom: 16px !important; padding: 10px 12px !important; background: #f4f6fa !important; color: #061d42 !important; font-size: 10pt !important; }
          .expense-report-total strong { font-size: 12pt !important; }
          .expense-print-report table { width: 100% !important; border-collapse: collapse !important; font-size: 8pt !important; }
          .expense-print-report thead { display: table-header-group !important; }
          .expense-print-report tr { break-inside: avoid !important; page-break-inside: avoid !important; }
          .expense-print-report th, .expense-print-report td { padding: 6px 5px !important; border: 1px solid #dbe2ec !important; text-align: left !important; vertical-align: top !important; overflow-wrap: anywhere !important; }
          .expense-print-report th { background: #f1f5f9 !important; color: #061d42 !important; font-size: 7pt !important; text-transform: uppercase !important; }
          .expense-print-report .expense-report-amount { white-space: nowrap !important; text-align: right !important; }
          .expense-print-report footer { margin-top: 16px !important; color: #64748b !important; text-align: center !important; font-size: 8pt !important; }
        }
      `}</style>
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#B7791F]">Finance &amp; Operations</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#061D42] sm:text-3xl">Expense Management</h1>
            <p className="mt-1 text-sm text-slate-500">Record, review and report on standalone school expenses.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold text-[#061D42] shadow-sm disabled:opacity-60">
              {loading ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />} Refresh
            </button>
            <button type="button" onClick={startCreate} className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-900">
              <Plus size={17} /> Add Expense
            </button>
          </div>
        </header>

        {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><AlertCircle size={18} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" className="ml-auto" onClick={() => setError("")} aria-label="Dismiss error"><X size={16} /></button></div>}
        {notice && <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"><Check size={17} />{notice}<button type="button" className="ml-auto" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={16} /></button></div>}

        <nav className="mb-5 flex flex-wrap gap-2" aria-label="Expense Management sections">
          {([
            ["overview", "Overview", BarChart3],
            ["register", "Expense Register", ClipboardList],
            ["categories", "Categories", Tags],
            ["reports", "Reports", FileText],
          ] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" onClick={() => setSection(key)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${section === key ? "bg-[#061D42] text-white shadow-sm" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <Icon size={16} />{label}
            </button>
          ))}
        </nav>

        {section === "overview" && (
          <>
            <section aria-label="Expense summary" className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {loading && !dashboard ? Array.from({ length: 4 }, (_, index) => <div key={index} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />) :
                statCards.map(({ label, count, amount, icon: Icon, color }) => (
                  <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex justify-between gap-3"><div><p className="text-sm font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-extrabold text-[#061D42]">{formatCurrency(amount)}</p><p className="mt-1 text-xs text-slate-500">{count} {count === 1 ? "record" : "records"}</p></div><span className={`rounded-xl p-3 ${color}`}><Icon size={21} /></span></div>
                  </article>
                ))}
            </section>
            <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-extrabold text-[#061D42]">Recent Expenses</h2><p className="mt-1 text-xs text-slate-500">Latest saved expense records</p></div>
                {!dashboard?.recent_expenses.length ? <EmptyState title="No expenses recorded" text="Add an expense to start your register." /> :
                  <div className="divide-y divide-slate-100">{dashboard.recent_expenses.map((expense) => <ExpenseListRow key={expense.id} expense={expense} onView={setViewExpense} onEdit={startEdit} onPrint={setVoucherExpense} />)}</div>}
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4"><h2 className="font-extrabold text-[#061D42]">Category Summary</h2><p className="mt-1 text-xs text-slate-500">All recorded expenses grouped by category</p></div>
                {!dashboard?.category_summary.length ? <p className="py-8 text-center text-sm text-slate-500">No category activity yet.</p> :
                  <div className="space-y-4">{dashboard.category_summary.map((item) => {
                    const max = dashboard.category_summary[0]?.amount || 1;
                    return <div key={item.category_name}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="font-semibold text-slate-700">{item.category_name} <span className="text-xs font-normal text-slate-400">({item.count})</span></span><span className="font-bold text-[#061D42]">{formatCurrency(item.amount)}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#FFA928]" style={{ width: `${Math.max(3, (item.amount / max) * 100)}%` }} /></div></div>;
                  })}</div>}
              </section>
            </div>
          </>
        )}

        {section === "register" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5"><div><h2 className="font-extrabold text-[#061D42]">Expense Register</h2><p className="mt-1 text-xs text-slate-500">{total.toLocaleString()} matching records · newest first</p></div></div>
            <div className="grid gap-3 border-b border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-xs font-bold text-slate-600">From<input type="date" className={inputClass} value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} /></label>
              <label className="text-xs font-bold text-slate-600">To<input type="date" className={inputClass} value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} /></label>
              <label className="text-xs font-bold text-slate-600">Category<select className={inputClass} value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }}><option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.category_name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-600">Payment method<select className={inputClass} value={methodFilter} onChange={(event) => { setMethodFilter(event.target.value); setPage(1); }}><option value="">All methods</option>{paymentOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-600">Search<span className="relative mt-1.5 block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm font-normal outline-none focus:border-[#FFA928]" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Number, title, payee" /></span></label>
            </div>
            <ExpenseTable expenses={expenses} loading={loading} onView={setViewExpense} onEdit={startEdit} onPrint={setVoucherExpense} />
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
              <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span>
              <div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => void loadExpenses(page - 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={17} /></button><button type="button" disabled={page * pageSize >= total || loading} onClick={() => void loadExpenses(page + 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40" aria-label="Next page"><ChevronRight size={17} /></button></div>
            </div>
          </section>
        )}

        {section === "categories" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div><h2 className="font-extrabold text-[#061D42]">Expense Categories</h2><p className="mt-1 text-xs text-slate-500">Categories are deactivated, never deleted, so historical expense records remain intact.</p></div><button type="button" onClick={() => { setEditingCategory(null); setCategoryForm({ category_name: "", description: "" }); setCategoryModal(true); }} className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-3.5 py-2.5 text-sm font-bold text-white"><Plus size={16} />Add Category</button></div>
            <div className="border-b border-slate-100 bg-slate-50/60 p-4"><label className="relative block max-w-md"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input aria-label="Search categories" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#FFA928]" placeholder="Search category" value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} /></label></div>
            {loading ? <div className="space-y-3 p-5"><div className="h-12 animate-pulse rounded-xl bg-slate-100" /><div className="h-12 animate-pulse rounded-xl bg-slate-100" /></div> : !filteredCategories.length ? <EmptyState title="No categories found" text="Create a category for organizing standalone expense records." /> :
              <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead className="bg-white text-[10px] font-bold uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Category</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredCategories.map((item) => <tr key={item.id}><td className="px-5 py-4 text-sm font-bold text-[#061D42]">{item.category_name}</td><td className="px-4 py-4 text-sm text-slate-600">{item.description || "—"}</td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${item.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{item.is_active ? "Active" : "Inactive"}</span></td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => { setEditingCategory(item); setCategoryForm({ category_name: item.category_name, description: item.description || "" }); setCategoryModal(true); }} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" aria-label={`Edit ${item.category_name}`}><Pencil size={15} /></button><button type="button" onClick={() => void toggleCategory(item)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">{item.is_active ? "Deactivate" : "Activate"}</button></div></td></tr>)}</tbody></table></div>}
          </section>
        )}

        {section === "reports" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5"><h2 className="font-extrabold text-[#061D42]">Expense Reports</h2><p className="mt-1 text-xs text-slate-500">Run database-backed date, category and payment-method reports.</p></div>
            <div className="grid gap-4 bg-slate-50/60 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-bold text-slate-600">Report type<select className={inputClass} value={reportMode} onChange={(event) => { invalidateReport(); setReportMode(event.target.value as ReportMode); }}><option value="daily">Daily Expenses</option><option value="monthly">Monthly Expenses</option><option value="yearly">Yearly Expenses</option><option value="date-range">Date-wise Report</option><option value="category">Category-wise Report</option><option value="payment">Payment Method-wise Report</option></select></label>
              {reportMode === "daily" && <label className="text-xs font-bold text-slate-600">Date<input type="date" className={inputClass} value={reportDate} onChange={(event) => { invalidateReport(); setReportDate(event.target.value); }} /></label>}
              {reportMode === "monthly" && <label className="text-xs font-bold text-slate-600">Month<input type="month" className={inputClass} value={reportMonth} onChange={(event) => { invalidateReport(); setReportMonth(event.target.value); }} /></label>}
              {reportMode === "yearly" && <label className="text-xs font-bold text-slate-600">Year<input type="number" min="2000" max="2200" className={inputClass} value={reportYear} onChange={(event) => { invalidateReport(); setReportYear(event.target.value); }} /></label>}
              {reportMode === "date-range" && <><label className="text-xs font-bold text-slate-600">From<input type="date" className={inputClass} value={reportFrom} onChange={(event) => { invalidateReport(); setReportFrom(event.target.value); }} /></label><label className="text-xs font-bold text-slate-600">To<input type="date" className={inputClass} value={reportTo} onChange={(event) => { invalidateReport(); setReportTo(event.target.value); }} /></label></>}
              {reportMode === "category" && <label className="text-xs font-bold text-slate-600">Category<select className={inputClass} value={reportCategory} onChange={(event) => { invalidateReport(); setReportCategory(event.target.value); }}><option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.category_name}</option>)}</select></label>}
              {reportMode === "payment" && <label className="text-xs font-bold text-slate-600">Payment method<select className={inputClass} value={reportMethod} onChange={(event) => { invalidateReport(); setReportMethod(event.target.value); }}><option value="">All methods</option>{paymentOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
              <div className="flex items-end gap-2"><button type="button" disabled={reportLoading} onClick={() => void runReport()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{reportLoading ? <LoaderCircle size={16} className="animate-spin" /> : <BarChart3 size={16} />}Generate report</button></div>
            </div>
            {reportExpenses && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Report total</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#061D42]">{formatCurrency(reportTotal)}</p>
                    <p className="text-xs text-slate-500">{reportExpenses.length} records</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={exportReport} disabled={!reportExpenses.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] disabled:opacity-50"><ArrowDownToLine size={15} />CSV</button>
                    <button type="button" onClick={() => window.print()} disabled={reportLoading || !reportExpenses.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] disabled:opacity-50"><Printer size={15} />Print Report</button>
                  </div>
                </div>
                {reportGroups.length > 0 && (
                  <div className="border-b border-slate-100 p-5">
                    <h3 className="mb-3 text-sm font-extrabold text-[#061D42]">Totals by {reportMode === "category" ? "category" : "payment method"}</h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {reportGroups.map((group) => (
                        <article key={group.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="text-xs font-semibold text-slate-500">{group.label}</p>
                          <p className="mt-1 text-lg font-extrabold text-[#061D42]">{formatCurrency(group.amount)}</p>
                          <p className="text-xs text-slate-500">{group.count} records</p>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
                <ExpenseTable expenses={reportExpenses} loading={reportLoading} onView={setViewExpense} onEdit={startEdit} onPrint={setVoucherExpense} />
              </>
            )}
            {!reportExpenses && <EmptyState title="Select report criteria" text="Choose a report type and generate it to view matching records." />}
          </section>
        )}
        <p className="mt-5 text-center text-[11px] text-slate-400">The Creative Schooling System™ · A Project of RHB Group</p>
      </div>

      {expenseModal && <Modal title={editingExpense ? "Edit Expense" : "Register Expense"} onClose={() => !saving && setExpenseModal(false)}>
        <form onSubmit={saveExpense} className="space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3"><p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Expense Number</p><p className="mt-1 text-sm font-extrabold text-[#061D42]">{editingExpense?.expense_number || "Generated automatically when saved"}</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-600">Expense Date<input type="date" required className={inputClass} value={expenseForm.expense_date} onChange={(event) => setExpenseForm({ ...expenseForm, expense_date: event.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600">Expense Category<select required className={inputClass} value={expenseForm.category_id} onChange={(event) => setExpenseForm({ ...expenseForm, category_id: event.target.value })}><option value="">Select category</option>{categories.filter((item) => item.is_active || item.id === expenseForm.category_id).map((item) => <option key={item.id} value={item.id}>{item.category_name}{item.is_active ? "" : " (Inactive)"}</option>)}</select></label>
            <label className="text-xs font-bold text-slate-600 sm:col-span-2">Expense Title<input required minLength={2} maxLength={200} className={inputClass} value={expenseForm.expense_title} onChange={(event) => setExpenseForm({ ...expenseForm, expense_title: event.target.value })} placeholder="e.g. Classroom supplies" /></label>
            <label className="text-xs font-bold text-slate-600 sm:col-span-2">Description<textarea rows={3} className={inputClass} value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600">Amount (PKR)<input type="number" min="0.01" step="0.01" required className={inputClass} value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600">Payment Method<select required className={inputClass} value={expenseForm.payment_method} onChange={(event) => setExpenseForm({ ...expenseForm, payment_method: event.target.value as PaymentMethod })}>{paymentOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label className="text-xs font-bold text-slate-600">Paid To / Vendor<input className={inputClass} value={expenseForm.paid_to} onChange={(event) => setExpenseForm({ ...expenseForm, paid_to: event.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600">Reference Number (optional)<input className={inputClass} value={expenseForm.reference_number} onChange={(event) => setExpenseForm({ ...expenseForm, reference_number: event.target.value })} /></label>
            <label className="text-xs font-bold text-slate-600 sm:col-span-2">Remarks<textarea rows={2} className={inputClass} value={expenseForm.remarks} onChange={(event) => setExpenseForm({ ...expenseForm, remarks: event.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" disabled={saving} onClick={() => setExpenseModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving && <LoaderCircle size={15} className="animate-spin" />}{editingExpense ? "Save Changes" : "Save Expense"}</button></div>
        </form>
      </Modal>}

      {categoryModal && <Modal title={editingCategory ? "Edit Category" : "Add Category"} onClose={() => !saving && setCategoryModal(false)}>
        <form onSubmit={saveCategory} className="space-y-4"><label className="block text-xs font-bold text-slate-600">Category Name<input required minLength={2} maxLength={100} className={inputClass} value={categoryForm.category_name} onChange={(event) => setCategoryForm({ ...categoryForm, category_name: event.target.value })} /></label><label className="block text-xs font-bold text-slate-600">Description<textarea rows={3} className={inputClass} value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} /></label><div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setCategoryModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600">Cancel</button><button type="submit" disabled={saving} className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{editingCategory ? "Save Changes" : "Create Category"}</button></div></form>
      </Modal>}

      {viewExpense && <Modal title="Expense Details" onClose={() => setViewExpense(null)}><ExpenseDetail expense={viewExpense} onEdit={() => { const item = viewExpense; setViewExpense(null); startEdit(item); }} onPrint={() => setVoucherExpense(viewExpense)} /></Modal>}
      {voucherExpense && <div ref={printRootRef} className="expense-print-root" aria-hidden="true"><PrintVoucher expense={voucherExpense} /></div>}
      {reportExpenses !== null && <div className="expense-report-print-root" aria-hidden="true"><PrintReport expenses={reportExpenses} total={reportTotal} title={reportTitle} groups={reportGroups} /></div>}
    </main>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="px-5 py-12 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><FileText size={22} /></span><h3 className="mt-3 font-extrabold text-[#061D42]">{title}</h3><p className="mt-1 text-sm text-slate-500">{text}</p></div>;
}

function ExpenseListRow({ expense, onView, onEdit, onPrint }: { expense: Expense; onView: (row: Expense) => void; onEdit: (row: Expense) => void; onPrint: (row: Expense) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-[220px] flex-1"><p className="text-sm font-bold text-[#061D42]">{expense.expense_title}</p><p className="mt-1 text-xs text-slate-500">{expense.expense_number} · {formatDate(expense.expense_date)} · {categoryName(expense)}</p></div><strong className="text-sm text-[#061D42]">{formatCurrency(expense.amount)}</strong><div className="flex gap-1"><button type="button" onClick={() => onView(expense)} className="rounded-lg border border-slate-200 p-2 text-slate-600" aria-label={`View ${expense.expense_number}`}><Eye size={15} /></button><button type="button" onClick={() => onEdit(expense)} className="rounded-lg border border-slate-200 p-2 text-slate-600" aria-label={`Edit ${expense.expense_number}`}><Pencil size={15} /></button><button type="button" onClick={() => onPrint(expense)} className="rounded-lg border border-slate-200 p-2 text-slate-600" aria-label={`Print ${expense.expense_number}`}><Printer size={15} /></button></div></div>;
}

function ExpenseTable({ expenses, loading, onView, onEdit, onPrint }: { expenses: Expense[]; loading: boolean; onView: (row: Expense) => void; onEdit: (row: Expense) => void; onPrint: (row: Expense) => void }) {
  if (loading) return <div className="space-y-3 p-5" aria-label="Loading expenses">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}</div>;
  if (!expenses.length) return <EmptyState title="No expense records found" text="Adjust filters or register a new expense." />;
  return <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="bg-white text-[10px] font-bold uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Expense Number</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Paid To</th><th className="px-4 py-3">Payment Method</th><th className="px-4 py-3 text-right">Amount</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{expenses.map((item) => <tr key={item.id} className="hover:bg-slate-50/70"><td className="whitespace-nowrap px-5 py-4 text-sm font-bold text-[#061D42]">{item.expense_number}</td><td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">{formatDate(item.expense_date)}</td><td className="px-4 py-4 text-sm text-slate-600">{categoryName(item)}</td><td className="max-w-[200px] px-4 py-4 text-sm font-semibold text-slate-700"><p className="truncate">{item.expense_title}</p></td><td className="px-4 py-4 text-sm text-slate-600">{item.paid_to || "—"}</td><td className="px-4 py-4 text-sm text-slate-600">{paymentOptions.find((method) => method.value === item.payment_method)?.label || item.payment_method}</td><td className="whitespace-nowrap px-4 py-4 text-right text-sm font-bold text-[#061D42]">{formatCurrency(item.amount)}</td><td className="px-5 py-4"><div className="flex justify-end gap-1"><button type="button" onClick={() => onView(item)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`View ${item.expense_number}`}><Eye size={15} /></button><button type="button" onClick={() => onEdit(item)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Edit ${item.expense_number}`}><Pencil size={15} /></button><button type="button" onClick={() => onPrint(item)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Print ${item.expense_number}`}><Printer size={15} /></button></div></td></tr>)}</tbody></table></div>;
}

function ExpenseDetail({ expense, onEdit, onPrint }: { expense: Expense; onEdit: () => void; onPrint: () => void }) {
  const rows = [
    ["Expense Number", expense.expense_number],
    ["Date", formatDate(expense.expense_date)],
    ["Category", categoryName(expense)],
    ["Title", expense.expense_title],
    ["Description", expense.description || "—"],
    ["Amount", formatCurrency(expense.amount)],
    ["Paid To", expense.paid_to || "—"],
    ["Payment Method", paymentOptions.find((item) => item.value === expense.payment_method)?.label || expense.payment_method],
    ["Reference Number", expense.reference_number || "—"],
    ["Remarks", expense.remarks || "—"],
  ];
  return <><dl className="grid gap-4 sm:grid-cols-2">{rows.map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3"><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm font-semibold text-slate-800">{value}</dd></div>)}</dl><div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={onPrint} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-[#061D42]"><Printer size={15} />Print Voucher</button><button type="button" onClick={onEdit} className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white"><Pencil size={15} />Edit</button></div></>;
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={title} className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"><div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold text-[#061D42]">{title}</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close dialog"><X size={18} /></button></div>{children}</section></div>;
}
