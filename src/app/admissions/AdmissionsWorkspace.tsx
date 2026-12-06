"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Download,
  Eye,
  Filter,
  LoaderCircle,
  PencilLine,
  Plus,
  Printer,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import ModalFrame from "@/components/ModalFrame";

type AdmissionStatus = "enquiry" | "approved" | "admitted" | "reject";

type AdmissionApplication = {
  id: string;
  application_number: string;
  student_name: string;
  father_name: string;
  date_of_birth: string | null;
  age: number | null;
  cnic_number: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  address: string | null;
  status: AdmissionStatus;
  created_at: string;
};

type DirectoryResponse = {
  success: boolean;
  applications: AdmissionApplication[];
  stats: {
    totalApplications: number;
    enquiry: number;
    approved: number;
    admitted: number;
    rejected: number;
  };
  pagination: {
    page: number;
    page_size: number;
    total_records: number;
    total_pages: number;
  };
  error?: string;
  message?: string;
};

type FormState = {
  id?: string;
  student_name: string;
  father_name: string;
  date_of_birth: string;
  cnic_number: string;
  mobile_number: string;
  whatsapp_number: string;
  address: string;
  status: AdmissionStatus;
};

const statusOptions: AdmissionStatus[] = [
  "enquiry",
  "approved",
  "admitted",
  "reject",
];

const statusActionLabels: Record<AdmissionStatus, string> = {
  enquiry: "Enquiry",
  approved: "Approve",
  admitted: "Admit",
  reject: "Reject",
};

const statusDisplayLabels: Record<AdmissionStatus, string> = {
  enquiry: "Enquiry",
  approved: "Approved",
  admitted: "Admitted",
  reject: "Rejected",
};

const printColumnOptions = [
  { value: "application_number", label: "Application #" },
  { value: "student_name", label: "Student Name" },
  { value: "father_name", label: "Father Name" },
  { value: "date_of_birth", label: "Date of Birth" },
  { value: "age", label: "Age" },
  { value: "cnic_number", label: "CNIC #" },
  { value: "mobile_number", label: "Mobile #" },
  { value: "whatsapp_number", label: "WhatsApp #" },
  { value: "address", label: "Address" },
  { value: "status", label: "Status" },
  { value: "created_at", label: "Created Date" },
] as const;

const emptyStats = {
  totalApplications: 0,
  enquiry: 0,
  approved: 0,
  admitted: 0,
  rejected: 0,
};

const emptyForm: FormState = {
  student_name: "",
  father_name: "",
  date_of_birth: "",
  cnic_number: "",
  mobile_number: "",
  whatsapp_number: "",
  address: "",
  status: "enquiry",
};

function calculateAge(dateOfBirth: string | null | undefined) {
  if (!dateOfBirth) {
    return "";
  }

  const birthDate = new Date(`${dateOfBirth}T00:00:00`);

  if (Number.isNaN(birthDate.getTime())) {
    return "";
  }

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age >= 0 ? `${age}` : "";
}

function formatDate(value: string | null | undefined) {
  if (!value) {
    return "—";
  }

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusStyles(status: AdmissionStatus) {
  switch (status) {
    case "enquiry":
      return "border-sky-200 bg-sky-50 text-sky-700";
    case "approved":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "admitted":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "reject":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-50 text-slate-600";
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export default function AdmissionsWorkspace() {
  const [applications, setApplications] = useState<AdmissionApplication[]>([]);
  const [stats, setStats] = useState(emptyStats);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [printScope, setPrintScope] = useState<"all" | "filtered" | "selected">(
    "filtered"
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState<AdmissionApplication | null>(null);
  const [profileApplication, setProfileApplication] = useState<AdmissionApplication | null>(null);
  const [showPrintPicker, setShowPrintPicker] = useState(false);
  const [printColumns, setPrintColumns] = useState<(typeof printColumnOptions)[number]["value"][]>(
    printColumnOptions.map((column) => column.value)
  );
  const [submitting, setSubmitting] = useState(false);
  const [statusUpdates, setStatusUpdates] = useState<
    Record<string, AdmissionStatus>
  >({});
  const statusUpdatesRef = useRef(new Set<string>());
  const [statusFeedback, setStatusFeedback] = useState<{
    applicationId: string;
    message: string;
    kind: "success" | "error";
  } | null>(null);
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 10,
    total_records: 0,
    total_pages: 1,
  });

  const [draft, setDraft] = useState<FormState>(emptyForm);

  const loadDirectory = useCallback(async (targetPage = page) => {
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });

      if (searchTerm) {
        params.set("search", searchTerm);
      }

      if (statusFilter !== "all") {
        params.set("status", statusFilter);
      }

      const response = await fetch(`/api/admissions?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as DirectoryResponse;

      if (!response.ok) {
        throw new Error(payload.error || "Unable to load admission applications.");
      }

      setApplications(payload.applications || []);
      setStats(payload.stats || emptyStats);
      setPagination(
        payload.pagination || {
          page: 1,
          page_size: pageSize,
          total_records: 0,
          total_pages: 1,
        }
      );

      if (payload.message) {
        setNotice(payload.message);
      } else {
        setNotice("");
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load the admission directory."
      );
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, searchTerm, statusFilter]);

  useEffect(() => {
    // Keep the server directory in sync with the current filters and page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDirectory();
  }, [loadDirectory]);

  function refreshDirectory() {
    setLoading(true);
    setError("");
    void loadDirectory();
  }

  function toggleSelection(applicationId: string) {
    setSelectedIds((current) =>
      current.includes(applicationId)
        ? current.filter((item) => item !== applicationId)
        : [...current, applicationId]
    );
  }

  function openNewForm() {
    setEditingApplication(null);
    setDraft(emptyForm);
    setFormOpen(true);
  }

  function openEditForm(application: AdmissionApplication) {
    setEditingApplication(application);
    setDraft({
      id: application.id,
      student_name: application.student_name,
      father_name: application.father_name,
      date_of_birth: application.date_of_birth || "",
      cnic_number: application.cnic_number || "",
      mobile_number: application.mobile_number || "",
      whatsapp_number: application.whatsapp_number || "",
      address: application.address || "",
      status: application.status,
    });
    setFormOpen(true);
  }

  async function saveApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    const requiredFields = [
      { value: draft.student_name.trim(), label: "Student Name" },
      { value: draft.father_name.trim(), label: "Father Name" },
      { value: draft.date_of_birth, label: "Date of Birth" },
    ];

    const missingField = requiredFields.find((field) => !field.value);
    if (missingField) {
      setError(`${missingField.label} is required.`);
      setSubmitting(false);
      return;
    }

    try {
      const body = {
        ...(draft.id ? { id: draft.id } : {}),
        student_name: draft.student_name.trim(),
        father_name: draft.father_name.trim(),
        date_of_birth: draft.date_of_birth,
        cnic_number: draft.cnic_number.trim(),
        mobile_number: draft.mobile_number.trim(),
        whatsapp_number: draft.whatsapp_number.trim(),
        address: draft.address.trim(),
        status: draft.status,
      };

      const response = await fetch("/api/admissions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Unable to save the application.");
      }

      setFormOpen(false);
      setEditingApplication(null);
      setDraft(emptyForm);
      setNotice(
        draft.id ? "Application updated successfully." : "Application created successfully."
      );
      setPage(1);
      setSelectedIds([]);
      setLoading(true);
      await loadDirectory(1);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the application."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus(applicationId: string, nextStatus: AdmissionStatus) {
    if (statusUpdatesRef.current.has(applicationId)) {
      return;
    }

    const previousStatus = applications.find(
      (application) => application.id === applicationId
    )?.status;
    statusUpdatesRef.current.add(applicationId);
    setStatusUpdates((current) => ({ ...current, [applicationId]: nextStatus }));
    setStatusFeedback(null);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admissions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "status-update",
          id: applicationId,
          status: nextStatus,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        message?: string;
        application?: {
          status?: AdmissionStatus;
        };
      };

      if (!response.ok) {
        throw new Error(payload.error || "Unable to update status.");
      }

      if (payload.application?.status !== nextStatus) {
        throw new Error("The updated application status was not returned.");
      }

      setApplications((current) =>
        current
          .map((application) =>
            application.id === applicationId
              ? {
                  ...application,
                  status: nextStatus,
                }
              : application
          )
          .filter(
            (application) =>
              statusFilter === "all" || application.status === statusFilter
          )
      );
      setProfileApplication((current) =>
        current?.id === applicationId
          ? {
              ...current,
              status: nextStatus,
            }
          : current
      );

      if (previousStatus && previousStatus !== nextStatus) {
        setStats((current) => ({
          ...current,
          enquiry:
            current.enquiry +
            Number(nextStatus === "enquiry") -
            Number(previousStatus === "enquiry"),
          approved:
            current.approved +
            Number(nextStatus === "approved") -
            Number(previousStatus === "approved"),
          admitted:
            current.admitted +
            Number(nextStatus === "admitted") -
            Number(previousStatus === "admitted"),
          rejected:
            current.rejected +
            Number(nextStatus === "reject") -
            Number(previousStatus === "reject"),
        }));
      }

      const message =
        payload.message ||
        `Application status updated to ${statusDisplayLabels[nextStatus]}.`;
      setNotice(message);
      setStatusFeedback({ applicationId, message, kind: "success" });
    } catch (statusError) {
      const message =
        statusError instanceof Error
          ? statusError.message
          : "Unable to update the application status.";
      setError(message);
      setStatusFeedback({ applicationId, message, kind: "error" });
    } finally {
      statusUpdatesRef.current.delete(applicationId);
      setStatusUpdates((current) => {
        const next = { ...current };
        delete next[applicationId];
        return next;
      });
    }
  }

  function applySearch() {
    setLoading(true);
    setSearchTerm(searchInput.trim());
    setPage(1);
  }

  function clearFilters() {
    setLoading(true);
    setSearchInput("");
    setSearchTerm("");
    setStatusFilter("all");
    setPage(1);
    setSelectedIds([]);
  }

  function openPrintWindow() {
    const printWindow = window.open("", "_blank", "width=1200,height=900");

    if (!printWindow) {
      setError("Your browser blocked a print window. Please allow pop-ups and try again.");
      return null;
    }

    return printWindow;
  }

  async function renderPrintDocument(
    printWindow: Window,
    title: string,
    orientation: "portrait" | "landscape",
    content: string
  ) {
    const logoUrl = new URL("/logo.png", window.location.origin).href;

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <title>${escapeHtml(title)}</title>
          <style>
            @page { size: A4 ${orientation}; margin: 12mm; }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0;
              padding: 0;
              background: #fff;
              color: #17233b;
              font-family: Arial, Helvetica, sans-serif;
            }
            body { font-size: 10pt; }
            .print-sheet { width: 100%; }
            .brand-header {
              display: flex;
              align-items: center;
              gap: 14px;
              border-bottom: 3px solid #ffa928;
              padding-bottom: 12px;
              margin-bottom: 18px;
            }
            .brand-logo {
              display: block;
              width: 62px;
              height: 54px;
              flex: 0 0 auto;
              object-fit: contain;
            }
            .brand-title {
              margin: 0;
              color: #061d42;
              font-size: 19pt;
              font-weight: 800;
            }
            .brand-project {
              margin-top: 4px;
              color: #64748b;
              font-size: 9pt;
            }
            .document-title {
              margin: 0 0 4px;
              color: #061d42;
              font-size: 16pt;
              font-weight: 800;
            }
            .document-subtitle {
              margin: 0;
              color: #64748b;
              font-size: 9pt;
            }
            .application-details {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 10px;
              margin-top: 18px;
            }
            .detail {
              min-width: 0;
              border: 1px solid #d7dfeb;
              border-radius: 7px;
              padding: 10px 12px;
              break-inside: avoid;
            }
            .detail-wide { grid-column: 1 / -1; }
            .detail-label {
              display: block;
              margin-bottom: 5px;
              color: #52627a;
              font-size: 8pt;
              font-weight: 700;
              letter-spacing: .07em;
              text-transform: uppercase;
            }
            .detail-value {
              color: #061d42;
              font-size: 10pt;
              font-weight: 600;
              overflow-wrap: anywhere;
              white-space: pre-wrap;
            }
            .status {
              display: inline-block;
              border: 1px solid;
              border-radius: 999px;
              padding: 4px 10px;
              font-size: 8pt;
              font-weight: 700;
            }
            .status-enquiry { border-color: #bae6fd; background: #f0f9ff; color: #0369a1; }
            .status-approved { border-color: #fde68a; background: #fffbeb; color: #b45309; }
            .status-admitted { border-color: #a7f3d0; background: #ecfdf5; color: #047857; }
            .status-reject { border-color: #fecdd3; background: #fff1f2; color: #be123c; }
            .list-heading {
              display: flex;
              align-items: end;
              justify-content: space-between;
              gap: 16px;
              margin-bottom: 12px;
            }
            .list-count { color: #64748b; font-size: 8pt; white-space: nowrap; }
            table {
              width: 100%;
              border-collapse: collapse;
              table-layout: auto;
              font-size: 8pt;
            }
            thead { display: table-header-group; }
            tr { break-inside: avoid; page-break-inside: avoid; }
            th, td {
              border: 1px solid #d7dfeb;
              padding: 6px;
              text-align: left;
              vertical-align: top;
              overflow-wrap: anywhere;
            }
            th {
              background: #061d42 !important;
              color: #fff !important;
              font-size: 7pt;
              letter-spacing: .04em;
              text-transform: uppercase;
            }
            .list-status {
              display: inline-block;
              border: 1px solid;
              border-radius: 999px;
              padding: 2px 6px;
              font-weight: 700;
              white-space: nowrap;
            }
            @media print {
              html, body { width: 100%; background: #fff !important; }
              .brand-header, .list-heading { break-inside: avoid; }
              .application-details { break-inside: avoid; }
            }
          </style>
        </head>
        <body>
          <main class="print-sheet">
            <header class="brand-header">
              <img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="TCSS logo" />
              <div>
                <h1 class="brand-title">The Creative Schooling System ™</h1>
                <p class="brand-project">A Project of RHB Group</p>
              </div>
            </header>
            ${content}
          </main>
        </body>
      </html>`);
    printWindow.document.close();

    try {
      const logo = printWindow.document.querySelector<HTMLImageElement>(".brand-logo");
      if (!logo) {
        throw new Error("TCSS logo image is missing from the print document.");
      }

      if (!logo.complete) {
        await new Promise<void>((resolve, reject) => {
          logo.addEventListener("load", () => resolve(), { once: true });
          logo.addEventListener(
            "error",
            () => reject(new Error("TCSS logo failed to load.")),
            { once: true }
          );
        });
      }

      if (logo.naturalWidth === 0) {
        throw new Error("TCSS logo failed to load.");
      }

      await printWindow.document.fonts.ready;
      printWindow.focus();
      printWindow.print();
    } catch (printError) {
      printWindow.close();
      throw printError;
    }
  }

  async function printRows(
    rows: AdmissionApplication[],
    selectedColumns: (typeof printColumnOptions)[number]["value"][],
    printWindow: Window
  ) {
    if (!selectedColumns.length) {
      printWindow.close();
      throw new Error("Select at least one column to print.");
    }

    const body = rows
      .map((row) =>
        selectedColumns
          .map((column) => {
            let value = "";

            switch (column) {
              case "application_number":
                value = row.application_number || "";
                break;
              case "student_name":
                value = row.student_name || "";
                break;
              case "father_name":
                value = row.father_name || "";
                break;
              case "date_of_birth":
                value = row.date_of_birth ? formatDate(row.date_of_birth) : "";
                break;
              case "age":
                value = row.age !== null ? String(row.age) : "";
                break;
              case "cnic_number":
                value = row.cnic_number || "";
                break;
              case "mobile_number":
                value = row.mobile_number || "";
                break;
              case "whatsapp_number":
                value = row.whatsapp_number || "";
                break;
              case "address":
                value = row.address || "";
                break;
              case "status":
                value = statusDisplayLabels[row.status];
                break;
              case "created_at":
                value = row.created_at ? formatDate(row.created_at) : "";
                break;
              default:
                value = "";
            }

            const cell =
              column === "status"
                ? `<span class="list-status status-${row.status}">${escapeHtml(value)}</span>`
                : escapeHtml(value);
            return `<td>${cell}</td>`;
          })
          .join("")
      )
      .join("");

    const headerHtml = selectedColumns
      .map((column) => {
        const label = printColumnOptions.find((item) => item.value === column)?.label || column;
        return `<th>${escapeHtml(label)}</th>`;
      })
      .join("");

    const content = `
      <section class="list-heading">
        <div>
          <h2 class="document-title">Admission Applications</h2>
          <p class="document-subtitle">Application directory</p>
        </div>
        <span class="list-count">${rows.length} application${rows.length === 1 ? "" : "s"}</span>
      </section>
      <table>
        <thead><tr>${headerHtml}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    `;

    await renderPrintDocument(
      printWindow,
      "TCSS Admission Applications",
      "landscape",
      content
    );
  }

  async function printApplication(application: AdmissionApplication) {
    const printWindow = openPrintWindow();
    if (!printWindow) {
      return;
    }

    const fields = [
      { label: "Application Number", value: application.application_number },
      { label: "Student Name", value: application.student_name },
      { label: "Father Name", value: application.father_name },
      {
        label: "Date of Birth",
        value: application.date_of_birth ? formatDate(application.date_of_birth) : "—",
      },
      { label: "Age", value: application.age !== null ? String(application.age) : "—" },
      { label: "CNIC #", value: application.cnic_number || "—" },
      { label: "Mobile #", value: application.mobile_number || "—" },
      { label: "WhatsApp #", value: application.whatsapp_number || "—" },
      { label: "Status", value: statusDisplayLabels[application.status], status: true },
      { label: "Created Date", value: formatDate(application.created_at) },
      { label: "Address", value: application.address || "—", wide: true },
    ];

    const detailsHtml = fields
      .map((field) => {
        const detailClass = `detail${field.wide ? " detail-wide" : ""}`;
        const valueHtml = field.status
          ? `<span class="status status-${application.status}">${escapeHtml(field.value)}</span>`
          : escapeHtml(field.value);
        return `<div class="${detailClass}">
          <span class="detail-label">${escapeHtml(field.label)}</span>
          <div class="detail-value">${valueHtml}</div>
        </div>`;
      })
      .join("");

    try {
      await renderPrintDocument(
        printWindow,
        `Admission Application ${application.application_number}`,
        "portrait",
        `<h2 class="document-title">Admission Application</h2>
         <p class="document-subtitle">Application record for ${escapeHtml(application.application_number)}</p>
         <section class="application-details">${detailsHtml}</section>`
      );
    } catch (printError) {
      setError(
        printError instanceof Error
          ? printError.message
          : "Unable to prepare the application print view."
      );
    }
  }

  async function fetchPrintApplications(
    scope: "all" | "filtered" | "selected"
  ): Promise<AdmissionApplication[]> {
    const rows: AdmissionApplication[] = [];
    const pageSize = 500;
    let pageNumber = 1;
    let totalPages = 1;

    do {
      const params = new URLSearchParams({
        page: String(pageNumber),
        pageSize: String(pageSize),
      });

      if (scope === "filtered") {
        if (searchTerm) {
          params.set("search", searchTerm);
        }
        if (statusFilter !== "all") {
          params.set("status", statusFilter);
        }
      }

      const response = await fetch(`/api/admissions?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as DirectoryResponse;

      if (!response.ok) {
        throw new Error(payload.error || "Unable to load applications for printing.");
      }

      rows.push(...payload.applications);
      totalPages = payload.pagination.total_pages;
      pageNumber += 1;
    } while (pageNumber <= totalPages);

    return scope === "selected"
      ? rows.filter((application) => selectedIds.includes(application.id))
      : rows;
  }

  function startListPrint(
    scope: "all" | "filtered" | "selected",
    columns: (typeof printColumnOptions)[number]["value"][]
  ) {
    const printWindow = openPrintWindow();
    if (!printWindow) {
      return;
    }

    setShowPrintPicker(false);
    setError("");

    void (async () => {
      try {
        const rows = await fetchPrintApplications(scope);
        if (!rows.length) {
          throw new Error("There are no applications in this print selection.");
        }
        await printRows(rows, columns, printWindow);
      } catch (printError) {
        printWindow.close();
        setError(
          printError instanceof Error
            ? printError.message
            : "Unable to print the selected applications."
        );
      }
    })();
  }

  function exportCsv(rows: AdmissionApplication[]) {
    const csvColumns = [
      "application_number",
      "student_name",
      "father_name",
      "date_of_birth",
      "age",
      "cnic_number",
      "mobile_number",
      "whatsapp_number",
      "address",
      "status",
      "created_at",
    ];

    const csvRows = rows.map((row) => {
      const values = csvColumns.map((column) => {
        let value = "";

        switch (column) {
          case "application_number":
            value = row.application_number || "";
            break;
          case "student_name":
            value = row.student_name || "";
            break;
          case "father_name":
            value = row.father_name || "";
            break;
          case "date_of_birth":
            value = row.date_of_birth || "";
            break;
          case "age":
            value = row.age ? String(row.age) : "";
            break;
          case "cnic_number":
            value = row.cnic_number || "";
            break;
          case "mobile_number":
            value = row.mobile_number || "";
            break;
          case "whatsapp_number":
            value = row.whatsapp_number || "";
            break;
          case "address":
            value = row.address || "";
            break;
          case "status":
            value = row.status || "";
            break;
          case "created_at":
            value = row.created_at || "";
            break;
          default:
            value = "";
        }

        const sanitized = value.replace(/\r?\n/g, " ").replace(/"/g, '""');
        return `"${sanitized}"`;
      });

      return values.join(",");
    });

    const csv = [csvColumns.join(","), ...csvRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const fileName = `${selectedIds.length ? "selected" : statusFilter === "all" ? "all" : statusFilter.toLowerCase()}-admissions.csv`;
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  }

  function exportedRows() {
    if (selectedIds.length) {
      return applications.filter((item) => selectedIds.includes(item.id));
    }

    return applications;
  }

  const currentRows = applications;

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 text-slate-800 sm:px-7 lg:px-9">
      <div className="mx-auto max-w-7xl">
        <header className="overflow-hidden rounded-[28px] bg-[#061D42] p-6 shadow-xl sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFA928] ring-4 ring-white/10">
                <Image src="/logo.png" alt="TCSS logo" width={44} height={44} className="rounded-xl" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#FFA928]">
                  TCSS • Admission Management
                </p>
                <h1 className="mt-2 text-2xl font-black text-white sm:text-4xl">
                  Admission Dashboard
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-blue-100">
                  Secure application records are managed independently from student, parent and enrollment modules.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setPrintScope(selectedIds.length ? "selected" : "filtered");
                  setShowPrintPicker(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                <Printer size={16} />
                Print
              </button>
              <button
                type="button"
                onClick={() => exportCsv(exportedRows())}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFA928] px-4 py-2.5 text-sm font-bold text-[#061D42] shadow-lg transition hover:brightness-105"
              >
                <Download size={16} />
                Export CSV
              </button>
              <button
                type="button"
                onClick={openNewForm}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#061D42] shadow-lg transition hover:bg-slate-100"
              >
                <Plus size={16} />
                New Application
              </button>
            </div>
          </div>
        </header>

        <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {[
            { label: "Total Applications", value: stats.totalApplications, tone: "bg-[#061D42] text-white" },
            { label: "Enquiry", value: stats.enquiry, tone: "bg-sky-50 text-sky-700 border border-sky-100" },
            { label: "Approved", value: stats.approved, tone: "bg-amber-50 text-amber-700 border border-amber-100" },
            { label: "Admitted", value: stats.admitted, tone: "bg-emerald-50 text-emerald-700 border border-emerald-100" },
            { label: "Rejected", value: stats.rejected, tone: "bg-rose-50 text-rose-700 border border-rose-100" },
          ].map((stat) => (
            <div key={stat.label} className={`rounded-2xl p-4 shadow-sm ${stat.tone}`}>
              <p className="text-xs font-bold uppercase tracking-[0.18em] opacity-80">{stat.label}</p>
              <p className="mt-4 text-3xl font-extrabold">{stat.value}</p>
            </div>
          ))}
        </section>

        {(error || notice) && (
          <div className="mt-5 flex flex-col gap-3">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
                {notice}
              </div>
            )}
          </div>
        )}

        <section className="mt-6 rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3.5 text-slate-400" size={18} />
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      applySearch();
                    }
                  }}
                  placeholder="Search application, student, father, mobile"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-700 outline-none transition focus:border-[#FFA928] focus:bg-white"
                />
              </div>
              <div className="relative">
                <Filter className="pointer-events-none absolute left-3 top-3.5 text-slate-400" size={18} />
                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setLoading(true);
                    setStatusFilter(event.target.value);
                    setPage(1);
                  }}
                  className="appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-[#FFA928] focus:bg-white"
                >
                  <option value="all">All Status</option>
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applySearch}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Search size={16} />
                Search
              </button>
              <button
                type="button"
                onClick={refreshDirectory}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <RefreshCw size={16} />
                Refresh
              </button>
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <X size={16} />
                Clear
              </button>
            </div>
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[1200px] w-full text-left">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === applications.length}
                      onChange={() => {
                        if (selectedIds.length === applications.length) {
                          setSelectedIds([]);
                        } else {
                          setSelectedIds(applications.map((item) => item.id));
                        }
                      }}
                      aria-label="Select applications"
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold">Application #</th>
                  <th className="px-4 py-3 font-semibold">Student Name</th>
                  <th className="px-4 py-3 font-semibold">Father Name</th>
                  <th className="px-4 py-3 font-semibold">Date of Birth</th>
                  <th className="px-4 py-3 font-semibold">Age</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">Status / Update</th>
                  <th className="px-4 py-3 font-semibold">Created Date</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                      <div className="flex items-center justify-center gap-2">
                        <LoaderCircle className="animate-spin" size={18} />
                        Loading admissions...
                      </div>
                    </td>
                  </tr>
                ) : currentRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <AlertCircle size={26} />
                        No applications match your current filters.
                      </div>
                    </td>
                  </tr>
                ) : (
                  currentRows.map((application) => (
                    <tr key={application.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(application.id)}
                          onChange={() => toggleSelection(application.id)}
                          aria-label={`Select ${application.application_number}`}
                        />
                      </td>
                      <td className="px-4 py-3 align-middle font-semibold text-[#061D42]">
                        {application.application_number}
                      </td>
                      <td className="px-4 py-3 align-middle font-medium text-slate-700">
                        <button
                          type="button"
                          onClick={() => setProfileApplication(application)}
                          className="text-left underline-offset-4 hover:text-[#061D42] hover:underline"
                        >
                          {application.student_name}
                        </button>
                      </td>
                      <td className="px-4 py-3 align-middle text-slate-600">
                        {application.father_name}
                      </td>
                      <td className="px-4 py-3 align-middle text-slate-600">
                        {formatDate(application.date_of_birth)}
                      </td>
                      <td className="px-4 py-3 align-middle text-slate-600">
                        {application.age ?? "—"}
                      </td>
                      <td className="px-4 py-3 align-middle text-slate-600">
                        {application.mobile_number || "—"}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex min-w-[255px] flex-col items-start gap-2">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${statusStyles(application.status)}`}>
                            {statusDisplayLabels[application.status]}
                          </span>
                          <div
                            className="flex flex-wrap gap-1.5"
                            role="group"
                            aria-label={`Set status for ${application.application_number}`}
                          >
                            {statusOptions.map((status) => {
                              const active = application.status === status;
                              const updating =
                                statusUpdates[application.id] === status;
                              return (
                                <button
                                  key={status}
                                  type="button"
                                  disabled={Boolean(statusUpdates[application.id])}
                                  aria-pressed={active}
                                  onClick={() =>
                                    void updateStatus(application.id, status)
                                  }
                                  className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:cursor-wait disabled:opacity-60 ${
                                    active
                                      ? "border-[#061D42] bg-[#061D42] text-white"
                                      : "border-slate-200 bg-white text-[#061D42] hover:border-[#FFA928] hover:bg-amber-50"
                                  }`}
                                >
                                  {updating && (
                                    <LoaderCircle
                                      className="animate-spin"
                                      size={12}
                                      aria-hidden="true"
                                    />
                                  )}
                                  {statusActionLabels[status]}
                                </button>
                              );
                            })}
                          </div>
                          {statusFeedback?.applicationId === application.id && (
                            <span
                              className={`text-xs font-medium ${
                                statusFeedback.kind === "success"
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                              }`}
                              role={
                                statusFeedback.kind === "error"
                                  ? "alert"
                                  : "status"
                              }
                            >
                              {statusFeedback.message}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle text-slate-600">
                        {formatDate(application.created_at)}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setProfileApplication(application)}
                            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50"
                            aria-label={`View ${application.application_number}`}
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(application)}
                            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50"
                            aria-label={`Edit ${application.application_number}`}
                          >
                            <PencilLine size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>Rows per page</span>
              <select
                value={pageSize}
                onChange={(event) => {
                  setLoading(true);
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
              >
                {[10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-sm text-slate-600">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => Math.max(1, current - 1));
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Prev
              </button>
              <span>
                Page {pagination.page || page} of {Math.max(1, pagination.total_pages || 1)}
              </span>
              <button
                type="button"
                disabled={page >= Math.max(1, pagination.total_pages || 1) || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current + 1);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </div>

      {formOpen && (
        <ModalFrame title={editingApplication ? "Edit Admission Application" : "New Admission Application"}>
          <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
            <div className="mb-6 flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFA928]">TCSS Admission</p>
                <h2 className="mt-1 text-2xl font-black text-[#061D42]">
                  {editingApplication ? "Edit Application" : "Create New Application"}
                </h2>
              </div>
              <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                {draft.status}
              </div>
            </div>

            <form onSubmit={saveApplication} className="space-y-6">
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                <label className="space-y-2 xl:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">Student Name</span>
                  <input
                    value={draft.student_name}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, student_name: event.target.value }))
                    }
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <label className="space-y-2 xl:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">Father Name</span>
                  <input
                    value={draft.father_name}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, father_name: event.target.value }))
                    }
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Date of Birth</span>
                  <input
                    type="date"
                    value={draft.date_of_birth}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, date_of_birth: event.target.value }))
                    }
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <div className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Age</span>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-600">
                    {calculateAge(draft.date_of_birth) || "Auto-calculated"}
                  </div>
                </div>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">CNIC #</span>
                  <input
                    value={draft.cnic_number}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, cnic_number: event.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Mobile #</span>
                  <input
                    type="tel"
                    value={draft.mobile_number}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, mobile_number: event.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">WhatsApp #</span>
                  <input
                    type="tel"
                    value={draft.whatsapp_number}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, whatsapp_number: event.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Status</span>
                  <select
                    value={draft.status}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, status: event.target.value as AdmissionStatus }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  >
                    {statusOptions.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-2 md:col-span-2 xl:col-span-4">
                  <span className="text-sm font-semibold text-slate-700">Address</span>
                  <textarea
                    value={draft.address}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, address: event.target.value }))
                    }
                    rows={4}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none transition focus:border-[#FFA928]"
                  />
                </label>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingApplication(null);
                    setDraft(emptyForm);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#0d2f67] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? "Saving..." : editingApplication ? "Update Application" : "Save Application"}
                </button>
              </div>
            </form>
          </div>
        </ModalFrame>
      )}

      {profileApplication && (
        <ModalFrame title={`${profileApplication.application_number} • Admission Profile`}>
          <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
            <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-4">
                  <div className="rounded-2xl bg-[#061D42] p-3">
                    <Image src="/logo.png" alt="TCSS logo" width={42} height={42} className="rounded-xl" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFA928]">TCSS Admission Record</p>
                    <h3 className="mt-1 text-2xl font-black text-[#061D42]">
                      {profileApplication.application_number}
                    </h3>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-bold ${statusStyles(profileApplication.status)}`}>
                    {profileApplication.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditForm(profileApplication)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void printApplication(profileApplication)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Print
                  </button>
                </div>
              </div>

              <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Student Name</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{profileApplication.student_name}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Father Name</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{profileApplication.father_name}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Date of Birth</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{formatDate(profileApplication.date_of_birth)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Age</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{profileApplication.age ?? "—"}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Mobile #</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{profileApplication.mobile_number || "—"}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">WhatsApp #</p>
                  <p className="mt-2 text-lg font-bold text-slate-800">{profileApplication.whatsapp_number || "—"}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 md:col-span-2 xl:col-span-3">
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Address</p>
                  <p className="mt-2 text-base font-medium text-slate-700">{profileApplication.address || "—"}</p>
                </div>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-sm font-bold uppercase tracking-[0.15em] text-slate-600">Status Actions</p>
                  <span className="text-xs text-slate-500">Update record status</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {statusOptions.map((status) => {
                  const active = profileApplication.status === status;
                  const updating =
                    statusUpdates[profileApplication.id] === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      disabled={Boolean(statusUpdates[profileApplication.id])}
                      aria-pressed={active}
                      onClick={() =>
                        void updateStatus(profileApplication.id, status)
                      }
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition disabled:cursor-wait disabled:opacity-60 ${
                        active
                          ? statusStyles(status)
                          : "border-slate-200 bg-white text-slate-600 hover:border-[#FFA928] hover:bg-amber-50"
                      }`}
                    >
                      {updating && (
                        <LoaderCircle
                          className="animate-spin"
                          size={13}
                          aria-hidden="true"
                        />
                      )}
                      {statusActionLabels[status]}
                    </button>
                  );
                  })}
                </div>
                {statusFeedback?.applicationId === profileApplication.id && (
                  <p
                  className={`mt-3 text-xs font-medium ${
                    statusFeedback.kind === "success"
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                  role={
                    statusFeedback.kind === "error" ? "alert" : "status"
                  }
                  >
                  {statusFeedback.message}
                  </p>
                )}
              </div>

              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Created</p>
                  <p className="mt-2 text-sm font-semibold text-slate-700">
                    {formatDate(profileApplication.created_at)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </ModalFrame>
      )}

      {showPrintPicker && (
        <ModalFrame title="Print Applications">
          <div className="mx-auto max-w-3xl p-5 sm:p-7">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFA928]">Print Setup</p>
                <h3 className="mt-1 text-2xl font-black text-[#061D42]">Select Columns</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintPicker(false)}
                className="rounded-full border border-slate-200 bg-white p-2 text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mb-4 flex gap-3">
              <button
                type="button"
                onClick={() => setPrintColumns(printColumnOptions.map((column) => column.value))}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setPrintColumns([])}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
              >
                Clear All
              </button>
            </div>

            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-bold text-[#061D42]">
                Applications to print
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["all", "All applications"],
                    ["filtered", "Filtered applications"],
                    ["selected", `Selected (${selectedIds.length})`],
                  ] as const
                ).map(([scope, label]) => (
                  <label
                    key={scope}
                    className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${
                      printScope === scope
                        ? "border-[#061D42] bg-blue-50 text-[#061D42]"
                        : "border-slate-200 bg-white text-slate-600"
                    } ${
                      scope === "selected" && selectedIds.length === 0
                        ? "cursor-not-allowed opacity-50"
                        : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="radio"
                      name="admission-print-scope"
                      value={scope}
                      checked={printScope === scope}
                      disabled={scope === "selected" && selectedIds.length === 0}
                      onChange={() => setPrintScope(scope)}
                      className="accent-[#061D42]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              {printColumnOptions.map((column) => (
                <label key={column.value} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={printColumns.includes(column.value)}
                    onChange={() =>
                      setPrintColumns((current) =>
                        current.includes(column.value)
                          ? current.filter((item) => item !== column.value)
                          : [...current, column.value]
                      )
                    }
                  />
                  {column.label}
                </label>
              ))}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPrintPicker(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  printColumns.length === 0 ||
                  (printScope === "selected" && selectedIds.length === 0)
                }
                onClick={() => startListPrint(printScope, printColumns)}
                className="rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white"
              >
                {printScope === "all"
                  ? "Print All Applications"
                  : printScope === "selected"
                    ? "Print Selected Applications"
                    : "Print Filtered Applications"}
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
    </main>
  );
}
