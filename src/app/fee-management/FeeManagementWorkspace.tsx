"use client";

import {
  ArrowRight,
  Archive,
  Banknote,
  CalendarDays,
  Check,
  CircleDollarSign,
  FileText,
  Layers3,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type Category = {
  id: string;
  name: string;
  description: string | null;
  is_monthly: boolean;
  is_active: boolean;
};
type Frequency = "one_time" | "monthly" | "quarterly" | "yearly" | "custom";
type Structure = {
  id: string;
  title: string;
  category_id: string;
  class_name: string;
  billing_frequency: Frequency;
  amount: number | string;
  is_active: boolean;
};
type StructureMatrixRow = {
  included: boolean;
  amount: string;
  billing_frequency: Frequency;
  title: string;
  is_active: boolean;
};
type SchoolClass = { id: string; class_name: string; class_order: number };
type Student = {
  id: string;
  student_code: string;
  name: string;
  class_id: string;
  class_name: string;
  family_id: string | null;
  family_code: string | null;
  photo_url: string | null;
  family_photo_url: string | null;
};
type Assignment = {
  id: string;
  student_id: string;
  category_id: string;
  fee_structure_id: string | null;
  custom_amount: number | string | null;
  billing_frequency: Frequency;
  is_active: boolean;
  remarks: string | null;
  student_name: string;
  student_code: string;
  class_name: string;
  category_name: string;
  structure_title: string;
};
type StudentFeeDraft = {
  is_active: boolean;
  amount: string;
  fee_structure_id: string;
  billing_frequency: Frequency;
};
type FeeCandidate = {
  key: string;
  assignment_id: string | null;
  fee_structure_id: string | null;
  category_id: string;
  category_name: string;
  title: string;
  amount: number | string;
  billing_frequency: Frequency;
};
type Invoice = {
  id: string;
  invoice_number: string;
  student_id: string;
  category_id: string;
  fee_structure_id: string | null;
  billing_month: string | null;
  billing_period: string;
  issue_date: string;
  due_date: string;
  subtotal: number | string;
  discount_amount: number | string;
  total_amount: number | string;
  paid_amount: number | string;
  balance_due: number | string;
  status: "unpaid" | "partial" | "paid";
  remarks: string | null;
  student_name: string;
  student_code: string;
  class_name: string;
  category_name: string;
  structure_title: string;
};
type Payment = {
  id: string;
  receipt_number: string;
  invoice_id: string;
  student_id: string;
  category_id: string;
  amount_paid: number | string;
  payment_method: string;
  payment_date: string;
  transaction_reference: string | null;
  remarks: string | null;
  student_name: string;
  student_code: string;
  invoice_number: string;
  category_name: string;
  billing_month?: string | null;
  billing_period?: string;
  total_amount?: number | string;
  balance_due?: number | string;
};
type DeletedRecord = {
  id: string;
  invoice_number: string;
  student_name: string;
  student_code: string;
  category_name: string;
  billing_period: string | null;
  total_amount: number | string;
  paid_amount: number | string;
  balance_due: number | string;
  status_at_deletion: string;
  deletion_reason: string | null;
  deleted_at: string;
};
type WorkspaceData = {
  categories: Category[];
  structures: Structure[];
  assignments: Assignment[];
  classes: SchoolClass[];
  students: Student[];
  invoices: Invoice[];
  payments: Payment[];
  deleted_records: DeletedRecord[];
};
type Tab = "setup" | "generate" | "collect" | "quick" | "defaulters" | "paid" | "reports" | "deleted";
type PrintDocument =
  | { kind: "invoice"; data: Invoice }
  | { kind: "receipt"; data: Payment }
  | { kind: "defaulters"; data: Invoice[] }
  | { kind: "paid"; data: Payment[] }
  | { kind: "report"; data: { title: string; payments: Payment[] } }
  | { kind: "student-history"; data: { student: Student; payments: Payment[] } };
type JsonObject = Record<string, unknown>;

const tabs: { id: Tab; label: string; icon: typeof Layers3 }[] = [
  { id: "setup", label: "Categories & Structures", icon: Layers3 },
  { id: "generate", label: "Generate Fees", icon: Plus },
  { id: "collect", label: "Fee Collection", icon: CircleDollarSign },
  { id: "quick", label: "Quick Collection", icon: Banknote },
  { id: "defaulters", label: "Defaulters", icon: Users },
  { id: "paid", label: "Fee Paid List", icon: Check },
  { id: "reports", label: "Reports", icon: CalendarDays },
  { id: "deleted", label: "Deleted Records", icon: Archive },
];
const frequencyOptions: [Frequency, string][] = [
  ["one_time", "One-time"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["yearly", "Yearly"],
  ["custom", "Custom"],
];
const paymentMethods = ["cash", "bank_transfer", "card", "online", "cheque", "other"] as const;
const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-blue-700 focus:ring-4 focus:ring-blue-700/10";
const labelClass = "mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#08234A] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50";

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatMoney(value: number | string | null | undefined) {
  const amount = Number(value || 0);
  return `Rs. ${new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function getError(value: unknown) {
  return value instanceof Error ? value.message : "Something went wrong. Please try again.";
}

function periodBounds(kind: "daily" | "monthly" | "yearly", value: string) {
  if (kind === "daily") return [value, value] as const;
  if (kind === "monthly") {
    const [year, month] = value.split("-");
    const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    return [`${value}-01`, `${value}-${String(lastDay).padStart(2, "0")}`] as const;
  }
  return [`${value}-01-01`, `${value}-12-31`] as const;
}

function matchesSearch(values: (string | null | undefined)[], search: string) {
  const query = search.trim().toLocaleLowerCase();
  return !query || values.some((value) => value?.toLocaleLowerCase().includes(query));
}

function getStudentFeeDrafts(
  student: Student,
  categories: Category[],
  assignments: Assignment[],
  structures: Structure[]
) {
  const activeStructures = structures.filter((item) => item.is_active);
  const studentAssignments = new Map(
    assignments
      .filter((assignment) => assignment.student_id === student.id)
      .map((assignment) => [assignment.category_id, assignment])
  );
  const drafts: Record<string, StudentFeeDraft> = {};
  for (const category of categories.filter((item) => item.is_active)) {
    const assignment = studentAssignments.get(category.id);
    const structure = (assignment?.fee_structure_id
      ? activeStructures.find((item) => item.id === assignment.fee_structure_id)
      : undefined) || activeStructures.find((item) =>
        item.category_id === category.id && item.class_name === student.class_name
      );
    const customAmount = assignment?.custom_amount;
      const hasCustomAmount = Number(customAmount) > 0;
    drafts[category.id] = {
      is_active: assignment ? assignment.is_active : Boolean(structure),
        amount: hasCustomAmount
        ? String(customAmount)
        : structure ? String(structure.amount) : "",
      fee_structure_id: structure?.id || "",
      billing_frequency: assignment?.billing_frequency || structure?.billing_frequency ||
        (category.is_monthly ? "monthly" : "one_time"),
    };
  }
  return drafts;
}

function getStructureMatrixRows(
  categories: Category[],
  structures: Structure[],
  className: string | null
) {
  const rows: Record<string, StructureMatrixRow> = {};
  for (const category of categories.filter((item) => item.is_active)) {
    const categoryStructures = structures.filter((structure) =>
      structure.category_id === category.id &&
      (!className || structure.class_name === className)
    );
    const existing = categoryStructures[0];
    const sameAmount = categoryStructures.length > 0 &&
      categoryStructures.every((structure) => Number(structure.amount) === Number(existing.amount));
    rows[category.id] = {
      included: categoryStructures.length > 0,
      amount: className
        ? existing ? String(existing.amount) : ""
        : sameAmount ? String(existing.amount) : "",
      billing_frequency: className && existing
        ? existing.billing_frequency
        : category.is_monthly ? "monthly" : "one_time",
      title: className && existing ? existing.title : "",
      is_active: existing?.is_active ?? true,
    };
  }
  return rows;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const result: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof result === "object" && result !== null && "error" in result &&
      typeof result.error === "string"
        ? result.error
        : "The request could not be completed.";
    throw new Error(message);
  }
  return result as T;
}

export default function FeeManagementWorkspace({
  initialTab = "setup",
  canManage = true,
}: {
  initialTab?: Tab;
  canManage?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [data, setData] = useState<WorkspaceData>({
    categories: [], structures: [], assignments: [], classes: [], students: [], invoices: [], payments: [], deleted_records: [],
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [printDocument, setPrintDocument] = useState<PrintDocument | null>(null);

  const [categoryDraft, setCategoryDraft] = useState<Category | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryMonthly, setCategoryMonthly] = useState(false);
  const [structureMatrixClassId, setStructureMatrixClassId] = useState<string | null>(null);
  const [structureMatrixRows, setStructureMatrixRows] = useState<Record<string, StructureMatrixRow>>({});

  const [assignmentMode, setAssignmentMode] = useState<"student" | "class">("student");
  const [assignmentStudent, setAssignmentStudent] = useState("");
  const [assignmentClass, setAssignmentClass] = useState("");
  const [assignmentStudentSearch, setAssignmentStudentSearch] = useState("");
  const [assignmentStudentClass, setAssignmentStudentClass] = useState("");
  const [studentFeeDrafts, setStudentFeeDrafts] = useState<Record<string, StudentFeeDraft>>({});
  const [assignmentCategory, setAssignmentCategory] = useState("");
  const [assignmentStructure, setAssignmentStructure] = useState("");
  const [assignmentFrequency, setAssignmentFrequency] = useState<Frequency>("monthly");
  const [assignmentAmount, setAssignmentAmount] = useState("");
  const [assignmentRemarks, setAssignmentRemarks] = useState("");
  const [assignmentAmounts, setAssignmentAmounts] = useState<Record<string, string>>({});

  const [generationMode, setGenerationMode] = useState<"student" | "class">("student");
  const [generationStudent, setGenerationStudent] = useState("");
  const [generationClass, setGenerationClass] = useState("");
  const [generationCategory, setGenerationCategory] = useState("");
  const [generationStructure, setGenerationStructure] = useState("");
  const [generationAmount, setGenerationAmount] = useState("");
  const [billingPeriod, setBillingPeriod] = useState(() => localDate().slice(0, 7));
  const [billingMonth, setBillingMonth] = useState(() => localDate().slice(0, 7));
  const [issueDate, setIssueDate] = useState(localDate);
  const [dueDate, setDueDate] = useState(localDate);
  const [generationRemarks, setGenerationRemarks] = useState("");

  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paidCategoryFilter, setPaidCategoryFilter] = useState("");
  const [defaulterCategoryFilter, setDefaulterCategoryFilter] = useState("");
  const [collecting, setCollecting] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<(typeof paymentMethods)[number]>("cash");
  const [paymentDate, setPaymentDate] = useState(localDate);
  const [transactionReference, setTransactionReference] = useState("");
  const [paymentRemarks, setPaymentRemarks] = useState("");
  const [deleting, setDeleting] = useState<Invoice | null>(null);
  const [deletionReason, setDeletionReason] = useState("");
  const [quickDeleteIds, setQuickDeleteIds] = useState<string[]>([]);

  const [quickSearch, setQuickSearch] = useState("");
  const [quickStudentId, setQuickStudentId] = useState("");
  const [quickSelectedFees, setQuickSelectedFees] = useState<string[]>([]);
  const [quickAmounts, setQuickAmounts] = useState<Record<string, string>>({});
  const [quickPeriods, setQuickPeriods] = useState<Record<string, string>>({});
  const [quickSelectedInvoices, setQuickSelectedInvoices] = useState<string[]>([]);
  const [quickIssueDate, setQuickIssueDate] = useState(localDate);
  const [quickDueDate, setQuickDueDate] = useState(localDate);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editInvoiceAmount, setEditInvoiceAmount] = useState("");
  const [editInvoiceDiscount, setEditInvoiceDiscount] = useState("");
  const [editInvoiceDueDate, setEditInvoiceDueDate] = useState("");
  const [editInvoicePeriod, setEditInvoicePeriod] = useState("");
  const [editInvoiceMonth, setEditInvoiceMonth] = useState("");
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editPaymentAmount, setEditPaymentAmount] = useState("");
  const [editPaymentMethod, setEditPaymentMethod] = useState<(typeof paymentMethods)[number]>("cash");
  const [editPaymentDate, setEditPaymentDate] = useState(localDate);
  const [editPaymentRemarks, setEditPaymentRemarks] = useState("");
  const [deletingPayment, setDeletingPayment] = useState<Payment | null>(null);

  const [reportKind, setReportKind] = useState<"daily" | "monthly" | "yearly">("daily");
  const [reportValue, setReportValue] = useState(localDate);
  const [reportCategory, setReportCategory] = useState("");
  const [reportMethod, setReportMethod] = useState("");

  const loadData = useCallback(async () => {
    try {
      setData(await requestJson<WorkspaceData>("/api/fees"));
      return true;
    } catch (loadError) {
      setError(getError(loadError));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void requestJson<WorkspaceData>("/api/fees")
      .then((workspace) => {
        if (active) setData(workspace);
      })
      .catch((loadError: unknown) => {
        if (active) setError(getError(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const submitAction = useCallback(
    async <T,>(body: JsonObject) =>
      requestJson<T>("/api/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    []
  );

  const runAction = useCallback(
    async (action: () => Promise<void>, successMessage: string) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await action();
        if (!(await loadData())) return;
        setNotice(successMessage);
      } catch (actionError) {
        setError(getError(actionError));
      } finally {
        setBusy(false);
      }
    },
    [loadData]
  );

  const resetCategory = () => {
    setCategoryDraft(null);
    setCategoryName("");
    setCategoryDescription("");
    setCategoryMonthly(false);
  };
  const activeStructures = useMemo(
    () => data.structures.filter((item) => item.is_active),
    [data.structures]
  );
  const selectedAssignmentStudent = useMemo(
    () => data.students.find((student) => student.id === assignmentStudent) || null,
    [assignmentStudent, data.students]
  );
  const filteredAssignmentStudents = useMemo(
    () => data.students.filter((student) =>
      (!assignmentStudentClass || student.class_id === assignmentStudentClass) &&
      matchesSearch(
        [student.name, student.student_code, student.class_name],
        assignmentStudentSearch
      )
    ),
    [assignmentStudentClass, assignmentStudentSearch, data.students]
  );
  const selectedQuickStudent = useMemo(
    () => data.students.find((student) => student.id === quickStudentId) || null,
    [data.students, quickStudentId]
  );
  const quickStudentOptions = useMemo(() => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return data.students.filter((student) => {
      const familyMatch = Boolean(
        selectedQuickStudent?.family_id &&
        selectedQuickStudent.family_id === student.family_id
      );
      return familyMatch || !query || matchesSearch(
        [student.name, student.student_code, student.family_code, student.family_id],
        query
      );
    });
  }, [data.students, quickSearch, selectedQuickStudent]);
  const quickFeeCandidates = useMemo<FeeCandidate[]>(() => {
    if (!selectedQuickStudent) return [];
    const assigned = data.assignments.filter(
      (item) => item.student_id === selectedQuickStudent.id && item.is_active
    );
    const assignedCategories = new Set(assigned.map((item) => item.category_id));
    const assignmentCandidates = assigned.map((assignment) => {
      const structure = data.structures.find((item) => item.id === assignment.fee_structure_id);
      return {
        key: `assignment:${assignment.id}`,
        assignment_id: assignment.id,
        fee_structure_id: assignment.fee_structure_id,
        category_id: assignment.category_id,
        category_name: assignment.category_name,
        title: assignment.structure_title || assignment.category_name,
        amount: Number(assignment.custom_amount) > 0
          ? String(assignment.custom_amount)
          : structure?.amount ?? 0,
        billing_frequency: assignment.billing_frequency,
      };
    });
    const availableCategories = new Set(assignedCategories);
    const classCandidates = activeStructures
      .filter((structure) => {
        if (structure.class_name !== selectedQuickStudent.class_name ||
          availableCategories.has(structure.category_id)) return false;
        availableCategories.add(structure.category_id);
        return true;
      })
      .map((structure) => ({
        key: `structure:${structure.id}`,
        assignment_id: null,
        fee_structure_id: structure.id,
        category_id: structure.category_id,
        category_name: data.categories.find((category) => category.id === structure.category_id)?.name ||
          "Unknown category",
        title: structure.title,
        amount: structure.amount,
        billing_frequency: structure.billing_frequency,
      }));
    return [...assignmentCandidates, ...classCandidates];
  }, [activeStructures, data.assignments, data.categories, data.structures, selectedQuickStudent]);
  const quickStudentInvoices = useMemo(
    () => selectedQuickStudent
      ? data.invoices.filter((invoice) => invoice.student_id === selectedQuickStudent.id)
      : [],
    [data.invoices, selectedQuickStudent]
  );
  const quickOpenInvoices = quickStudentInvoices.filter((invoice) => Number(invoice.balance_due) > 0);
  const quickPaidInvoices = quickStudentInvoices.filter((invoice) => invoice.status === "paid");
  const selectedQuickInvoices = quickStudentInvoices.filter(
    (invoice) => quickSelectedInvoices.includes(invoice.id)
  );
  const quickHistory = useMemo(
    () => selectedQuickStudent
      ? data.payments.filter((payment) => payment.student_id === selectedQuickStudent.id)
      : [],
    [data.payments, selectedQuickStudent]
  );

  const filteredInvoices = useMemo(
    () =>
      data.invoices.filter((invoice) =>
        matchesSearch(
          [invoice.student_name, invoice.student_code, invoice.invoice_number, invoice.category_name],
          invoiceSearch
        )
      ),
    [data.invoices, invoiceSearch]
  );
  const defaulters = useMemo(
    () =>
      data.invoices.filter(
        (invoice) =>
          Number(invoice.balance_due) > 0 &&
          (!defaulterCategoryFilter || invoice.category_id === defaulterCategoryFilter)
      ),
    [data.invoices, defaulterCategoryFilter]
  );
  const filteredPayments = useMemo(
    () =>
      data.payments.filter(
        (payment) =>
          (!paidCategoryFilter || payment.category_id === paidCategoryFilter) &&
          matchesSearch(
            [payment.student_name, payment.student_code, payment.invoice_number, payment.receipt_number],
            paymentSearch
          )
      ),
    [data.payments, paidCategoryFilter, paymentSearch]
  );
  const reportPayments = useMemo(() => {
    const [from, to] = periodBounds(reportKind, reportValue);
    return data.payments.filter(
      (payment) =>
        payment.payment_date >= from &&
        payment.payment_date <= to &&
        (!reportCategory || payment.category_id === reportCategory) &&
        (!reportMethod || payment.payment_method === reportMethod)
    );
  }, [data.payments, reportCategory, reportKind, reportMethod, reportValue]);
  const reportTotal = reportPayments.reduce((sum, item) => sum + Number(item.amount_paid), 0);
  const reportByCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const payment of reportPayments) {
      totals.set(payment.category_name, (totals.get(payment.category_name) || 0) + Number(payment.amount_paid));
    }
    return [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [reportPayments]);
  const reportByMethod = useMemo(() => {
    const totals = new Map<string, number>();
    for (const payment of reportPayments) {
      totals.set(payment.payment_method, (totals.get(payment.payment_method) || 0) + Number(payment.amount_paid));
    }
    return [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [reportPayments]);

  const startCategoryEdit = (category: Category) => {
    setCategoryDraft(category);
    setCategoryName(category.name);
    setCategoryDescription(category.description || "");
    setCategoryMonthly(category.is_monthly);
  };
  const startStructureEdit = (structure: Structure) => {
    const schoolClass = data.classes.find((item) => item.class_name === structure.class_name);
    if (!schoolClass) return;
    setStructureMatrixClassId(schoolClass.id);
    setStructureMatrixRows(getStructureMatrixRows(data.categories, data.structures, structure.class_name));
  };
  const changeStructureForGeneration = (id: string) => {
    setGenerationStructure(id);
    const structure = activeStructures.find((item) => item.id === id);
    if (structure) {
      setGenerationCategory(structure.category_id);
      setGenerationAmount(String(structure.amount));
      setGenerationMode("class");
      const schoolClass = data.classes.find((item) => item.class_name === structure.class_name);
      if (schoolClass) setGenerationClass(schoolClass.id);
    }
  };

  const saveCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    void runAction(async () => {
      await submitAction({
        action: "save-category",
        id: categoryDraft?.id,
        name: categoryName,
        description: categoryDescription,
        is_monthly: categoryMonthly,
      });
      resetCategory();
    }, categoryDraft ? "Category updated." : "Category created.");
  };
  const selectStructureMatrixClass = (classId: string | null) => {
    const className = classId
      ? data.classes.find((item) => item.id === classId)?.class_name || null
      : null;
    setStructureMatrixClassId(classId);
    setStructureMatrixRows(getStructureMatrixRows(data.categories, data.structures, className));
  };
  const saveStructureMatrix = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    const className = structureMatrixClassId
      ? data.classes.find((item) => item.id === structureMatrixClassId)?.class_name
      : null;
    if (structureMatrixClassId && !className) {
      setError("Select an active class before saving fee structures.");
      return;
    }
    const defaults = getStructureMatrixRows(data.categories, data.structures, className || null);
    const items = data.categories.filter((category) => category.is_active).flatMap((category) => {
      const row = structureMatrixRows[category.id] || defaults[category.id];
      return row?.included ? [{
        category_id: category.id,
        amount: row.amount,
        billing_frequency: row.billing_frequency,
        title: row.title.trim() || null,
        is_active: row.is_active,
      }] : [];
    });
    if (!items.length) {
      setError("Include at least one fee category in the matrix.");
      return;
    }
    void runAction(async () => {
      const result = await submitAction<{ saved: number }>({
        action: "save-structures-bulk",
        class_name: className,
        apply_to_all_classes: structureMatrixClassId === null,
        items,
      });
      setNotice(`Saved ${result.saved} fee structure(s).`);
    }, "Fee structures saved.");
  };
  const toggleActive = (type: "category" | "structure", item: Category | Structure) => {
    if (!canManage) return;
    void runAction(async () => {
      await submitAction({
        action: type === "category" ? "toggle-category" : "toggle-structure",
        id: item.id,
        is_active: !item.is_active,
      });
    }, `${type === "category" ? "Category" : "Structure"} ${item.is_active ? "deactivated" : "activated"}.`);
  };
  const generateInvoices = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    void runAction(async () => {
      const result = await submitAction<{ created: number; duplicates: number }>({
        action: "generate-invoices",
        student_id: generationMode === "student" ? generationStudent : null,
        class_id: generationMode === "class" ? generationClass : null,
        category_id: generationCategory,
        fee_structure_id: generationStructure || null,
        amount: generationAmount,
        billing_month: billingMonth || null,
        billing_period: billingPeriod,
        issue_date: issueDate,
        due_date: dueDate,
        remarks: generationRemarks,
      });
      setNotice(`Generated ${result.created} invoice(s); skipped ${result.duplicates} duplicate(s).`);
    }, "Invoice generation completed.");
  };
  const beginCollection = (invoice: Invoice) => {
    setCollecting(invoice);
    setPaymentAmount(Number(invoice.balance_due).toFixed(2));
    setPaymentMethod("cash");
    setPaymentDate(localDate());
    setTransactionReference("");
    setPaymentRemarks("");
  };
  const collectPayment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!collecting || !canManage) return;
    void runAction(async () => {
      const result = await submitAction<{ payment: Payment }>({
        action: "collect-payment",
        invoice_id: collecting.id,
        amount_paid: paymentAmount,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        transaction_reference: transactionReference,
        remarks: paymentRemarks,
      });
      const receipt: Payment = {
        ...result.payment,
        student_name: collecting.student_name,
        student_code: collecting.student_code,
        invoice_number: collecting.invoice_number,
        category_name: collecting.category_name,
        total_amount: collecting.total_amount,
        balance_due: Math.max(0, Number(collecting.balance_due) - Number(paymentAmount)),
      };
      setCollecting(null);
      setPrintDocument({ kind: "receipt", data: receipt });
    }, "Payment recorded. A receipt is ready to print.");
  };
  const deleteInvoice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!deleting || !canManage) return;
    void runAction(async () => {
      await submitAction({
        action: quickDeleteIds.length ? "delete-invoices" : "delete-invoice",
        id: deleting.id,
        invoice_ids: quickDeleteIds,
        deletion_reason: deletionReason,
      });
      setDeleting(null);
      setQuickDeleteIds([]);
      setDeletionReason("");
    }, "Invoice deleted and recorded in Deleted Fee Records.");
  };

  const saveAssignment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    void runAction(async () => {
      if (assignmentMode === "student") {
        const student = data.students.find((item) => item.id === assignmentStudent);
        if (!student) throw new Error("Select a student before saving student fees.");
        const items = data.categories.filter((category) => category.is_active).map((category) => {
          const draft = studentFeeDrafts[category.id];
          const structure = draft?.fee_structure_id
            ? activeStructures.find((item) => item.id === draft.fee_structure_id)
            : undefined;
          const useStructureAmount = structure && draft.amount !== "" &&
            Number(draft.amount) === Number(structure.amount);
          const enteredAmount = Number(draft?.amount);
          return {
            category_id: category.id,
            fee_structure_id: draft?.fee_structure_id || null,
            custom_amount: !draft?.is_active || useStructureAmount || !Number.isFinite(enteredAmount)
              ? 0
              : Math.max(0, enteredAmount),
            billing_frequency: draft?.billing_frequency ||
              (category.is_monthly ? "monthly" : "one_time"),
            is_active: draft?.is_active === true,
          };
        });
        await submitAction({
          action: "save-student-fees",
          student_id: student.id,
          items,
          remarks: assignmentRemarks,
        });
        return;
      }
      await submitAction({
        action: "save-assignment",
        student_id: null,
        class_id: assignmentClass,
        category_id: assignmentCategory,
        fee_structure_id: assignmentStructure || null,
        custom_amount: assignmentAmount || null,
        billing_frequency: assignmentFrequency,
        remarks: assignmentRemarks,
      });
      setAssignmentStudent("");
      setAssignmentClass("");
      setAssignmentCategory("");
      setAssignmentStructure("");
      setAssignmentAmount("");
      setAssignmentRemarks("");
    }, assignmentMode === "student" ? "Student fees saved." : "Class fee assignments saved.");
  };
  const updateAssignmentAmount = (assignment: Assignment) => {
    if (!canManage) return;
    void runAction(async () => {
      await submitAction({
        action: "update-assignment-amount",
        id: assignment.id,
        custom_amount: assignmentAmounts[assignment.id] ?? assignment.custom_amount ?? "",
      });
    }, "Assigned fee amount updated.");
  };
  const toggleAssignment = (assignment: Assignment) => {
    if (!canManage) return;
    void runAction(async () => {
      await submitAction({
        action: "toggle-assignment",
        id: assignment.id,
        is_active: !assignment.is_active,
      });
    }, `Fee assignment ${assignment.is_active ? "deactivated" : "activated"}.`);
  };
  const removeAssignment = (assignment: Assignment) => {
    if (!canManage || !window.confirm(`Remove ${assignment.category_name} from ${assignment.student_name}?`)) return;
    void runAction(async () => {
      await submitAction({ action: "delete-assignment", id: assignment.id });
    }, "Student fee assignment removed.");
  };
  const createQuickInvoices = () => {
    if (!selectedQuickStudent || !canManage) return;
    const items = quickFeeCandidates
      .filter((candidate) => quickSelectedFees.includes(candidate.key))
      .map((candidate) => ({
        assignment_id: candidate.assignment_id,
        fee_structure_id: candidate.fee_structure_id,
        category_id: candidate.category_id,
        amount: quickAmounts[candidate.key] ?? String(candidate.amount),
        billing_month: quickPeriods[candidate.key] || localDate().slice(0, 7),
        billing_period: quickPeriods[candidate.key] || localDate().slice(0, 7),
      }));
    if (!items.length) return;
    let summary = "";
    void runAction(async () => {
      const result = await submitAction<{ created: number; duplicates: number }>({
        action: "create-selected-invoices",
        student_id: selectedQuickStudent.id,
        items,
        issue_date: quickIssueDate,
        due_date: quickDueDate,
      });
      summary = `Created ${result.created} invoice(s); skipped ${result.duplicates} duplicate(s).`;
      setQuickSelectedFees([]);
    }, "Selected invoices created.").then(() => {
      if (summary) setNotice(summary);
    });
  };
  const quickFullPayment = () => {
    if (!canManage) return;
    const invoices = selectedQuickInvoices.filter((invoice) => Number(invoice.balance_due) > 0);
    if (!invoices.length) return;
    void runAction(async () => {
      const result = await submitAction<{ payments: Payment[] }>({
        action: "collect-full-balances",
        invoice_ids: invoices.map((invoice) => invoice.id),
        payment_method: paymentMethod,
        payment_date: paymentDate,
      });
      const payment = result.payments[0];
      const invoice = invoices.find((item) => item.id === payment?.invoice_id);
      if (payment && invoice) {
        setPrintDocument({
          kind: "receipt",
          data: {
            ...payment,
            student_name: invoice.student_name,
            student_code: invoice.student_code,
            invoice_number: invoice.invoice_number,
            category_name: invoice.category_name,
            total_amount: invoice.total_amount,
            balance_due: 0,
          },
        });
      }
      setQuickSelectedInvoices([]);
    }, "Full balance payment recorded; receipt is ready to print.");
  };
  const undoQuickPayments = () => {
    if (!canManage) return;
    const invoices = selectedQuickInvoices.filter((invoice) => invoice.status === "paid");
    if (!invoices.length) return;
    void runAction(async () => {
      await submitAction({
        action: "undo-paid-invoices",
        invoice_ids: invoices.map((invoice) => invoice.id),
      });
      setQuickSelectedInvoices([]);
    }, "Selected paid invoice(s) reverted to unpaid.");
  };
  const deleteQuickInvoices = () => {
    if (!canManage) return;
    const invoices = selectedQuickInvoices.filter((invoice) =>
      Number(invoice.paid_amount) === 0 && Number(invoice.balance_due) > 0
    );
    if (!invoices.length) return;
    setQuickDeleteIds(invoices.map((invoice) => invoice.id));
    setDeleting(invoices[0]);
    setDeletionReason("");
  };
  const printQuickReceipt = () => {
    const selected = selectedQuickInvoices[0];
    const payment = selected
      ? quickHistory.find((record) => record.invoice_id === selected.id)
      : quickHistory[0];
    if (payment) setPrintDocument({ kind: "receipt", data: payment });
  };
  const startInvoiceEdit = (invoice: Invoice) => {
    setEditingInvoice(invoice);
    setEditInvoiceAmount(String(invoice.subtotal));
    setEditInvoiceDiscount(String(invoice.discount_amount));
    setEditInvoiceDueDate(invoice.due_date);
    setEditInvoicePeriod(invoice.billing_period);
    setEditInvoiceMonth(invoice.billing_month?.slice(0, 7) || "");
  };
  const updateInvoice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingInvoice || !canManage) return;
    void runAction(async () => {
      await submitAction({
        action: "update-invoice",
        id: editingInvoice.id,
        subtotal: editInvoiceAmount,
        discount_amount: editInvoiceDiscount,
        due_date: editInvoiceDueDate,
        billing_period: editInvoicePeriod,
        billing_month: editInvoiceMonth || null,
      });
      setEditingInvoice(null);
    }, "Invoice updated.");
  };
  const startPaymentEdit = (payment: Payment) => {
    setEditingPayment(payment);
    setEditPaymentAmount(String(payment.amount_paid));
    setEditPaymentMethod(payment.payment_method as (typeof paymentMethods)[number]);
    setEditPaymentDate(payment.payment_date);
    setEditPaymentRemarks(payment.remarks || "");
  };
  const updatePayment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingPayment || !canManage) return;
    void runAction(async () => {
      await submitAction({
        action: "update-payment",
        id: editingPayment.id,
        amount_paid: editPaymentAmount,
        payment_method: editPaymentMethod,
        payment_date: editPaymentDate,
        remarks: editPaymentRemarks,
      });
      setEditingPayment(null);
    }, "Payment record updated; the invoice balance was synchronized.");
  };
  const deletePayment = () => {
    if (!deletingPayment || !canManage) return;
    void runAction(async () => {
      await submitAction({ action: "delete-payment", id: deletingPayment.id });
      setDeletingPayment(null);
    }, "Payment deleted; the invoice balance was synchronized.");
  };

  const defaulterTotal = defaulters.reduce((sum, item) => sum + Number(item.balance_due), 0);
  const defaulterPaid = defaulters.reduce((sum, item) => sum + Number(item.paid_amount), 0);
  const structureMatrixClassName = structureMatrixClassId
    ? data.classes.find((item) => item.id === structureMatrixClassId)?.class_name || null
    : null;
  const defaultStructureMatrixRows = getStructureMatrixRows(
    data.categories,
    data.structures,
    structureMatrixClassName
  );
  const activeFeeCategories = data.categories.filter((category) => category.is_active);
  const includedStructureRows = activeFeeCategories.flatMap((category) => {
    const row = structureMatrixRows[category.id] || defaultStructureMatrixRows[category.id];
    return row?.included ? [{ category, row }] : [];
  });
  const monthlyStructureTotal = includedStructureRows.reduce(
    (total, item) => item.row.billing_frequency === "monthly"
      ? total + Number(item.row.amount || 0)
      : total,
    0
  );
  const oneTimeStructureTotal = includedStructureRows.reduce(
    (total, item) => item.row.billing_frequency === "one_time"
      ? total + Number(item.row.amount || 0)
      : total,
    0
  );
  const otherStructureTotal = includedStructureRows.reduce(
    (total, item) => !["monthly", "one_time"].includes(item.row.billing_frequency)
      ? total + Number(item.row.amount || 0)
      : total,
    0
  );

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #fee-print-root, #fee-print-root * { visibility: visible !important; }
          #fee-print-root { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 18px; background: white; }
          .fee-print-hide { display: none !important; }
          .fee-dialog-overlay { position: static !important; display: block !important; padding: 0 !important; background: white !important; }
        }
      `}</style>
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7 lg:px-10">
        <header className="mb-6 overflow-hidden rounded-3xl bg-[#08234A] px-6 py-7 text-white shadow-lg sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-blue-200">TCSS · Finance</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Fee Management</h1>
              <p className="mt-2 max-w-2xl text-sm text-blue-100">Create fee schedules, generate invoices, collect payments, and keep an accurate collection record.</p>
            </div>
            <button type="button" className="fee-print-hide inline-flex items-center gap-2 rounded-xl border border-white/25 px-4 py-2.5 text-sm font-bold hover:bg-white/10" onClick={() => void loadData()}><RefreshCw size={16} /> Refresh</button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Invoices", data.invoices.length],
              ["Outstanding", formatMoney(data.invoices.reduce((sum, item) => sum + Number(item.balance_due), 0))],
              ["Collected", formatMoney(data.payments.reduce((sum, item) => sum + Number(item.amount_paid), 0))],
              ["Active structures", activeStructures.length],
            ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3"><p className="text-xs font-semibold text-blue-100">{label}</p><p className="mt-1 text-xl font-extrabold">{value}</p></div>)}
          </div>
        </header>

        <nav className="fee-print-hide mb-5 flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-3 text-sm font-bold transition ${tab === id ? "bg-[#08234A] text-white shadow" : "text-slate-600 hover:bg-blue-50 hover:text-[#08234A]"}`}><Icon size={16} /> {label}</button>)}
        </nav>

        {(error || notice) && <div className={`fee-print-hide mb-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}><span>{error || notice}</span><button type="button" aria-label="Dismiss message" onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button></div>}

        {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">Loading fee records…</div> : (
          <>
            {tab === "setup" && (
              <div className="space-y-5">
              <div className="grid gap-5 xl:grid-cols-2">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-lg font-extrabold text-[#08234A]">Fee categories</h2><p className="text-sm text-slate-500">Organize fees and set monthly billing defaults.</p></div><span className="rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-900">{data.categories.length}</span></div>
                  {canManage && <form onSubmit={saveCategory} className="mb-5 grid gap-3 rounded-xl bg-slate-50 p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label><span className={labelClass}>Category name</span><input className={inputClass} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={100} required placeholder="e.g. Tuition fee" /></label>
                      <label><span className={labelClass}>Description</span><input className={inputClass} value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} maxLength={500} placeholder="Optional details" /></label>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={categoryMonthly} onChange={(event) => setCategoryMonthly(event.target.checked)} className="h-4 w-4 accent-blue-900" /> Monthly category</label><div className="flex gap-2">{categoryDraft && <button type="button" className={secondaryButton} onClick={resetCategory}>Cancel edit</button>}<button type="submit" className={primaryButton} disabled={busy}><Plus size={16} /> {categoryDraft ? "Save category" : "Add category"}</button></div></div>
                  </form>}
                  <div className="space-y-2">{data.categories.map((category) => <article key={category.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-4 py-3">
                    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-800">{category.name}</h3><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${category.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{category.is_active ? "Active" : "Inactive"}</span>{category.is_monthly && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">Monthly</span>}</div>{category.description && <p className="mt-1 text-sm text-slate-500">{category.description}</p>}</div>
                    {canManage && <div className="flex gap-2"><button type="button" className={secondaryButton} onClick={() => startCategoryEdit(category)}>Edit</button><button type="button" className={secondaryButton} onClick={() => toggleActive("category", category)}>{category.is_active ? "Deactivate" : "Activate"}</button></div>}
                  </article>)}{!data.categories.length && <p className="py-8 text-center text-sm text-slate-500">No fee categories yet.</p>}</div>
                </section>

                <div className="grid min-w-0 gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
                  <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                    <h2 className="mb-3 px-2 text-sm font-extrabold uppercase tracking-wide text-[#08234A]">Select Class</h2>
                    <div className="max-h-[480px] space-y-1.5 overflow-y-auto pr-1">
                      <button type="button" aria-pressed={structureMatrixClassId === null} onClick={() => selectStructureMatrixClass(null)} className={`w-full rounded-xl px-3 py-2.5 text-left text-sm font-extrabold transition ${structureMatrixClassId === null ? "bg-[#08234A] text-white shadow" : "bg-blue-50 text-[#08234A] hover:bg-blue-100"}`}>All Classes</button>
                      {data.classes.map((schoolClass) => <button key={schoolClass.id} type="button" aria-pressed={structureMatrixClassId === schoolClass.id} onClick={() => selectStructureMatrixClass(schoolClass.id)} className={`w-full rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${structureMatrixClassId === schoolClass.id ? "bg-[#08234A] text-white shadow" : "text-slate-700 hover:bg-slate-100"}`}>{schoolClass.class_name}</button>)}
                      {!data.classes.length && <p className="px-3 py-5 text-center text-xs text-slate-500">No active classes found.</p>}
                    </div>
                  </aside>

                  <div className="min-w-0 space-y-3">
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <form onSubmit={saveStructureMatrix}>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
                          <div><h2 className="font-extrabold text-[#08234A]">Fee Structures — {structureMatrixClassId === null ? "All Classes" : structureMatrixClassName || "Selected Class"}</h2><p className="mt-0.5 text-xs text-slate-500">Select categories and edit the amounts and billing frequency.</p></div>
                          {canManage && <button type="submit" className={`${primaryButton} px-3 py-2 text-xs`} disabled={busy || !activeFeeCategories.length}><Check size={15} /> Save Fee Structures</button>}
                        </div>
                        <div className="max-h-[420px] overflow-y-auto">
                          <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                              <tr>{["Select", "Category", "Frequency", "Amount (PKR)", "Status"].map((heading) => <th key={heading} className="px-3 py-2.5 font-extrabold">{heading}</th>)}</tr>
                            </thead>
                            <tbody>
                              {activeFeeCategories.map((category) => {
                                const row = structureMatrixRows[category.id] || defaultStructureMatrixRows[category.id] || {
                                  included: false,
                                  amount: "",
                                  billing_frequency: category.is_monthly ? "monthly" : "one_time",
                                  title: "",
                                  is_active: true,
                                };
                                return <tr key={category.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                                  <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Include ${category.name}`} className="h-4 w-4 accent-blue-900" checked={row.included} disabled={!canManage} onChange={(event) => setStructureMatrixRows((current) => ({ ...current, [category.id]: { ...row, included: event.target.checked } }))} /></td>
                                  <td className="px-3 py-2.5">
                                    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-[#08234A]">{category.name}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${category.is_monthly ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-600"}`}>{category.is_monthly ? "Monthly" : "One-time"}</span></div>
                                    <input aria-label={`${category.name} structure title`} className="mt-1 w-full max-w-[220px] border-0 border-b border-slate-200 bg-transparent px-0 py-1 text-xs text-slate-600 outline-none placeholder:text-slate-400 focus:border-blue-800 focus:ring-0" value={row.title} maxLength={120} disabled={!canManage} onChange={(event) => setStructureMatrixRows((current) => ({ ...current, [category.id]: { ...row, title: event.target.value } }))} placeholder={structureMatrixClassId === null ? `Class name - ${category.name}` : `${structureMatrixClassName} - ${category.name}`} />
                                  </td>
                                  <td className="px-3 py-2.5"><select aria-label={`${category.name} billing frequency`} className="w-full min-w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-800" value={row.billing_frequency} disabled={!canManage} onChange={(event) => setStructureMatrixRows((current) => ({ ...current, [category.id]: { ...row, billing_frequency: event.target.value as Frequency } }))}>{frequencyOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                                  <td className="px-3 py-2.5"><input aria-label={`${category.name} fee amount`} className="w-32 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-800 outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-800/10" type="number" min="0" step="0.01" value={row.amount} disabled={!canManage} onChange={(event) => setStructureMatrixRows((current) => ({ ...current, [category.id]: { ...row, amount: event.target.value, included: row.included || Number(event.target.value) > 0 } }))} placeholder="0.00" /></td>
                                  <td className="px-3 py-2.5"><button type="button" aria-pressed={row.is_active} disabled={!canManage} onClick={() => setStructureMatrixRows((current) => ({ ...current, [category.id]: { ...row, is_active: !row.is_active } }))} className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold transition ${row.is_active ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>{row.is_active ? "Active" : "Inactive"}</button></td>
                                </tr>;
                              })}
                              {!activeFeeCategories.length && <tr><td colSpan={5} className="px-3 py-10 text-center text-sm text-slate-500">Add an active fee category to build the fee matrix.</td></tr>}
                            </tbody>
                          </table>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#08234A] px-4 py-3 text-white sm:px-5">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                            <span className="font-bold">{includedStructureRows.length} selected</span>
                            <span className="text-blue-100">Monthly <b className="ml-1 text-white">{formatMoney(monthlyStructureTotal)}</b></span>
                            <span className="text-blue-100">One-time <b className="ml-1 text-white">{formatMoney(oneTimeStructureTotal)}</b></span>
                            {otherStructureTotal > 0 && <span className="text-blue-100">Other <b className="ml-1 text-white">{formatMoney(otherStructureTotal)}</b></span>}
                          </div>
                          <div className="flex gap-2">
                            <button type="button" className="rounded-lg border border-white/25 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/10" onClick={() => setStructureMatrixRows((current) => {
                              const next = { ...current };
                              for (const category of activeFeeCategories) {
                                const row = next[category.id] || defaultStructureMatrixRows[category.id];
                                if (row) next[category.id] = { ...row, included: true };
                              }
                              return next;
                            })}>Select All</button>
                            <button type="button" className="rounded-lg border border-white/25 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/10" onClick={() => setStructureMatrixRows((current) => {
                              const next = { ...current };
                              for (const category of activeFeeCategories) {
                                const row = next[category.id] || defaultStructureMatrixRows[category.id];
                                if (row) next[category.id] = { ...row, included: false };
                              }
                              return next;
                            })}>Clear</button>
                          </div>
                        </div>
                      </form>
                    </section>

                    <details className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-extrabold text-[#08234A]"><span>Saved Fee Structures</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{data.structures.length}</span></summary>
                      <div className="max-h-64 overflow-auto border-t border-slate-100">
                        <table className="w-full min-w-[650px] text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{["Class", "Category", "Frequency", "Amount", "Status", "Actions"].map((heading) => <th key={heading} className="px-3 py-2 font-bold">{heading}</th>)}</tr></thead>
                          <tbody>{data.structures.map((structure) => <tr key={structure.id} className="border-t border-slate-100">
                            <td className="px-3 py-2">{structure.class_name}</td>
                            <td className="px-3 py-2">{data.categories.find((category) => category.id === structure.category_id)?.name || "Category"}<p className="text-[10px] text-slate-500">{structure.title}</p></td>
                            <td className="px-3 py-2 capitalize">{structure.billing_frequency.replace("_", " ")}</td>
                            <td className="px-3 py-2 font-bold">{formatMoney(structure.amount)}</td>
                            <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${structure.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{structure.is_active ? "Active" : "Inactive"}</span></td>
                            <td className="px-3 py-2"><div className="flex gap-1"><button type="button" className="rounded-md border border-slate-200 px-2 py-1 font-bold text-[#08234A] hover:bg-blue-50" onClick={() => startStructureEdit(structure)}>Edit</button>{canManage && <button type="button" className="rounded-md border border-slate-200 px-2 py-1 font-bold text-slate-600 hover:bg-slate-50" onClick={() => toggleActive("structure", structure)}>{structure.is_active ? "Off" : "On"}</button>}</div></td>
                          </tr>)}</tbody>
                        </table>
                        {!data.structures.length && <p className="py-5 text-center text-xs text-slate-500">No saved fee structures.</p>}
                      </div>
                    </details>
                  </div>
                </div>
              </div>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4"><h2 className="text-lg font-extrabold text-[#08234A]">Student Fee Assign</h2><p className="text-sm text-slate-500">Assign a fee to one student or every active student in a class. A custom amount overrides the selected structure.</p></div>
                {canManage && <form onSubmit={saveAssignment} className="mb-5 space-y-4 rounded-xl bg-slate-50 p-4">
                  <label className="block max-w-sm"><span className={labelClass}>Assignment mode</span><select className={inputClass} value={assignmentMode} onChange={(event) => setAssignmentMode(event.target.value as "student" | "class")}><option value="class">Class Wise Fee</option><option value="student">Student Wise Fee</option></select></label>
                  {assignmentMode === "class" ? <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label><span className={labelClass}>Class</span><select className={inputClass} value={assignmentClass} onChange={(event) => {
                        setAssignmentClass(event.target.value);
                        setAssignmentStructure("");
                      }} required><option value="">Select class</option>{data.classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.class_name}</option>)}</select></label>
                      <label><span className={labelClass}>Category</span><select className={inputClass} value={assignmentCategory} onChange={(event) => {
                        setAssignmentCategory(event.target.value);
                        setAssignmentStructure("");
                      }} required><option value="">Select category</option>{data.categories.filter((category) => category.is_active).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                      <label><span className={labelClass}>Fee structure (optional)</span><select className={inputClass} value={assignmentStructure} onChange={(event) => {
                        const structure = activeStructures.find((item) => item.id === event.target.value);
                        setAssignmentStructure(event.target.value);
                        if (structure) {
                          setAssignmentCategory(structure.category_id);
                          setAssignmentClass(data.classes.find((item) => item.class_name === structure.class_name)?.id || "");
                          setAssignmentFrequency(structure.billing_frequency);
                          setAssignmentAmount("");
                        }
                      }}><option value="">Select structure / custom category amount</option>{activeStructures.filter((structure) =>
                        (!assignmentCategory || structure.category_id === assignmentCategory) &&
                        (!assignmentClass || structure.class_name === data.classes.find((item) => item.id === assignmentClass)?.class_name)
                      ).map((structure) => <option key={structure.id} value={structure.id}>{structure.title} · {structure.class_name} · {formatMoney(structure.amount)}</option>)}</select></label>
                      <label><span className={labelClass}>Billing frequency</span><select className={inputClass} value={assignmentFrequency} onChange={(event) => setAssignmentFrequency(event.target.value as Frequency)}>{frequencyOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                      <label><span className={labelClass}>Custom amount override (PKR)</span><input className={inputClass} type="number" min="0.01" step="0.01" value={assignmentAmount} onChange={(event) => setAssignmentAmount(event.target.value)} placeholder="Use structure amount" /></label>
                      <label className="sm:col-span-2"><span className={labelClass}>Remarks</span><input className={inputClass} value={assignmentRemarks} onChange={(event) => setAssignmentRemarks(event.target.value)} maxLength={500} placeholder="Optional" /></label>
                    </div>
                    <div className="flex justify-end"><button type="submit" className={primaryButton} disabled={busy || !canManage}><Plus size={16} /> Assign Class Fees</button></div>
                  </> : <>
                    <div className="grid gap-4 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.5fr)]">
                      <section className="rounded-xl border border-slate-200 bg-white p-3">
                        <h3 className="mb-3 font-extrabold text-[#08234A]">Select a student</h3>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                          <label><span className={labelClass}>Filter by class</span><select className={inputClass} value={assignmentStudentClass} onChange={(event) => setAssignmentStudentClass(event.target.value)}><option value="">All classes</option>{data.classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.class_name}</option>)}</select></label>
                          <label><span className={labelClass}>Search</span><input className={inputClass} value={assignmentStudentSearch} onChange={(event) => setAssignmentStudentSearch(event.target.value)} placeholder="Student name or ID / code" /></label>
                        </div>
                        <div className="mt-3 max-h-72 space-y-1 overflow-y-auto" role="list" aria-label="Students">
                          {filteredAssignmentStudents.map((student) => <button key={student.id} type="button" role="listitem" className={`w-full rounded-lg border px-3 py-2 text-left ${assignmentStudent === student.id ? "border-blue-900 bg-blue-50 text-[#08234A]" : "border-transparent hover:bg-slate-50"}`} onClick={() => {
                            setAssignmentStudent(student.id);
                            setStudentFeeDrafts(getStudentFeeDrafts(student, data.categories, data.assignments, data.structures));
                          }}><span className="block text-sm font-bold">{student.name}</span><span className="text-xs text-slate-500">{student.student_code} · {student.class_name}</span></button>)}
                          {!filteredAssignmentStudents.length && <p className="py-6 text-center text-sm text-slate-500">No students match these filters.</p>}
                        </div>
                      </section>
                      <section className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-extrabold text-[#08234A]">{selectedAssignmentStudent?.name || "Student fees"}</h3><p className="text-xs text-slate-500">{selectedAssignmentStudent ? `${selectedAssignmentStudent.student_code} · ${selectedAssignmentStudent.class_name}` : "Choose a student to edit fee categories."}</p></div><span className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-900">{data.categories.filter((category) => category.is_active).length} active categories</span></div>
                        {selectedAssignmentStudent ? <div className="space-y-2">
                          {data.categories.filter((category) => category.is_active).map((category) => {
                            const draft = studentFeeDrafts[category.id];
                            const categoryStructures = activeStructures.filter((structure) =>
                              structure.category_id === category.id &&
                              structure.class_name === selectedAssignmentStudent.class_name
                            );
                            return <article key={category.id} className="grid gap-3 rounded-lg border border-slate-100 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(160px,0.7fr)_minmax(140px,0.6fr)] sm:items-end">
                              <div><label className="flex items-center gap-2 font-bold text-[#08234A]"><input type="checkbox" className="h-4 w-4 accent-blue-900" checked={draft?.is_active || false} onChange={(event) => setStudentFeeDrafts((current) => ({ ...current, [category.id]: { ...current[category.id], is_active: event.target.checked } }))} />{category.name}</label><p className="mt-1 pl-6 text-xs text-slate-500">{category.is_monthly ? "Monthly category" : "Fee category"}</p></div>
                              <label><span className={labelClass}>Structure / default</span><select className={inputClass} value={draft?.fee_structure_id || ""} onChange={(event) => {
                                const structure = categoryStructures.find((item) => item.id === event.target.value);
                                setStudentFeeDrafts((current) => ({
                                  ...current,
                                  [category.id]: {
                                    ...current[category.id],
                                    fee_structure_id: event.target.value,
                                    amount: structure ? String(structure.amount) : current[category.id]?.amount || "",
                                    billing_frequency: structure?.billing_frequency || current[category.id]?.billing_frequency || "one_time",
                                  },
                                }));
                              }}><option value="">Custom fee only</option>{categoryStructures.map((structure) => <option key={structure.id} value={structure.id}>{structure.title} · {formatMoney(structure.amount)}</option>)}</select></label>
                              <label><span className={labelClass}>Custom Fee (PKR)</span><input className={inputClass} type="number" min="0.01" step="0.01" value={draft?.amount || ""} onChange={(event) => setStudentFeeDrafts((current) => ({ ...current, [category.id]: { ...current[category.id], amount: event.target.value } }))} placeholder="Enter custom fee" /></label>
                            </article>;
                          })}
                          <label className="block"><span className={labelClass}>Remarks (optional)</span><input className={inputClass} value={assignmentRemarks} onChange={(event) => setAssignmentRemarks(event.target.value)} maxLength={500} placeholder="Remarks for these student fee assignments" /></label>
                          <div className="flex justify-end"><button type="submit" className={primaryButton} disabled={busy || !canManage}><Check size={16} /> Save Student Fees</button></div>
                        </div> : <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Select a student from the list to display all active fee categories.</p>}
                      </section>
                    </div>
                  </>}
                </form>}
                <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Student", "Class", "Category / structure", "Billing", "Assigned amount", "Status", "Actions"].map((heading) => <th key={heading} className="px-3 py-3 font-bold">{heading}</th>)}</tr></thead><tbody>
                  {data.assignments.map((assignment) => {
                    const structure = data.structures.find((item) => item.id === assignment.fee_structure_id);
                    return <tr key={assignment.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-3 font-semibold">{assignment.student_name}<p className="text-xs text-slate-500">{assignment.student_code}</p></td>
                      <td className="px-3 py-3">{assignment.class_name || "—"}</td>
                      <td className="px-3 py-3">{assignment.category_name}<p className="text-xs text-slate-500">{assignment.structure_title || "Custom category fee"}</p></td>
                      <td className="px-3 py-3 capitalize">{assignment.billing_frequency.replace("_", " ")}</td>
                      <td className="px-3 py-3"><div className="flex items-center gap-2"><input aria-label={`Amount for ${assignment.student_name} ${assignment.category_name}`} className="w-32 rounded-lg border border-slate-200 px-2 py-1.5" type="number" min="0.01" step="0.01" placeholder={String(structure?.amount || "0.00")} value={assignmentAmounts[assignment.id] ?? (assignment.custom_amount === null ? "" : String(assignment.custom_amount))} onChange={(event) => setAssignmentAmounts((current) => ({ ...current, [assignment.id]: event.target.value }))} /><button type="button" className="text-xs font-bold text-blue-900 underline" disabled={busy || !canManage} onClick={() => updateAssignmentAmount(assignment)}>Save</button></div></td>
                      <td className="px-3 py-3">{assignment.is_active ? "Active" : "Inactive"}</td>
                      <td className="px-3 py-3"><div className="flex gap-2"><button type="button" className={secondaryButton} disabled={busy || !canManage} onClick={() => toggleAssignment(assignment)}>{assignment.is_active ? "Deactivate" : "Activate"}</button><button type="button" className="rounded-lg border border-red-100 p-2 text-red-700" aria-label={`Remove ${assignment.category_name} assignment`} disabled={busy || !canManage} onClick={() => removeAssignment(assignment)}><Trash2 size={15} /></button></div></td>
                    </tr>;
                  })}
                </tbody></table>{!data.assignments.length && <p className="py-8 text-center text-sm text-slate-500">No student fee assignments yet.</p>}</div>
              </section>
              </div>
            )}

            {tab === "generate" && <section className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-6 flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-3 text-blue-900"><FileText size={22} /></div><div><h2 className="text-xl font-extrabold text-[#08234A]">Generate fee invoices</h2><p className="mt-1 text-sm text-slate-500">Issue one invoice or generate a batch for an active class. Duplicate student/category/period invoices are skipped.</p></div></div>
              <form onSubmit={generateInvoices} className="grid gap-4 sm:grid-cols-2">
                <label><span className={labelClass}>Generate for</span><select className={inputClass} value={generationMode} onChange={(event) => setGenerationMode(event.target.value as "student" | "class")}><option value="student">One student</option><option value="class">Entire class / group</option></select></label>
                {generationMode === "student" ? <label><span className={labelClass}>Student</span><select className={inputClass} value={generationStudent} onChange={(event) => setGenerationStudent(event.target.value)} required><option value="">Select student</option>{data.students.map((student) => <option key={`${student.id}-${student.class_id}`} value={student.id}>{student.name} · {student.student_code} · {student.class_name}</option>)}</select></label> : <label><span className={labelClass}>Class / group</span><select className={inputClass} value={generationClass} onChange={(event) => setGenerationClass(event.target.value)} required><option value="">Select class</option>{data.classes.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}</select></label>}
                <label><span className={labelClass}>Fee category</span><select className={inputClass} value={generationCategory} onChange={(event) => { setGenerationCategory(event.target.value); setGenerationStructure(""); }} required><option value="">Select category</option>{data.categories.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label><span className={labelClass}>Fee structure (optional)</span><select className={inputClass} value={generationStructure} onChange={(event) => changeStructureForGeneration(event.target.value)}><option value="">Custom amount</option>{activeStructures.filter((item) => !generationCategory || item.category_id === generationCategory).map((item) => <option key={item.id} value={item.id}>{item.title} · {item.class_name} · {formatMoney(item.amount)}</option>)}</select></label>
                <label><span className={labelClass}>Amount (PKR)</span><input className={inputClass} type="number" min="0.01" step="0.01" value={generationAmount} onChange={(event) => setGenerationAmount(event.target.value)} required disabled={Boolean(generationStructure)} /></label>
                <label><span className={labelClass}>Billing period</span><input className={inputClass} value={billingPeriod} onChange={(event) => setBillingPeriod(event.target.value)} maxLength={80} required placeholder="e.g. December 2026" /></label>
                <label><span className={labelClass}>Billing month (optional)</span><input className={inputClass} type="month" value={billingMonth} onChange={(event) => setBillingMonth(event.target.value)} /></label>
                <label><span className={labelClass}>Issue date</span><input className={inputClass} type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} required /></label>
                <label><span className={labelClass}>Due date</span><input className={inputClass} type="date" min={issueDate} value={dueDate} onChange={(event) => setDueDate(event.target.value)} required /></label>
                <label className="sm:col-span-2"><span className={labelClass}>Remarks (optional)</span><textarea className={inputClass} rows={2} value={generationRemarks} onChange={(event) => setGenerationRemarks(event.target.value)} maxLength={500} /></label>
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2"><p className="text-xs text-slate-500">Invoice numbers are assigned automatically by Supabase.</p><button className={primaryButton} type="submit" disabled={!canManage || busy}><Plus size={16} /> Generate invoice(s)</button></div>
              </form>
            </section>}

            {tab === "collect" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-extrabold text-[#08234A]">Find an invoice</h2><p className="mt-1 text-sm text-slate-500">Search by student name, student code, category, or invoice number.</p></div><label className="relative w-full sm:max-w-md"><span className="sr-only">Search invoices</span><Search className="absolute left-3 top-3 text-slate-400" size={17} /><input className={`${inputClass} pl-10`} value={invoiceSearch} onChange={(event) => setInvoiceSearch(event.target.value)} placeholder="Student, code, or TCSS-INV-…" /></label></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Invoice / Student", "Category / Period", "Total", "Paid", "Balance", "Due", "Status", "Actions"].map((item) => <th key={item} className="px-3 py-3 font-bold">{item}</th>)}</tr></thead><tbody>
                {filteredInvoices.map((invoice) => <tr key={invoice.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3"><p className="font-bold text-[#08234A]">{invoice.invoice_number}</p><p className="mt-0.5">{invoice.student_name} <span className="text-slate-400">· {invoice.student_code}</span></p></td><td className="px-3 py-3">{invoice.category_name}<p className="mt-0.5 text-xs text-slate-500">{invoice.billing_period}</p></td><td className="px-3 py-3">{formatMoney(invoice.total_amount)}</td><td className="px-3 py-3">{formatMoney(invoice.paid_amount)}</td><td className="px-3 py-3 font-bold text-red-700">{formatMoney(invoice.balance_due)}</td><td className="px-3 py-3">{formatDate(invoice.due_date)}</td><td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${invoice.status === "paid" ? "bg-emerald-50 text-emerald-700" : invoice.status === "partial" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>{invoice.status}</span></td><td className="px-3 py-3"><div className="flex gap-1.5"><button type="button" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" title="Print invoice" onClick={() => setPrintDocument({ kind: "invoice", data: invoice })}><Printer size={16} /></button>{Number(invoice.balance_due) > 0 && canManage && <button type="button" className="rounded-lg bg-[#08234A] px-3 py-2 text-xs font-bold text-white hover:bg-blue-900" onClick={() => beginCollection(invoice)}>Collect</button>}{canManage && <button type="button" className="rounded-lg border border-red-100 p-2 text-red-600 hover:bg-red-50" title="Delete invoice" onClick={() => { setDeleting(invoice); setDeletionReason(""); }}><Trash2 size={16} /></button>}</div></td></tr>)}
              </tbody></table>{!filteredInvoices.length && <p className="py-10 text-center text-sm text-slate-500">No matching invoices.</p>}</div>
            </section>}

            {tab === "quick" && <div className="space-y-5">
              <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.72fr)_minmax(0,2fr)]">
                <section className="rounded-2xl bg-[#08234A] p-5 text-white shadow-sm">
                  <h2 className="mb-3 text-lg font-extrabold">Student Profile</h2>
                  <label><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-blue-100">Search student or family</span><input className="w-full rounded-xl border border-white/30 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:ring-4 focus:ring-blue-200/30" value={quickSearch} onChange={(event) => setQuickSearch(event.target.value)} placeholder="Search by Student Name, Student ID / Code, or Family ID" /></label>
                  {(quickSearch.trim() || selectedQuickStudent?.family_id) && <div className="mt-2 max-h-44 overflow-y-auto rounded-xl bg-white p-1 text-slate-800">
                    {(quickSearch.trim()
                      ? quickStudentOptions
                      : data.students.filter((student) => student.family_id === selectedQuickStudent?.family_id)
                    ).slice(0, 8).map((student) => <button key={student.id} type="button" className={`block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-blue-50 ${student.id === quickStudentId ? "bg-blue-50 font-bold text-[#08234A]" : ""}`} onClick={() => {
                      setQuickStudentId(student.id);
                      setQuickSearch("");
                      setQuickSelectedInvoices([]);
                      setQuickSelectedFees([]);
                    }}>{student.name} · {student.student_code} · {student.class_name}</button>)}
                    {!quickStudentOptions.length && quickSearch.trim() && <p className="px-3 py-2 text-sm text-slate-500">No matching students.</p>}
                  </div>}
                  {selectedQuickStudent ? <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white p-3 text-center text-[#08234A]">
                      <div className="mx-auto flex h-24 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                        {selectedQuickStudent.photo_url
                          ? <div role="img" aria-label={`${selectedQuickStudent.name} photo`} className="h-full w-full bg-cover bg-center" style={{ backgroundImage: `url("${selectedQuickStudent.photo_url}")` }} />
                          : <UserRound size={42} className="text-slate-400" />}
                      </div>
                      <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Student Pic</p>
                      <p className="text-sm font-extrabold">{selectedQuickStudent.student_code || "—"}</p>
                      <p className="text-[11px] text-slate-500">Student ID</p>
                    </div>
                    <div className="rounded-xl bg-white p-3 text-center text-[#08234A]">
                      <div className="mx-auto flex h-24 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                        {selectedQuickStudent.family_photo_url
                          ? <div role="img" aria-label="Family photo" className="h-full w-full bg-cover bg-center" style={{ backgroundImage: `url("${selectedQuickStudent.family_photo_url}")` }} />
                          : <Users size={42} className="text-slate-400" />}
                      </div>
                      <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Family Pic</p>
                      <p className="text-sm font-extrabold">{selectedQuickStudent.family_code || selectedQuickStudent.family_id || "—"}</p>
                      <p className="text-[11px] text-slate-500">Family ID</p>
                    </div>
                    <div className="col-span-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3"><p className="text-lg font-extrabold">{selectedQuickStudent.name}</p><p className="mt-1 text-sm text-blue-100">{selectedQuickStudent.class_name} · {selectedQuickStudent.student_code}</p></div>
                  </div> : <div className="mt-5 rounded-xl border border-dashed border-white/30 px-4 py-8 text-center text-sm text-blue-100">Search and select a student to open their fee workspace.</div>}
                </section>

                <div className="grid min-w-0 items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                  <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-3"><h2 className="font-extrabold text-[#08234A]">Assigned / Available Fee Records</h2><p className="text-xs text-slate-500">Active student assignments and class structures.</p></div>
                    <div className="min-h-36 flex-1 space-y-2">
                      {quickFeeCandidates.map((candidate) => {
                        const period = quickPeriods[candidate.key] || localDate().slice(0, 7);
                        return <article key={candidate.key} className="rounded-xl border border-slate-100 p-3">
                          <div className="flex items-start gap-2"><input aria-label={`Select ${candidate.category_name}`} type="checkbox" className="mt-1 h-4 w-4 accent-blue-900" checked={quickSelectedFees.includes(candidate.key)} onChange={(event) => setQuickSelectedFees((current) => event.target.checked ? [...current, candidate.key] : current.filter((key) => key !== candidate.key))} /><div className="min-w-0 flex-1"><p className="font-bold text-[#08234A]">{candidate.title}</p><p className="text-xs text-slate-500">{candidate.category_name} · {candidate.billing_frequency.replace("_", " ")}</p></div></div>
                          <div className="mt-2 grid grid-cols-2 gap-2"><label><span className="text-[10px] font-bold uppercase text-slate-500">Amount</span><input className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" type="number" min="0.01" step="0.01" value={quickAmounts[candidate.key] ?? String(candidate.amount)} onChange={(event) => setQuickAmounts((current) => ({ ...current, [candidate.key]: event.target.value }))} /></label><label><span className="text-[10px] font-bold uppercase text-slate-500">Month / period</span><input className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" type="month" value={period} onChange={(event) => setQuickPeriods((current) => ({ ...current, [candidate.key]: event.target.value }))} /></label></div>
                        </article>;
                      })}
                      {!quickFeeCandidates.length && <p className="py-8 text-center text-sm text-slate-500">{selectedQuickStudent ? "No active assigned fees or class structures." : "Select a student first."}</p>}
                    </div>
                    {selectedQuickStudent && <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      <div className="grid grid-cols-2 gap-2"><label><span className="text-[10px] font-bold uppercase text-slate-500">Issue date</span><input className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" type="date" value={quickIssueDate} onChange={(event) => setQuickIssueDate(event.target.value)} /></label><label><span className="text-[10px] font-bold uppercase text-slate-500">Due date</span><input className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" type="date" min={quickIssueDate} value={quickDueDate} onChange={(event) => setQuickDueDate(event.target.value)} /></label></div>
                      <button type="button" className={`${primaryButton} w-full`} disabled={!canManage || busy || !quickSelectedFees.length} onClick={createQuickInvoices}><Plus size={16} /> Fee Create</button>
                    </div>}
                  </section>
                  <div className="hidden items-center justify-center text-[#08234A] lg:flex" aria-hidden="true"><ArrowRight size={34} strokeWidth={2.5} /></div>
                  <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-3"><h2 className="font-extrabold text-[#08234A]">Created / Pending Invoices</h2><p className="text-xs text-slate-500">Unpaid and partial balances for the selected student.</p></div>
                    <div className="min-h-36 flex-1 space-y-2">
                      {quickOpenInvoices.map((invoice) => <label key={invoice.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-100 p-3 text-sm">
                        <input type="checkbox" className="mt-1 h-4 w-4 accent-blue-900" checked={quickSelectedInvoices.includes(invoice.id)} onChange={(event) => setQuickSelectedInvoices((current) => event.target.checked ? [...current, invoice.id] : current.filter((id) => id !== invoice.id))} />
                        <span className="min-w-0 flex-1"><span className="flex flex-wrap justify-between gap-1"><b className="text-[#08234A]">{invoice.invoice_number}</b><b>{formatMoney(invoice.balance_due)}</b></span><span className="mt-1 block text-xs text-slate-600">{invoice.category_name} · {invoice.billing_month?.slice(0, 7) || invoice.billing_period}</span><span className="mt-1 block text-[11px] text-slate-500">Total {formatMoney(invoice.total_amount)} · Paid {formatMoney(invoice.paid_amount)} · {invoice.status}</span></span>
                      </label>)}
                      {!quickOpenInvoices.length && <p className="py-5 text-center text-sm text-slate-500">{selectedQuickStudent ? "No unpaid or partial invoices." : "Select a student first."}</p>}
                      {quickPaidInvoices.length > 0 && <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-xs font-bold text-slate-600">Paid invoices · undo accidental payment ({quickPaidInvoices.length})</summary><div className="mt-2 space-y-2">{quickPaidInvoices.map((invoice) => <label key={invoice.id} className="flex items-start gap-2 rounded-lg bg-slate-50 p-2 text-xs"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-900" checked={quickSelectedInvoices.includes(invoice.id)} onChange={(event) => setQuickSelectedInvoices((current) => event.target.checked ? [...current, invoice.id] : current.filter((id) => id !== invoice.id))} /><span><b>{invoice.invoice_number}</b> · {invoice.category_name} · {formatMoney(invoice.total_amount)}</span></label>)}</div></details>}
                    </div>
                    {selectedQuickStudent && <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      <div className="grid grid-cols-2 gap-2"><label><span className="text-[10px] font-bold uppercase text-slate-500">Payment method</span><select className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)}>{paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}</select></label><label><span className="text-[10px] font-bold uppercase text-slate-500">Payment date</span><input className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></label></div>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" className={`${primaryButton} col-span-2`} disabled={!canManage || busy || !selectedQuickInvoices.some((invoice) => Number(invoice.balance_due) > 0)} onClick={quickFullPayment}>Paid Fee</button>
                        <button type="button" className={secondaryButton} disabled={!canManage || busy || selectedQuickInvoices.filter((invoice) => Number(invoice.balance_due) > 0).length !== 1} onClick={() => {
                          const invoice = selectedQuickInvoices.find((item) => Number(item.balance_due) > 0);
                          if (invoice) beginCollection(invoice);
                        }}>Partial Payment</button>
                        <button type="button" className={secondaryButton} disabled={!canManage || busy || !selectedQuickInvoices.some((invoice) => Number(invoice.paid_amount) === 0 && Number(invoice.balance_due) > 0)} onClick={deleteQuickInvoices}>Delete Fee</button>
                        <button type="button" className={secondaryButton} disabled={!quickHistory.length} onClick={printQuickReceipt}><Printer size={15} /> Print Receipt</button>
                        <button type="button" className={secondaryButton} disabled={!canManage || busy || !selectedQuickInvoices.some((invoice) => invoice.status === "paid")} onClick={undoQuickPayments}>Unpaid Fee</button>
                        <button type="button" className={secondaryButton} disabled={!canManage || busy || selectedQuickInvoices.filter((invoice) => invoice.status === "unpaid").length !== 1} onClick={() => {
                          const invoice = selectedQuickInvoices.find((item) => item.status === "unpaid");
                          if (invoice) startInvoiceEdit(invoice);
                        }}>Edit Fee</button>
                      </div>
                    </div>}
                  </section>
                </div>
              </div>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold text-[#08234A]">History</h2><p className="mt-1 text-sm text-slate-500">{selectedQuickStudent ? `Payment history for ${selectedQuickStudent.name}` : "Select a student to view payment history."}</p></div><button type="button" className={secondaryButton} disabled={!selectedQuickStudent} onClick={() => selectedQuickStudent && setPrintDocument({ kind: "student-history", data: { student: selectedQuickStudent, payments: quickHistory } })}><Printer size={16} /> Print List</button></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Student ID", "Student Name", "Category", "Date", "Month", "Receipt #", "Amount", "Actions"].map((heading) => <th key={heading} className="px-3 py-3 font-bold">{heading}</th>)}</tr></thead><tbody>
                  {quickHistory.map((payment) => <tr key={payment.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3">{payment.student_code}</td><td className="px-3 py-3">{payment.student_name}</td><td className="px-3 py-3">{payment.category_name}</td><td className="px-3 py-3">{formatDate(payment.payment_date)}</td><td className="px-3 py-3">{payment.billing_month?.slice(0, 7) || payment.billing_period || "—"}</td><td className="px-3 py-3 font-bold text-[#08234A]">{payment.receipt_number}</td><td className="px-3 py-3 font-bold">{formatMoney(payment.amount_paid)}</td><td className="px-3 py-3"><div className="flex gap-1.5"><button type="button" className={secondaryButton} onClick={() => setPrintDocument({ kind: "receipt", data: payment })}>View</button>{canManage && <><button type="button" className={secondaryButton} onClick={() => startPaymentEdit(payment)}>Edit</button><button type="button" className="rounded-lg border border-red-100 p-2 text-red-700" aria-label={`Delete receipt ${payment.receipt_number}`} onClick={() => setDeletingPayment(payment)}><Trash2 size={15} /></button></>}</div></td></tr>)}
                </tbody></table>{selectedQuickStudent && !quickHistory.length && <p className="py-8 text-center text-sm text-slate-500">No payment history for this student.</p>}</div>
              </section>
            </div>}

            {tab === "defaulters" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-extrabold text-[#08234A]">Category-wise defaulters</h2><p className="mt-1 text-sm text-slate-500">Invoices with an outstanding balance, filterable by fee category.</p></div><div className="fee-print-hide flex flex-wrap gap-2"><select className={`${inputClass} min-w-48`} value={defaulterCategoryFilter} onChange={(event) => setDefaulterCategoryFilter(event.target.value)}><option value="">All categories</option>{data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className={secondaryButton} onClick={() => setPrintDocument({ kind: "defaulters", data: defaulters })}><Printer size={16} /> Print list</button></div></div>
              <div className="mb-4 grid gap-3 sm:grid-cols-3"><Metric label="Defaulters" value={defaulters.length.toString()} /><Metric label="Total paid" value={formatMoney(defaulterPaid)} /><Metric label="Balance due" value={formatMoney(defaulterTotal)} /></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Category", "Student", "Invoice / Period", "Total", "Paid", "Remaining", "Due date", ""].map((item, index) => <th key={`${item}-${index}`} className="px-3 py-3 font-bold">{item}</th>)}</tr></thead><tbody>
                {defaulters.map((invoice) => <tr key={invoice.id} className="border-b border-slate-100"><td className="px-3 py-3">{invoice.category_name}</td><td className="px-3 py-3 font-semibold">{invoice.student_name}<p className="text-xs text-slate-500">{invoice.student_code}</p></td><td className="px-3 py-3">{invoice.invoice_number}<p className="text-xs text-slate-500">{invoice.billing_period}</p></td><td className="px-3 py-3">{formatMoney(invoice.total_amount)}</td><td className="px-3 py-3">{formatMoney(invoice.paid_amount)}</td><td className="px-3 py-3 font-extrabold text-red-700">{formatMoney(invoice.balance_due)}</td><td className="px-3 py-3">{formatDate(invoice.due_date)}</td><td className="px-3 py-3"><div className="flex gap-2">{canManage && <button type="button" className={primaryButton} onClick={() => { setTab("collect"); beginCollection(invoice); }}>Collect</button>}<button type="button" className="rounded-lg border border-slate-200 p-2" onClick={() => setPrintDocument({ kind: "invoice", data: invoice })} title="Print invoice"><Printer size={15} /></button></div></td></tr>)}
              </tbody></table>{!defaulters.length && <p className="py-9 text-center text-sm text-slate-500">No outstanding invoices for this category.</p>}</div>
            </section>}

            {tab === "paid" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-extrabold text-[#08234A]">Fee paid list</h2><p className="mt-1 text-sm text-slate-500">Search payments, filter by category, and print the filtered list.</p></div><div className="fee-print-hide flex w-full flex-wrap gap-2 sm:w-auto"><label className="relative min-w-56 flex-1"><span className="sr-only">Search payments</span><Search className="absolute left-3 top-3 text-slate-400" size={17} /><input className={`${inputClass} pl-10`} value={paymentSearch} onChange={(event) => setPaymentSearch(event.target.value)} placeholder="Student, receipt, invoice…" /></label><select className={`${inputClass} min-w-44`} value={paidCategoryFilter} onChange={(event) => setPaidCategoryFilter(event.target.value)}><option value="">All categories</option>{data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className={secondaryButton} onClick={() => setPrintDocument({ kind: "paid", data: filteredPayments })}><Printer size={16} /> Print</button></div></div>
              <div className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-sm font-bold text-blue-950">Filtered collection: {formatMoney(filteredPayments.reduce((sum, item) => sum + Number(item.amount_paid), 0))}</div>
              <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Receipt", "Student", "Invoice", "Category", "Payment date", "Method", "Amount", "Print"].map((item) => <th key={item} className="px-3 py-3 font-bold">{item}</th>)}</tr></thead><tbody>
                {filteredPayments.map((payment) => <tr key={payment.id} className="border-b border-slate-100"><td className="px-3 py-3 font-bold text-[#08234A]">{payment.receipt_number}</td><td className="px-3 py-3">{payment.student_name}<p className="text-xs text-slate-500">{payment.student_code}</p></td><td className="px-3 py-3">{payment.invoice_number || "—"}</td><td className="px-3 py-3">{payment.category_name}</td><td className="px-3 py-3">{formatDate(payment.payment_date)}</td><td className="px-3 py-3 capitalize">{payment.payment_method.replace("_", " ")}</td><td className="px-3 py-3 font-bold">{formatMoney(payment.amount_paid)}</td><td className="px-3 py-3"><button type="button" className="rounded-lg border border-slate-200 p-2" title="Print receipt" onClick={() => setPrintDocument({ kind: "receipt", data: payment })}><Printer size={15} /></button></td></tr>)}
              </tbody></table>{!filteredPayments.length && <p className="py-9 text-center text-sm text-slate-500">No payment records match these filters.</p>}</div>
            </section>}

            {tab === "reports" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-extrabold text-[#08234A]">Collection reports</h2><p className="mt-1 text-sm text-slate-500">Daily, monthly, and yearly payment totals by fee category and payment method.</p></div><button type="button" className={`${secondaryButton} fee-print-hide`} onClick={() => setPrintDocument({ kind: "report", data: { title: `${reportKind} Collection Report · ${reportValue}`, payments: reportPayments } })}><Printer size={16} /> Print report</button></div>
              <div className="fee-print-hide mb-6 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-4">
                <label><span className={labelClass}>Report period</span><select className={inputClass} value={reportKind} onChange={(event) => { const kind = event.target.value as typeof reportKind; setReportKind(kind); setReportValue(kind === "daily" ? localDate() : kind === "monthly" ? localDate().slice(0, 7) : localDate().slice(0, 4)); }}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
                <label><span className={labelClass}>{reportKind === "daily" ? "Date" : reportKind === "monthly" ? "Month" : "Year"}</span><input className={inputClass} type={reportKind === "daily" ? "date" : reportKind === "monthly" ? "month" : "number"} min={reportKind === "yearly" ? "2000" : undefined} max={reportKind === "yearly" ? "2100" : undefined} value={reportValue} onChange={(event) => setReportValue(event.target.value)} /></label>
                <label><span className={labelClass}>Category</span><select className={inputClass} value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}><option value="">All categories</option>{data.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label><span className={labelClass}>Payment method</span><select className={inputClass} value={reportMethod} onChange={(event) => setReportMethod(event.target.value)}><option value="">All methods</option>{paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}</select></label>
              </div>
              <div className="mb-6 grid gap-3 sm:grid-cols-3"><Metric label="Total collection" value={formatMoney(reportTotal)} /><Metric label="Payments" value={reportPayments.length.toString()} /><Metric label="Period" value={reportValue || "—"} /></div>
              <div className="grid gap-5 md:grid-cols-2"><ReportBreakdown title="By fee category" rows={reportByCategory} /><ReportBreakdown title="By payment method" rows={reportByMethod} /></div>
              <div className="mt-6 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500">{["Date", "Receipt", "Student", "Category", "Method", "Amount"].map((item) => <th key={item} className="px-3 py-3 font-bold">{item}</th>)}</tr></thead><tbody>{reportPayments.map((payment) => <tr key={payment.id} className="border-b border-slate-100"><td className="px-3 py-3">{formatDate(payment.payment_date)}</td><td className="px-3 py-3">{payment.receipt_number}</td><td className="px-3 py-3">{payment.student_name}</td><td className="px-3 py-3">{payment.category_name}</td><td className="px-3 py-3 capitalize">{payment.payment_method.replace("_", " ")}</td><td className="px-3 py-3 font-bold">{formatMoney(payment.amount_paid)}</td></tr>)}</tbody></table>{!reportPayments.length && <p className="py-8 text-center text-sm text-slate-500">No collection for the selected period.</p>}</div>
            </section>}

            {tab === "deleted" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-5"><h2 className="text-xl font-extrabold text-[#08234A]">Deleted fee records</h2><p className="mt-1 text-sm text-slate-500">Invoice deletion snapshots, including balances and the recorded reason.</p></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">{["Invoice", "Student", "Category / Period", "Total", "Paid", "Remaining", "Status", "Reason", "Deleted at"].map((item) => <th key={item} className="px-3 py-3 font-bold">{item}</th>)}</tr></thead><tbody>
                {data.deleted_records.map((record) => <tr key={record.id} className="border-b border-slate-100"><td className="px-3 py-3 font-bold text-[#08234A]">{record.invoice_number}</td><td className="px-3 py-3">{record.student_name}<p className="text-xs text-slate-500">{record.student_code}</p></td><td className="px-3 py-3">{record.category_name}<p className="text-xs text-slate-500">{record.billing_period}</p></td><td className="px-3 py-3">{formatMoney(record.total_amount)}</td><td className="px-3 py-3">{formatMoney(record.paid_amount)}</td><td className="px-3 py-3">{formatMoney(record.balance_due)}</td><td className="px-3 py-3 capitalize">{record.status_at_deletion}</td><td className="max-w-48 whitespace-normal px-3 py-3">{record.deletion_reason || "—"}</td><td className="px-3 py-3">{formatTimestamp(record.deleted_at)}</td></tr>)}
              </tbody></table>{!data.deleted_records.length && <p className="py-9 text-center text-sm text-slate-500">No deleted invoices are recorded.</p>}</div>
            </section>}
          </>
        )}
      </div>

      {collecting && <Dialog title="Collect payment" onClose={() => setCollecting(null)}>
        <div className="mb-4 rounded-xl bg-blue-50 p-4 text-sm"><p className="font-bold text-[#08234A]">{collecting.invoice_number} · {collecting.student_name}</p><p className="mt-1 text-slate-600">Balance remaining: <b>{formatMoney(collecting.balance_due)}</b></p><button type="button" className="mt-2 text-xs font-bold text-blue-900 underline" onClick={() => setPaymentAmount(Number(collecting.balance_due).toFixed(2))}>Fill full remaining balance</button></div>
        <form onSubmit={collectPayment} className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Amount paid (PKR)</span><input className={inputClass} type="number" min="0.01" max={Number(collecting.balance_due)} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required /></label>
          <label><span className={labelClass}>Payment method</span><select className={inputClass} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)}>{paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}</select></label>
          <label><span className={labelClass}>Payment date</span><input className={inputClass} type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
          <label><span className={labelClass}>Transaction reference</span><input className={inputClass} value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} maxLength={120} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Remarks (optional)</span><input className={inputClass} value={paymentRemarks} onChange={(event) => setPaymentRemarks(event.target.value)} maxLength={500} /></label>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><button type="button" className={secondaryButton} onClick={() => setCollecting(null)}>Cancel</button><button type="submit" className={primaryButton} disabled={busy || !canManage}><Banknote size={16} /> Record payment</button></div>
        </form>
      </Dialog>}

      {deleting && <Dialog title="Delete invoice" onClose={() => setDeleting(null)}>
        <p className="mb-4 text-sm text-slate-600">Deleting {quickDeleteIds.length > 1 ? `${quickDeleteIds.length} invoices, including ` : ""}<b>{deleting.invoice_number}</b> for {deleting.student_name} creates permanent entries in Deleted Fee Records. Only invoices without payments can be deleted.</p>
        <form onSubmit={deleteInvoice} className="grid gap-4"><label><span className={labelClass}>Deletion reason (optional)</span><textarea className={inputClass} rows={3} maxLength={500} value={deletionReason} onChange={(event) => setDeletionReason(event.target.value)} placeholder="Why is this invoice being deleted?" /></label><div className="flex justify-end gap-2"><button type="button" className={secondaryButton} onClick={() => setDeleting(null)}>Cancel</button><button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800" disabled={busy}><Trash2 size={16} /> Delete invoice</button></div></form>
      </Dialog>}

      {editingInvoice && <Dialog title={`Edit invoice · ${editingInvoice.invoice_number}`} onClose={() => setEditingInvoice(null)}>
        <form onSubmit={updateInvoice} className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Amount before discount (PKR)</span><input className={inputClass} type="number" min="0.01" step="0.01" value={editInvoiceAmount} onChange={(event) => setEditInvoiceAmount(event.target.value)} required /></label>
          <label><span className={labelClass}>Discount (PKR)</span><input className={inputClass} type="number" min="0" step="0.01" value={editInvoiceDiscount} onChange={(event) => setEditInvoiceDiscount(event.target.value)} required /></label>
          <label><span className={labelClass}>Due date</span><input className={inputClass} type="date" min={editingInvoice.issue_date} value={editInvoiceDueDate} onChange={(event) => setEditInvoiceDueDate(event.target.value)} required /></label>
          <label><span className={labelClass}>Billing month</span><input className={inputClass} type="month" value={editInvoiceMonth} onChange={(event) => setEditInvoiceMonth(event.target.value)} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Billing period</span><input className={inputClass} value={editInvoicePeriod} onChange={(event) => setEditInvoicePeriod(event.target.value)} maxLength={80} required /></label>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><button type="button" className={secondaryButton} onClick={() => setEditingInvoice(null)}>Cancel</button><button type="submit" className={primaryButton} disabled={busy || !canManage}>Save invoice</button></div>
        </form>
      </Dialog>}

      {editingPayment && <Dialog title={`Edit payment · ${editingPayment.receipt_number}`} onClose={() => setEditingPayment(null)}>
        <form onSubmit={updatePayment} className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Amount (PKR)</span><input className={inputClass} type="number" min="0.01" step="0.01" value={editPaymentAmount} onChange={(event) => setEditPaymentAmount(event.target.value)} required /></label>
          <label><span className={labelClass}>Payment method</span><select className={inputClass} value={editPaymentMethod} onChange={(event) => setEditPaymentMethod(event.target.value as typeof editPaymentMethod)}>{paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}</select></label>
          <label><span className={labelClass}>Payment date</span><input className={inputClass} type="date" value={editPaymentDate} onChange={(event) => setEditPaymentDate(event.target.value)} required /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Remarks</span><textarea className={inputClass} rows={2} maxLength={500} value={editPaymentRemarks} onChange={(event) => setEditPaymentRemarks(event.target.value)} /></label>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><button type="button" className={secondaryButton} onClick={() => setEditingPayment(null)}>Cancel</button><button type="submit" className={primaryButton} disabled={busy || !canManage}>Save payment</button></div>
        </form>
      </Dialog>}

      {deletingPayment && <Dialog title="Delete payment record" onClose={() => setDeletingPayment(null)}>
        <p className="mb-5 text-sm text-slate-600">Delete receipt <b>{deletingPayment.receipt_number}</b>? The linked invoice balance and status will be recalculated automatically.</p>
        <div className="flex justify-end gap-2"><button type="button" className={secondaryButton} onClick={() => setDeletingPayment(null)}>Cancel</button><button type="button" className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800" disabled={busy} onClick={deletePayment}><Trash2 size={16} /> Delete payment</button></div>
      </Dialog>}

      {printDocument && <Dialog title="Print preview" onClose={() => setPrintDocument(null)} wide>
        <div className="fee-print-hide mb-4 flex justify-end"><button type="button" className={primaryButton} onClick={() => window.print()}><Printer size={16} /> Print</button></div>
        <div id="fee-print-root" className="border border-slate-200 bg-white p-6 text-slate-900 sm:p-9"><PrintContent document={printDocument} /></div>
      </Dialog>}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-100 bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xl font-extrabold text-[#08234A]">{value}</p></div>;
}

function ReportBreakdown({ title, rows }: { title: string; rows: [string, number][] }) {
  return <section className="rounded-xl border border-slate-200 p-4"><h3 className="mb-3 font-extrabold text-[#08234A]">{title}</h3>{rows.length ? <div className="space-y-2">{rows.map(([name, amount]) => <div key={name} className="flex justify-between gap-3 border-b border-slate-100 pb-2 text-sm last:border-0"><span className="capitalize text-slate-600">{name}</span><b>{formatMoney(amount)}</b></div>)}</div> : <p className="text-sm text-slate-500">No collection to summarize.</p>}</section>;
}

function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return <div className="fee-dialog-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={title} className={`fee-dialog-content my-auto w-full rounded-2xl bg-white p-5 shadow-2xl sm:p-6 ${wide ? "max-w-4xl" : "max-w-xl"}`}>
      <div className="fee-print-hide mb-5 flex items-center justify-between"><h2 className="text-xl font-extrabold text-[#08234A]">{title}</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={19} /></button></div>
      {children}
    </section>
  </div>;
}

function PrintContent({ document }: { document: PrintDocument }) {
  if (document.kind === "invoice") {
    const invoice = document.data;
    return <><PrintHeader title="Fee Invoice" number={invoice.invoice_number} date={formatDate(invoice.issue_date)} /><PrintStudent student={invoice.student_name} code={invoice.student_code} category={invoice.category_name} period={invoice.billing_period} /><table className="mt-8 w-full text-left text-sm"><tbody><PrintRow label="Subtotal" value={formatMoney(invoice.subtotal)} /><PrintRow label="Discount" value={formatMoney(invoice.discount_amount)} /><PrintRow label="Total amount" value={formatMoney(invoice.total_amount)} /><PrintRow label="Paid" value={formatMoney(invoice.paid_amount)} /><PrintRow label="Balance due" value={formatMoney(invoice.balance_due)} /><PrintRow label="Due date" value={formatDate(invoice.due_date)} /></tbody></table>{invoice.remarks && <p className="mt-5 text-sm text-slate-600">Remarks: {invoice.remarks}</p>}</>;
  }
  if (document.kind === "receipt") {
    const receipt = document.data;
    return <><PrintHeader title="Payment Receipt" number={receipt.receipt_number} date={formatDate(receipt.payment_date)} /><PrintStudent student={receipt.student_name} code={receipt.student_code} category={receipt.category_name} period={receipt.invoice_number} /><table className="mt-8 w-full text-left text-sm"><tbody><PrintRow label="Amount received" value={formatMoney(receipt.amount_paid)} /><PrintRow label="Payment method" value={receipt.payment_method.replace("_", " ")} /><PrintRow label="Transaction reference" value={receipt.transaction_reference || "—"} /><PrintRow label="Invoice total" value={receipt.total_amount ? formatMoney(receipt.total_amount) : "—"} /><PrintRow label="Balance remaining" value={receipt.balance_due !== undefined ? formatMoney(receipt.balance_due) : "—"} /><PrintRow label="Payment date" value={formatDate(receipt.payment_date)} /></tbody></table><p className="mt-10 border-t border-slate-200 pt-4 text-center text-xs text-slate-500">Thank you. This is a computer-generated receipt.</p></>;
  }
  if (document.kind === "defaulters") {
    return <><PrintHeader title="Fee Defaulter List" number="" date={formatDate(localDate())} /><PrintTable headings={["Invoice", "Student", "Category", "Total", "Paid", "Balance", "Due"]} rows={document.data.map((item) => [item.invoice_number, `${item.student_name} · ${item.student_code}`, item.category_name, formatMoney(item.total_amount), formatMoney(item.paid_amount), formatMoney(item.balance_due), formatDate(item.due_date)])} /></>;
  }
  if (document.kind === "paid") {
    return <><PrintHeader title="Fee Paid List" number="" date={formatDate(localDate())} /><PrintTable headings={["Receipt", "Student", "Invoice", "Category", "Date", "Method", "Amount"]} rows={document.data.map((item) => [item.receipt_number, `${item.student_name} · ${item.student_code}`, item.invoice_number, item.category_name, formatDate(item.payment_date), item.payment_method.replace("_", " "), formatMoney(item.amount_paid)])} /></>;
  }
  if (document.kind === "student-history") {
    return <>
      <PrintHeader title="Student Payment History" number={document.data.student.student_code} date={formatDate(localDate())} />
      <p className="mt-5 text-sm"><b>Student:</b> {document.data.student.name} · <b>Family ID:</b> {document.data.student.family_code || document.data.student.family_id || "—"}</p>
      <PrintTable headings={["Student ID", "Student Name", "Category", "Date", "Month", "Receipt #", "Amount"]} rows={document.data.payments.map((item) => [
        item.student_code,
        item.student_name,
        item.category_name,
        formatDate(item.payment_date),
        item.billing_month?.slice(0, 7) || item.billing_period || "—",
        item.receipt_number,
        formatMoney(item.amount_paid),
      ])} />
      <p className="mt-4 text-right font-extrabold">Total received: {formatMoney(document.data.payments.reduce((sum, item) => sum + Number(item.amount_paid), 0))}</p>
    </>;
  }
  const categoryTotals = new Map<string, number>();
  const methodTotals = new Map<string, number>();
  for (const payment of document.data.payments) {
    categoryTotals.set(payment.category_name, (categoryTotals.get(payment.category_name) || 0) + Number(payment.amount_paid));
    methodTotals.set(payment.payment_method, (methodTotals.get(payment.payment_method) || 0) + Number(payment.amount_paid));
  }
  return <>
    <PrintHeader title={document.data.title} number="" date={formatDate(localDate())} />
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      <PrintBreakdown title="Collection by category" rows={[...categoryTotals.entries()]} />
      <PrintBreakdown title="Collection by payment method" rows={[...methodTotals.entries()]} />
    </div>
    <PrintTable headings={["Date", "Receipt", "Student", "Category", "Method", "Amount"]} rows={document.data.payments.map((item) => [formatDate(item.payment_date), item.receipt_number, item.student_name, item.category_name, item.payment_method.replace("_", " "), formatMoney(item.amount_paid)])} />
    <p className="mt-4 text-right text-lg font-extrabold">Total: {formatMoney(document.data.payments.reduce((sum, item) => sum + Number(item.amount_paid), 0))}</p>
  </>;
}

function PrintBreakdown({ title, rows }: { title: string; rows: [string, number][] }) {
  return <section className="mb-6"><h2 className="mb-2 font-extrabold text-[#08234A]">{title}</h2><table className="w-full border-collapse text-sm"><tbody>{rows.map(([name, amount]) => <tr key={name} className="border-b border-slate-200"><td className="py-2 capitalize">{name.replace("_", " ")}</td><td className="py-2 text-right font-bold">{formatMoney(amount)}</td></tr>)}{!rows.length && <tr><td className="py-2 text-slate-500">No collection to summarize.</td><td /></tr>}</tbody></table></section>;
}

function PrintHeader({ title, number, date }: { title: string; number: string; date: string }) {
  return <header className="flex items-start justify-between gap-4 border-b-2 border-[#08234A] pb-5"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-900">The Creative Schooling System</p><h1 className="mt-2 text-2xl font-extrabold text-[#08234A]">{title}</h1>{number && <p className="mt-1 text-sm font-bold">{number}</p>}</div><div className="text-right text-sm"><p className="font-semibold">TCSS</p><p className="mt-1 text-slate-500">{date}</p></div></header>;
}

function PrintStudent({ student, code, category, period }: { student: string; code: string; category: string; period: string }) {
  return <div className="mt-5 grid gap-2 text-sm sm:grid-cols-2"><p><span className="text-slate-500">Student:</span> <b>{student}</b></p><p><span className="text-slate-500">Student code:</span> <b>{code || "—"}</b></p><p><span className="text-slate-500">Category:</span> <b>{category}</b></p><p><span className="text-slate-500">Invoice / period:</span> <b>{period}</b></p></div>;
}

function PrintRow({ label, value }: { label: string; value: string }) {
  return <tr className="border-b border-slate-100"><th className="w-1/2 py-3 font-medium text-slate-600">{label}</th><td className="py-3 text-right font-bold capitalize">{value}</td></tr>;
}

function PrintTable({ headings, rows }: { headings: string[]; rows: string[][] }) {
  return <div className="mt-7 overflow-x-auto"><table className="w-full border-collapse text-left text-xs"><thead><tr className="bg-slate-100">{headings.map((item) => <th key={item} className="border border-slate-200 px-2 py-2 font-bold">{item}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="border border-slate-200 px-2 py-2">{cell}</td>)}</tr>)}</tbody></table></div>;
}
