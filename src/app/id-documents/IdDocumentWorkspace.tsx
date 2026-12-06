"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  CircleAlert,
  Clock3,
  CreditCard,
  FileBadge,
  FileText,
  GraduationCap,
  History,
  LoaderCircle,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import DocumentCard from "./DocumentCard";
import {
  CATEGORY_DETAILS,
  DEFAULT_DESIGN,
  type DesignDocument,
  type DocumentJob,
  type IdDocumentCategory,
  type IdDocumentRecord,
  type SavedDesign,
} from "@/lib/id-documents";

const DesignStudio = dynamic(() => import("./DesignStudio"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#f4f6fa]">
      <LoaderCircle className="animate-spin text-[#061D42]" size={28} />
    </div>
  ),
});

type Screen = "dashboard" | "manage" | "output";
type Panel = "designs" | "records" | "history";
type FilterSet = {
  academic_sessions?: { id: string; session_name: string; is_active: boolean }[];
  classes?: { id: string; class_name: string }[];
  sections?: { id: string; class_id: string; section_name: string }[];
  departments?: { id: string; department_name: string }[];
  designations?: { id: string; designation_name: string }[];
};

const categories: IdDocumentCategory[] = [
  "student",
  "teacher",
  "parent",
  "admit",
  "certificate",
];

const categoryIcons = {
  student: GraduationCap,
  teacher: UserRound,
  parent: Users,
  admit: BookOpenCheck,
  certificate: FileBadge,
};

function starterDesign(category: IdDocumentCategory): DesignDocument {
  if (category === "admit") {
    return {
      ...DEFAULT_DESIGN,
      width: 840,
      height: 594,
      frontBackground: "#ffffff",
      backBackground: "#f8fafc",
      cornerRadius: 0,
      borderColor: "#061d42",
      borderWidth: 2,
      elements: [
        { id: "school-heading", type: "text", side: "front", x: 28, y: 20, width: 784, height: 35, text: "The Creative Schooling System™", color: "#061d42", fontFamily: "Arial", fontSize: 24, fontWeight: "bold", align: "center" },
        { id: "project-heading", type: "text", side: "front", x: 28, y: 57, width: 784, height: 22, text: "A Project of RHB Group", color: "#64748b", fontFamily: "Arial", fontSize: 13, align: "center" },
        { id: "gold-rule", type: "shape", side: "front", x: 32, y: 88, width: 776, height: 5, background: "#ffa928" },
        { id: "card-title", type: "text", side: "front", x: 32, y: 105, width: 776, height: 36, text: "EXAMINATION ADMIT CARD", color: "#061d42", fontFamily: "Arial", fontSize: 22, fontWeight: "bold", align: "center" },
        { id: "student-photo", type: "photo", side: "front", x: 50, y: 170, width: 118, height: 150, field: "student_photo", borderRadius: 6 },
        { id: "student-name-label", type: "text", side: "front", x: 195, y: 165, width: 360, height: 19, text: "STUDENT NAME", color: "#64748b", fontFamily: "Arial", fontSize: 11, fontWeight: "bold" },
        { id: "student-name", type: "field", side: "front", x: 195, y: 188, width: 430, height: 32, field: "student_name", color: "#061d42", fontFamily: "Arial", fontSize: 21, fontWeight: "bold" },
        { id: "admission-number", type: "field", side: "front", x: 195, y: 230, width: 250, height: 23, field: "admission_number", color: "#334155", fontFamily: "Arial", fontSize: 13 },
        { id: "roll-number", type: "field", side: "front", x: 460, y: 230, width: 165, height: 23, field: "roll_number", color: "#061d42", fontFamily: "Arial", fontSize: 15, fontWeight: "bold" },
        { id: "class-section", type: "field", side: "front", x: 195, y: 260, width: 300, height: 23, field: "class_name", color: "#334155", fontFamily: "Arial", fontSize: 13 },
        { id: "section-name", type: "field", side: "front", x: 500, y: 260, width: 125, height: 23, field: "section_name", color: "#334155", fontFamily: "Arial", fontSize: 13 },
        { id: "date-of-birth", type: "field", side: "front", x: 195, y: 290, width: 250, height: 23, field: "date_of_birth", color: "#334155", fontFamily: "Arial", fontSize: 12 },
        { id: "gender", type: "field", side: "front", x: 460, y: 290, width: 165, height: 23, field: "gender", color: "#334155", fontFamily: "Arial", fontSize: 12 },
        { id: "session", type: "field", side: "front", x: 195, y: 320, width: 300, height: 23, field: "academic_session", color: "#334155", fontFamily: "Arial", fontSize: 13 },
        { id: "exam-name", type: "field", side: "front", x: 195, y: 350, width: 430, height: 24, field: "examination_name", color: "#061d42", fontFamily: "Arial", fontSize: 16, fontWeight: "bold" },
        { id: "exam-type", type: "field", side: "front", x: 195, y: 380, width: 200, height: 22, field: "examination_type", color: "#334155", fontFamily: "Arial", fontSize: 12 },
        { id: "exam-start-date", type: "field", side: "front", x: 405, y: 380, width: 185, height: 22, field: "examination_start_date", color: "#334155", fontFamily: "Arial", fontSize: 11 },
        { id: "exam-end-date", type: "field", side: "front", x: 595, y: 380, width: 185, height: 22, field: "examination_end_date", color: "#334155", fontFamily: "Arial", fontSize: 11 },
        { id: "father-name", type: "field", side: "front", x: 195, y: 412, width: 430, height: 22, field: "father_name", color: "#334155", fontFamily: "Arial", fontSize: 12 },
        { id: "qr-code", type: "qr", side: "front", x: 680, y: 190, width: 100, height: 100, field: "admit_qr_payload" },
        { id: "back-title", type: "text", side: "back", x: 35, y: 28, width: 770, height: 30, text: "EXAMINATION TIMETABLE", color: "#061d42", fontFamily: "Arial", fontSize: 20, fontWeight: "bold", align: "center" },
        { id: "back-gold-rule", type: "shape", side: "back", x: 35, y: 68, width: 770, height: 4, background: "#ffa928" },
        { id: "timetable", type: "field", side: "back", x: 42, y: 95, width: 750, height: 430, field: "examination_schedule", color: "#17233b", fontFamily: "Arial", fontSize: 15 },
      ],
    };
  }

  const isDocumentPage = category === "certificate";
  const width = isDocumentPage ? 595 : DEFAULT_DESIGN.width;
  const height = isDocumentPage ? 842 : DEFAULT_DESIGN.height;

  if (isDocumentPage) {
    const title = "CERTIFICATE";
    return {
      ...DEFAULT_DESIGN,
      width,
      height,
      frontBackground: "#ffffff",
      backBackground: "#ffffff",
      cornerRadius: 0,
      elements: [
        { id: "school-heading", type: "text", side: "front", x: 45, y: 48, width: 505, height: 42, text: "THE CREATIVE SCHOOLING SYSTEM", color: "#061d42", fontFamily: "Arial", fontSize: 24, fontWeight: "bold", align: "center" },
        { id: "document-title", type: "text", side: "front", x: 45, y: 130, width: 505, height: 54, text: title, color: "#061d42", fontFamily: "Georgia", fontSize: 30, fontWeight: "bold", align: "center" },
        { id: "gold-rule", type: "shape", side: "front", x: 80, y: 205, width: 435, height: 5, background: "#ffa928", borderRadius: 2 },
        { id: "name-label", type: "text", side: "front", x: 80, y: 285, width: 435, height: 28, text: "STUDENT", color: "#64748b", fontFamily: "Arial", fontSize: 13, fontWeight: "bold", align: "center" },
        { id: "student-name", type: "field", side: "front", x: 80, y: 320, width: 435, height: 48, field: "student_name", color: "#061d42", fontFamily: "Georgia", fontSize: 28, fontWeight: "bold", align: "center" },
        { id: "student-admission", type: "field", side: "front", x: 120, y: 398, width: 355, height: 28, field: "admission_number", color: "#334155", fontFamily: "Arial", fontSize: 15, align: "center" },
        { id: "class-session", type: "field", side: "front", x: 120, y: 438, width: 355, height: 28, field: "class_name", color: "#334155", fontFamily: "Arial", fontSize: 15, align: "center" },
      ],
    };
  }

  const photoField = category === "teacher" ? "teacher_photo" : category === "parent" ? "family_photo" : "student_photo";
  const nameField = category === "teacher" ? "teacher_name" : category === "parent" ? "father_name" : "student_name";
  const idField = category === "teacher" ? "teacher_id" : category === "parent" ? "family_id" : "admission_number";
  const detailField = category === "teacher" ? "designation" : category === "parent" ? "linked_student" : "class_name";
  const detailLabel = category === "teacher" ? "Designation" : category === "parent" ? "Linked student" : "Class";

  return {
    ...DEFAULT_DESIGN,
    elements: [
      { id: "school-title", type: "text", side: "front", x: 16, y: 12, width: 308, height: 26, text: "THE CREATIVE SCHOOLING SYSTEM", color: "#061d42", fontFamily: "Arial", fontSize: 13, fontWeight: "bold", align: "center" },
      { id: "profile-photo", type: "photo", side: "front", x: 16, y: 52, width: 78, height: 96, field: photoField, borderRadius: 8 },
      { id: "record-name", type: "field", side: "front", x: 108, y: 55, width: 210, height: 30, field: nameField, color: "#061d42", fontFamily: "Arial", fontSize: 16, fontWeight: "bold" },
      { id: "record-id", type: "field", side: "front", x: 108, y: 94, width: 210, height: 24, field: idField, color: "#334155", fontFamily: "Arial", fontSize: 12 },
      { id: "record-detail-label", type: "text", side: "front", x: 108, y: 124, width: 70, height: 20, text: `${detailLabel}:`, color: "#64748b", fontFamily: "Arial", fontSize: 10 },
      { id: "record-detail", type: "field", side: "front", x: 176, y: 122, width: 142, height: 24, field: detailField, color: "#334155", fontFamily: "Arial", fontSize: 12 },
      { id: "gold-rule", type: "shape", side: "front", x: 16, y: 176, width: 308, height: 4, background: "#ffa928", borderRadius: 2 },

      ...(category === "student"
        ? [
            {
              id: "student-code128",
              type: "barcode" as const,
              side: "back" as const,
              x: 24,
              y: 55,
              width: 190,
              height: 55,
              field: "admission_number",
            },
            {
              id: "student-qr",
              type: "qr" as const,
              side: "back" as const,
              x: 245,
              y: 48,
              width: 70,
              height: 70,
              field: "admission_number",
            },
          ]
        : []),

    ],
  };
}

function studentRecord(value: Record<string, unknown>): IdDocumentRecord {
  const familyValue = value.family;
  const family = Array.isArray(familyValue)
    ? (familyValue[0] as Record<string, unknown> | undefined)
    : (familyValue as Record<string, unknown> | null);
  const enrollment = value.enrollment as Record<string, unknown> | undefined;
  const academicSession = value.academic_session as Record<string, unknown> | undefined;
  const studentClass = value.class as Record<string, unknown> | undefined;
  const section = value.section as Record<string, unknown> | undefined;
  const name = String(value.full_name || [value.first_name, value.last_name].filter(Boolean).join(" "));

  return {
    id: String(value.id || ""),
    label: `${name} · ${String(value.admission_number || "No admission number")}`,
    photoUrl: typeof value.photo_url === "string" ? value.photo_url : null,
    fields: {
      student_id: String(value.id || ""),
      student_name: name,
      admission_number: String(value.admission_number || ""),
      father_name: String(family?.father_name || ""),
      mother_name: String(family?.mother_name || ""),
      class_name: String(studentClass?.class_name || ""),
      section_name: String(section?.section_name || ""),
      academic_session: String(academicSession?.session_name || ""),
      roll_number: String(enrollment?.roll_number || ""),
      date_of_birth: String(value.date_of_birth || ""),
      admission_date: String(value.admission_date || ""),
      blood_group: String(value.blood_group || ""),
      phone: String(family?.father_mobile || family?.father_whatsapp || ""),
      student_photo: String(value.photo_url || ""),
      enrollment_status: String(enrollment?.enrollment_status || ""),
    },
  };
}

async function responseJson(response: Response) {
  const result: unknown = await response.json();
  if (!result || typeof result !== "object") {
    throw new Error("The server returned an invalid response.");
  }
  const body = result as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : "The request failed.");
  }
  return body;
}

function shortDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function classNames(...values: (string | false | undefined)[]) {
  return values.filter(Boolean).join(" ");
}

type PrintMode = "single" | "bulk";
type PrintLayout = {
  pageWidthMm: number;
  pageHeightMm: number;
  pagePaddingMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  itemWidthMm: number;
  itemHeightMm: number;
  columns: number;
  rows: number;
  recordsPerPage: number;
  scale: number;
  offsetXmm: number;
  offsetYmm: number;
  orientation: "portrait" | "landscape";
  gapMm: number;
};

function gridCapacity(
  itemWidthMm: number,
  itemHeightMm: number,
  contentWidthMm: number,
  contentHeightMm: number,
  gapMm: number
) {
  const columns = Math.max(
    0,
    Math.floor((contentWidthMm + gapMm) / (itemWidthMm + gapMm))
  );
  const rows = Math.max(
    0,
    Math.floor((contentHeightMm + gapMm) / (itemHeightMm + gapMm))
  );
  return { columns, rows, capacity: columns * rows };
}

function gridForRecordCount(
  count: number,
  maxColumns: number,
  maxRows: number
) {
  let best = { columns: 0, rows: 0, area: Number.POSITIVE_INFINITY };
  for (let columns = 1; columns <= Math.min(count, maxColumns); columns += 1) {
    const rows = Math.ceil(count / columns);
    if (rows > maxRows) continue;
    const area = columns * rows;
    if (
      area < best.area ||
      (area === best.area && columns > best.columns)
    ) {
      best = { columns, rows, area };
    }
  }
  return { columns: best.columns, rows: best.rows };
}

function createPrintLayout(
  category: IdDocumentCategory,
  design: DesignDocument,
  paperSize: string,
  cardWidthMm: number,
  cardHeightMm: number,
  printMarginMm: number
): PrintLayout {
  const isCertificate = category === "certificate";
  const isAdmit = category === "admit";
  const gapMm = 5;
  const designIsLandscape = design.width >= design.height;
  const preferredOrientation = designIsLandscape ? "landscape" : "portrait";

  if (isCertificate || isAdmit) {
    const orientation = preferredOrientation;
    const pagePaddingMm = isAdmit ? 5 : printMarginMm;
    const paperWidth = paperSize === "Letter" ? 279.4 : 297;
    const paperHeight = paperSize === "Letter" ? 215.9 : 210;
    const pageWidthMm = orientation === "landscape" ? paperWidth : paperHeight;
    const pageHeightMm = orientation === "landscape" ? paperHeight : paperWidth;
    const contentWidthMm = pageWidthMm - pagePaddingMm * 2;
    const contentHeightMm = pageHeightMm - pagePaddingMm * 2;
    const designRatio = design.width / design.height;

    if (isCertificate) {
      const itemWidthMm = Math.min(contentWidthMm, contentHeightMm * designRatio);
      const itemHeightMm = itemWidthMm / designRatio;
      const scale = (itemWidthMm * 96) / (25.4 * design.width);

      return {
        pageWidthMm,
        pageHeightMm,
        pagePaddingMm,
        contentWidthMm,
        contentHeightMm,
        itemWidthMm,
        itemHeightMm,
        columns: 1,
        rows: 1,
        recordsPerPage: 1,
        scale,
        offsetXmm: (itemWidthMm - design.width * scale * 25.4 / 96) / 2,
        offsetYmm: (itemHeightMm - design.height * scale * 25.4 / 96) / 2,
        orientation,
        gapMm,
      };
    }

    const naturalWidthMm = (design.width * 25.4) / 96;
    const naturalHeightMm = (design.height * 25.4) / 96;
    const fitScale = Math.min(
      1,
      contentWidthMm / naturalWidthMm,
      contentHeightMm / naturalHeightMm
    );
    const itemWidthMm = naturalWidthMm * fitScale;
    const itemHeightMm = naturalHeightMm * fitScale;
    const grid = gridCapacity(
      itemWidthMm,
      itemHeightMm,
      contentWidthMm,
      contentHeightMm,
      gapMm
    );

    return {
      pageWidthMm,
      pageHeightMm,
      pagePaddingMm,
      contentWidthMm,
      contentHeightMm,
      itemWidthMm,
      itemHeightMm,
      columns: grid.columns,
      rows: grid.rows,
      recordsPerPage: Math.max(1, grid.capacity),
      scale: fitScale,
      offsetXmm: 0,
      offsetYmm: 0,
      orientation,
      gapMm,
    };
  }

  if (paperSize === "Card") {
    const scale = Math.min(
      (cardWidthMm * 96) / (25.4 * design.width),
      (cardHeightMm * 96) / (25.4 * design.height)
    );
    const renderedWidthMm = (design.width * scale * 25.4) / 96;
    const renderedHeightMm = (design.height * scale * 25.4) / 96;

    return {
      pageWidthMm: cardWidthMm,
      pageHeightMm: cardHeightMm,
      pagePaddingMm: 0,
      contentWidthMm: cardWidthMm,
      contentHeightMm: cardHeightMm,
      itemWidthMm: cardWidthMm,
      itemHeightMm: cardHeightMm,
      columns: 1,
      rows: 1,
      recordsPerPage: 1,
      scale,
      offsetXmm: (cardWidthMm - renderedWidthMm) / 2,
      offsetYmm: (cardHeightMm - renderedHeightMm) / 2,
      orientation: cardWidthMm >= cardHeightMm ? "landscape" : "portrait",
      gapMm,
    };
  }

  const pageWidth = paperSize === "Letter" ? 215.9 : 210;
  const pageHeight = paperSize === "Letter" ? 279.4 : 297;
  const margin = Math.min(20, Math.max(0, printMarginMm));
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const landscapeGrid = gridCapacity(
    cardWidthMm,
    cardHeightMm,
    contentHeight,
    contentWidth,
    gapMm
  );
  const portraitGrid = gridCapacity(
    cardWidthMm,
    cardHeightMm,
    contentWidth,
    contentHeight,
    gapMm
  );
  const useLandscape =
    landscapeGrid.capacity > portraitGrid.capacity ||
    (landscapeGrid.capacity === portraitGrid.capacity &&
      cardWidthMm >= cardHeightMm);
  const orientation = useLandscape ? "landscape" : "portrait";
  const pageWidthMm = useLandscape ? pageHeight : pageWidth;
  const pageHeightMm = useLandscape ? pageWidth : pageHeight;
  const contentWidthMm = pageWidthMm - margin * 2;
  const contentHeightMm = pageHeightMm - margin * 2;
  const grid = useLandscape ? landscapeGrid : portraitGrid;
  const scale = Math.min(
    (cardWidthMm * 96) / (25.4 * design.width),
    (cardHeightMm * 96) / (25.4 * design.height)
  );
  const renderedWidthMm = (design.width * scale * 25.4) / 96;
  const renderedHeightMm = (design.height * scale * 25.4) / 96;

  return {
    pageWidthMm,
    pageHeightMm,
    pagePaddingMm: margin,
    contentWidthMm,
    contentHeightMm,
    itemWidthMm: cardWidthMm,
    itemHeightMm: cardHeightMm,
    columns: grid.columns,
    rows: grid.rows,
    recordsPerPage: grid.capacity,
    scale,
    offsetXmm: (cardWidthMm - renderedWidthMm) / 2,
    offsetYmm: (cardHeightMm - renderedHeightMm) / 2,
    orientation,
    gapMm,
  };
}

function groupRecords(
  records: IdDocumentRecord[],
  recordsPerPage: number
) {
  const groups: IdDocumentRecord[][] = [];
  for (let index = 0; index < records.length; index += recordsPerPage) {
    groups.push(records.slice(index, index + recordsPerPage));
  }
  return groups;
}

export default function IdDocumentWorkspace() {
  const [screen, setScreen] = useState<Screen>("dashboard");
  const [panel, setPanel] = useState<Panel>("designs");
  const [category, setCategory] = useState<IdDocumentCategory>("student");
  const [designs, setDesigns] = useState<SavedDesign[]>([]);
  const [jobs, setJobs] = useState<DocumentJob[]>([]);
  const [historyJobs, setHistoryJobs] = useState<DocumentJob[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [jobTotals, setJobTotals] = useState({ job_count: 0, generated_count: 0, failed_count: 0 });
  const [canManageDesigns, setCanManageDesigns] = useState(false);
  const [canViewDocuments, setCanViewDocuments] = useState(false);
  const [databaseError, setDatabaseError] = useState("");
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [editingDesign, setEditingDesign] = useState<SavedDesign | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [designName, setDesignName] = useState("");
  const [selectedDesignId, setSelectedDesignId] = useState("");

  const [records, setRecords] = useState<IdDocumentRecord[]>([]);
  const [admitExaminations, setAdmitExaminations] = useState<
    { id: string; exam_name: string; exam_type_name: string; start_date: string | null; end_date: string | null }[]
  >([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [filters, setFilters] = useState<FilterSet>({});
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [examinationId, setExaminationId] = useState("");
  const [teacherDepartmentId, setTeacherDepartmentId] = useState("");
  const [teacherDesignationId, setTeacherDesignationId] = useState("");
  const [selectedRecords, setSelectedRecords] = useState<Record<string, IdDocumentRecord>>({});

  const [outputRecords, setOutputRecords] = useState<IdDocumentRecord[]>([]);
  const [printMode, setPrintMode] = useState<PrintMode>("bulk");
  const [outputDesign, setOutputDesign] = useState<DesignDocument | null>(null);
  const [outputCategory, setOutputCategory] = useState<IdDocumentCategory>("student");
  const [outputDesignId, setOutputDesignId] = useState<string | null>(null);
  const [outputJobId, setOutputJobId] = useState<string | null>(null);
  const [outputError, setOutputError] = useState("");
  const [includeBack, setIncludeBack] = useState(true);
  const [paperSize, setPaperSize] = useState("A4");
  const [cardWidthMm, setCardWidthMm] = useState(85.6);
  const [cardHeightMm, setCardHeightMm] = useState(54);
  const [printMarginMm, setPrintMarginMm] = useState(8);
  const [printAlignment, setPrintAlignment] = useState<"start" | "center" | "end">("center");
  const [busy, setBusy] = useState(false);

  const categoryDesigns = useMemo(
    () => designs.filter((design) => design.category === category),
    [designs, category]
  );
  const chosenDesign = categoryDesigns.find((design) => design.id === selectedDesignId)
    || categoryDesigns.find((design) => design.is_default)
    || categoryDesigns[0]
    || null;
  const selectedIds = Object.keys(selectedRecords);
  const activeSession = filters.academic_sessions?.find((session) => session.is_active);
  const classOptions = filters.classes || [];
  const sectionOptions = (filters.sections || []).filter(
    (section) => !classId || section.class_id === classId
  );
  const outputLayout = outputDesign
    ? createPrintLayout(
        outputCategory,
        outputDesign,
        paperSize,
        cardWidthMm,
        cardHeightMm,
        printMarginMm
      )
    : null;
  const isStudentCategory = category === "student" || category === "admit" || category === "certificate";

  const refreshDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setDatabaseError("");

    try {
      const designResponse = await fetch("/api/id-documents/designs", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const designResult = await responseJson(designResponse);
      setDesigns(Array.isArray(designResult.designs) ? designResult.designs as SavedDesign[] : []);
      setCanManageDesigns(designResult.can_manage === true);
      const canView = designResult.can_view === true;
      setCanViewDocuments(canView);
      if (canView) {
        const jobResponse = await fetch("/api/id-documents/jobs?page=1&page_size=50", {
          credentials: "same-origin",
          cache: "no-store",
        });
        const jobResult = await responseJson(jobResponse);
        setJobs(Array.isArray(jobResult.jobs) ? jobResult.jobs as DocumentJob[] : []);
        const totals = jobResult.totals as
          | { job_count?: number | string; generated_count?: number | string; failed_count?: number | string }
          | undefined;
        setJobTotals({
          job_count: Number(totals?.job_count || 0),
          generated_count: Number(totals?.generated_count || 0),
          failed_count: Number(totals?.failed_count || 0),
        });
      } else {
        setJobs([]);
        setJobTotals({ job_count: 0, generated_count: 0, failed_count: 0 });
      }
    } catch (cause) {
      setDatabaseError(cause instanceof Error ? cause.message : "Unable to load saved designs.");
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => refreshDashboard());
  }, [refreshDashboard]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchText.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const loadRecords = useCallback(async (signal: AbortSignal) => {
    if (screen !== "manage" || panel !== "records") return;
    setRecordsLoading(true);
    setRecordsError("");

    try {
      if (category === "teacher" || category === "parent") {
        const params = new URLSearchParams({
          category,
          search,
          page: String(page),
          page_size: "25",
        });
        if (teacherDepartmentId) params.set("department_id", teacherDepartmentId);
        if (teacherDesignationId) params.set("designation_id", teacherDesignationId);
        const result = await responseJson(
          await fetch(`/api/id-documents/records?${params}`, {
            credentials: "same-origin",
            cache: "no-store",
            signal,
          })
        );
        setRecords(Array.isArray(result.records) ? result.records as IdDocumentRecord[] : []);
        setTotalRecords(typeof result.total === "number" ? result.total : 0);
        setTotalPages(Math.max(1, Math.ceil(Number(result.total || 0) / 25)));
        setFilters((result.filters as FilterSet | undefined) || {});
      } else if (category === "admit") {
        const params = new URLSearchParams();
        if (sessionId) params.set("academic_session_id", sessionId);
        if (classId) params.set("class_id", classId);
        if (sectionId) params.set("section_id", sectionId);
        if (examinationId) params.set("examination_id", examinationId);
        const result = await responseJson(
          await fetch(`/api/id-documents/admit-cards?${params}`, {
            credentials: "same-origin",
            cache: "no-store",
            signal,
          })
        );
        const sessions = Array.isArray(result.sessions)
          ? result.sessions as NonNullable<FilterSet["academic_sessions"]>
          : [];
        setFilters({
          academic_sessions: sessions,
          classes: Array.isArray(result.classes) ? result.classes as NonNullable<FilterSet["classes"]> : [],
          sections: Array.isArray(result.sections)
            ? result.sections as NonNullable<FilterSet["sections"]>
            : [],
        });
        setAdmitExaminations(Array.isArray(result.examinations)
          ? result.examinations as typeof admitExaminations
          : []);
        setRecords(Array.isArray(result.records) ? result.records as IdDocumentRecord[] : []);
        setTotalRecords(Number(result.total || 0));
        setTotalPages(1);
        if (!sessionId && typeof result.active_session_id === "string") {
          setSessionId(result.active_session_id);
        }
        if (sessions.length === 0) {
          setRecordsError("No academic sessions are available for Admit Card generation.");
        } else if (classId && Array.isArray(result.examinations) && result.examinations.length === 0) {
          setRecordsError("No examinations are configured for this class and academic session.");
        }
        if (Array.isArray(result.missing_ids) && result.missing_ids.length) {
          throw new Error("Some selected students are no longer eligible for this examination.");
        }
      } else {
        const params = new URLSearchParams({
          search,
          page: String(page),
          page_size: "25",
        });
        if (sessionId) params.set("academic_session_id", sessionId);
        if (classId) params.set("class_id", classId);
        if (sectionId) params.set("section_id", sectionId);
        const result = await responseJson(
          await fetch(`/api/students/list?${params}`, {
            credentials: "same-origin",
            cache: "no-store",
            signal,
          })
        );
        const studentRows = Array.isArray(result.students)
          ? result.students as Record<string, unknown>[]
          : [];
        setRecords(studentRows.map(studentRecord));
        const pagination = result.pagination as Record<string, unknown> | undefined;
        const nextTotal = Number(pagination?.total_records || 0);
        setTotalRecords(nextTotal);
        setTotalPages(Math.max(1, Number(pagination?.total_pages || 1)));
        const nextFilters = result.filters as FilterSet | undefined;
        if (nextFilters) {
          setFilters(nextFilters);
          const currentSession = result.academic_session as { id?: string } | undefined;
          if (!sessionId && currentSession?.id) setSessionId(currentSession.id);
        }
      }
    } catch (cause) {
      if (!signal.aborted) {
        setRecordsError(cause instanceof Error ? cause.message : "Unable to load records.");
        setRecords([]);
        setTotalPages(1);
        setTotalRecords(0);
      }
    } finally {
      if (!signal.aborted) setRecordsLoading(false);
    }
  }, [category, classId, examinationId, page, panel, screen, search, sectionId, sessionId, teacherDepartmentId, teacherDesignationId]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => loadRecords(controller.signal));
    return () => controller.abort();
  }, [loadRecords]);

  useEffect(() => {
    if (screen !== "manage" || panel !== "history") return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      category,
      page: String(historyPage),
      page_size: "20",
    });

    void fetch(`/api/id-documents/jobs?${params}`, {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(responseJson)
      .then((result) => {
        setHistoryJobs(Array.isArray(result.jobs) ? result.jobs as DocumentJob[] : []);
        setHistoryTotal(Number(result.total || 0));
        setHistoryLoaded(true);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setRecordsError(cause instanceof Error ? cause.message : "Unable to load print history.");
          setHistoryJobs([]);
          setHistoryTotal(0);
          setHistoryLoaded(true);
        }
      });

    return () => controller.abort();
  }, [category, historyPage, panel, screen]);

  const resetCategoryState = () => {
    setSelectedDesignId("");
    setSelectedRecords({});
    setSearchText("");
    setSearch("");
    setPage(1);
    setSessionId("");
    setClassId("");
    setSectionId("");
    setExaminationId("");
    setTeacherDepartmentId("");
    setTeacherDesignationId("");
    setHistoryPage(1);
    setHistoryLoaded(false);
  };

  const openCategory = (nextCategory: IdDocumentCategory) => {
    resetCategoryState();
    setCategory(nextCategory);
    setPanel("designs");
    setScreen("manage");
  };

  const openStudio = (design: SavedDesign | null) => {
    if (!canManageDesigns) return;
    setEditingDesign(design);
    setStudioOpen(true);
  };

  const createDesign = async () => {
    if (!canManageDesigns) return;
    if (!designName.trim()) {
      setRecordsError("Enter a name for the new design.");
      return;
    }

    setBusy(true);
    setRecordsError("");
    try {
      const result = await responseJson(
        await fetch("/api/id-documents/designs", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            category,
            name: designName.trim(),
            design: starterDesign(category),
          }),
        })
      );
      const saved = result.design as SavedDesign;
      setDesigns((current) => [saved, ...current]);
      setSelectedDesignId(saved.id);
      setDesignName("");
      setEditingDesign(saved);
      setStudioOpen(true);
    } catch (cause) {
      setRecordsError(cause instanceof Error ? cause.message : "Unable to create the design.");
    } finally {
      setBusy(false);
    }
  };

  const deleteDesign = async (design: SavedDesign) => {
    if (!canManageDesigns) return;
    if (!window.confirm(`Delete “${design.name}”? This cannot be undone.`)) return;
    setBusy(true);
    setRecordsError("");
    try {
      await responseJson(
        await fetch("/api/id-documents/designs", {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ id: design.id }),
        })
      );
      setDesigns((current) => current.filter((item) => item.id !== design.id));
      if (selectedDesignId === design.id) setSelectedDesignId("");
    } catch (cause) {
      setRecordsError(cause instanceof Error ? cause.message : "Unable to delete the design.");
    } finally {
      setBusy(false);
    }
  };

  const setDefaultDesign = async (design: SavedDesign) => {
    if (!canManageDesigns) return;
    setBusy(true);
    setRecordsError("");
    try {
      const result = await responseJson(
        await fetch("/api/id-documents/designs", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ id: design.id, category, is_default: true }),
        })
      );
      const saved = result.design as SavedDesign;
      setDesigns((current) =>
        current.map((item) =>
          item.category === category
            ? { ...item, is_default: item.id === saved.id }
            : item
        )
      );
    } catch (cause) {
      setRecordsError(cause instanceof Error ? cause.message : "Unable to set the default design.");
    } finally {
      setBusy(false);
    }
  };

  const toggleRecord = (record: IdDocumentRecord) => {
    if (category === "admit" && record.issues?.length && !selectedRecords[record.id]) {
      setRecordsError(record.issues.join(" "));
      return;
    }
    if (selectedRecords[record.id]) {
      setSelectedRecords((current) => {
        const next = { ...current };
        delete next[record.id];
        return next;
      });
      return;
    }

    if (selectedIds.length >= 500) {
      setRecordsError("Select up to 500 records per generation job.");
      return;
    }

    setRecordsError("");
    setSelectedRecords((current) => ({ ...current, [record.id]: record }));
  };

  const togglePageSelection = () => {
    const selectableRecords = category === "admit"
      ? records.filter((record) => !record.issues?.length)
      : records;
    const pageIsSelected = selectableRecords.length > 0 && selectableRecords.every((record) => selectedRecords[record.id]);
    if (pageIsSelected) {
      setSelectedRecords((current) => {
        const next = { ...current };
        selectableRecords.forEach((record) => delete next[record.id]);
        return next;
      });
      return;
    }

    if (selectedIds.length + selectableRecords.filter((record) => !selectedRecords[record.id]).length > 500) {
      setRecordsError("Selecting this page would exceed the 500-record generation limit.");
      return;
    }

    setRecordsError("");
    setSelectedRecords((current) => ({
      ...current,
      ...Object.fromEntries(selectableRecords.map((record) => [record.id, record])),
    }));
  };

  const startPrintPreview = (mode: PrintMode) => {
    if (!chosenDesign) {
      setRecordsError("Create or select a saved design before previewing documents.");
      return;
    }
    const selected = Object.values(selectedRecords);
    if (category === "admit" && selected.some((record) => record.issues?.length)) {
      setRecordsError("Remove students with missing required admit-card data before previewing.");
      return;
    }
    let designSnapshot = chosenDesign.design;
    if (category === "admit") {
      designSnapshot = {
          ...chosenDesign.design,
          admitContext: {
            academicSessionId: sessionId,
            classId,
            examinationId,
          },
        };
    } else if (category === "student" || category === "certificate") {
      const selectedSessionId = sessionId || activeSession?.id || "";
      if (!selectedSessionId) {
        setRecordsError("Select an academic session before previewing student documents.");
        return;
      }
      designSnapshot = {
        ...chosenDesign.design,
        academicSessionId: selectedSessionId,
      };
    }
    if (selected.length === 0) {
      setRecordsError("Select at least one record.");
      return;
    }
    if (mode === "single" && selected.length !== 1) {
      setRecordsError("Single Print requires exactly one selected record.");
      return;
    }
    if (mode === "bulk" && selected.length < 2) {
      setRecordsError("Bulk Print requires at least two selected records.");
      return;
    }
    if (selected.length > 500) {
      setRecordsError("Select no more than 500 records per generation job.");
      return;
    }
    if (category === "admit" && (!sessionId || !classId || !examinationId)) {
      setRecordsError("Select an academic session, class, and examination before previewing admit cards.");
      return;
    }

    setRecordsError("");
    setOutputRecords(selected);
    setPrintMode(mode);
    setOutputDesign(designSnapshot);
    setOutputDesignId(chosenDesign.id);
    setCardWidthMm(chosenDesign.design.width >= chosenDesign.design.height ? 85.6 : 54);
    setCardHeightMm(chosenDesign.design.width >= chosenDesign.design.height ? 54 : 85.6);
    setOutputCategory(category);
    setPaperSize("A4");
    setPrintMarginMm(8);
    setPrintAlignment("center");
    setIncludeBack(true);
    setOutputJobId(null);
    setOutputError("");
    setScreen("output");
  };

  const reprintJob = async (job: DocumentJob) => {
    setBusy(true);
    setOutputError("");
    try {
      const found: IdDocumentRecord[] = [];
      const ids = job.record_ids || [];
      for (let index = 0; index < ids.length; index += 50) {
        if (job.category === "admit" && !job.design_snapshot.admitContext) {
          throw new Error("This saved job has no examination context and cannot be reprinted.");
        }
        if (
          (job.category === "student" || job.category === "certificate") &&
          !job.design_snapshot.academicSessionId
        ) {
          throw new Error("This saved job has no academic-session context and cannot be reprinted safely.");
        }
        const params = job.category === "admit"
          ? new URLSearchParams({
              ids: ids.slice(index, index + 50).join(","),
              academic_session_id: job.design_snapshot.admitContext?.academicSessionId || "",
              class_id: job.design_snapshot.admitContext?.classId || "",
              examination_id: job.design_snapshot.admitContext?.examinationId || "",
            })
          : new URLSearchParams({
              category: job.category,
              ids: ids.slice(index, index + 50).join(","),
            });
        if (job.category === "student" || job.category === "certificate") {
          params.set("academic_session_id", job.design_snapshot.academicSessionId || "");
        }
        const result = await responseJson(
          await fetch(`${job.category === "admit" ? "/api/id-documents/admit-cards" : "/api/id-documents/records"}?${params}`, {
            credentials: "same-origin",
            cache: "no-store",
          })
        );
        if (Array.isArray(result.records)) found.push(...result.records as IdDocumentRecord[]);
        if (
          job.category === "admit" &&
          Array.isArray(result.records) &&
          (result.records as IdDocumentRecord[]).some((record) => record.issues?.length)
        ) {
          throw new Error("Some saved students no longer have complete examination or enrollment data; the reprint was not started.");
        }
        if (Array.isArray(result.missing_ids) && result.missing_ids.length) {
          throw new Error(`${result.missing_ids.length} saved record(s) are no longer available.`);
        }
        if (!Array.isArray(result.records) || result.records.length !== ids.slice(index, index + 50).length) {
          throw new Error("Some records could not be loaded. No records were omitted from the reprint.");
        }
      }

      if (found.length !== job.selected_count) {
        throw new Error(`Only ${found.length} of ${job.selected_count} records are currently available; reprint was not started.`);
      }

      let printJob = job;
      if (job.design_id) {
        const result = await responseJson(
          await fetch("/api/id-documents/jobs", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              category: job.category,
              design_id: job.design_id,
              design_snapshot: job.design_snapshot,
              record_ids: ids,
              generated_count: found.length,
              failed_count: 0,
            }),
          })
        );
        printJob = result.job as DocumentJob;
        setJobs((current) => [printJob, ...current].slice(0, 50));
        setJobTotals((current) => ({
          ...current,
          job_count: current.job_count + 1,
          generated_count: current.generated_count + found.length,
        }));
      }

      setOutputRecords(found);
      setPrintMode(found.length === 1 ? "single" : "bulk");
      setOutputDesign(job.design_snapshot);
      setOutputDesignId(job.design_id);
      setCardWidthMm(job.design_snapshot.width >= job.design_snapshot.height ? 85.6 : 54);
      setCardHeightMm(job.design_snapshot.width >= job.design_snapshot.height ? 54 : 85.6);
      setOutputCategory(job.category);
      setPaperSize("A4");
      setPrintMarginMm(8);
      setPrintAlignment("center");
      setIncludeBack(true);
      setOutputJobId(printJob.id);
      setScreen("output");
    } catch (cause) {
      setOutputError(cause instanceof Error ? cause.message : "Unable to reprint these records.");
    } finally {
      setBusy(false);
    }
  };

  const selectedSessionOptions = filters.academic_sessions || [];
  const canPrintBack = outputCategory === "student" || outputCategory === "teacher" || outputCategory === "parent" || outputCategory === "admit";

  const printDocuments = async () => {
    setBusy(true);
    setOutputError("");

    try {
      if (!outputLayout || outputLayout.recordsPerPage < 1) {
        throw new Error("The selected document dimensions do not fit on the chosen paper. Reduce the card size or choose Card paper.");
      }

      const deadline = Date.now() + 12_000;
      while (
        document.querySelector(
          '#id-document-print .document-code[data-code-ready="false"]'
        ) &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }

      if (
        document.querySelector(
          '#id-document-print .document-code[data-code-ready="false"]'
        )
      ) {
        throw new Error("Barcode or QR rendering timed out. Check the preview and try again.");
      }

      if (
        document.querySelector(
          '#id-document-print .document-code[data-code-error="true"]'
        )
      ) {
        throw new Error("A barcode or QR code could not be generated. Correct the data field before printing.");
      }

      const images = Array.from(
        document.querySelectorAll<HTMLImageElement>("#id-document-print img")
      );
      await Promise.all(
        images.map(async (image) => {
          if (!image.complete) {
            await new Promise<void>((resolve, reject) => {
              image.addEventListener("load", () => resolve(), { once: true });
              image.addEventListener(
                "error",
                () => reject(new Error("A card image could not be loaded.")),
                { once: true }
              );
            });
          }
          if (image.naturalWidth === 0) {
            throw new Error("A card image could not be loaded. Fix the image before printing.");
          }
          await image.decode();
        })
      );

      if (outputDesign?.backgroundImage) {
        const backgroundImage = new Image();
        backgroundImage.src = outputDesign.backgroundImage;
        await backgroundImage.decode();
      }

      if (!outputJobId) {
        if (!outputDesignId || !outputDesign) {
          throw new Error("The selected saved design is unavailable. Return to records and select a design again.");
        }
        const result = await responseJson(
          await fetch("/api/id-documents/jobs", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              category: outputCategory,
              design_id: outputDesignId,
              design_snapshot: outputDesign,
              record_ids: outputRecords.map((record) => record.id),
              generated_count: outputRecords.length,
              failed_count: 0,
            }),
          })
        );
        const job = result.job as DocumentJob;
        setOutputJobId(job.id);
        setJobs((current) => [job, ...current].slice(0, 50));
        setJobTotals((current) => ({
          ...current,
          job_count: current.job_count + 1,
          generated_count: current.generated_count + outputRecords.length,
        }));
      }

      window.print();
    } catch (cause) {
      setOutputError(cause instanceof Error ? cause.message : "Unable to prepare print output.");
    } finally {
      setBusy(false);
    }
  };

  if (studioOpen) {
    return (
      <DesignStudio
        key={editingDesign?.id || `new-${category}`}
        category={category}
        savedDesign={editingDesign}
        starterDesign={editingDesign?.design || starterDesign(category)}
        onClose={() => {
          setStudioOpen(false);
          setEditingDesign(null);
          void refreshDashboard();
        }}
        onSaved={(saved) => {
          setDesigns((current) => {
            const exists = current.some((item) => item.id === saved.id);
            return exists
              ? current.map((item) => item.id === saved.id ? saved : item)
              : [saved, ...current];
          });
          setSelectedDesignId(saved.id);
        }}
      />
    );
  }

  if (screen === "output" && outputDesign) {
    const outputIcon = categoryIcons[outputCategory];
    const OutputIcon = outputIcon;
    const isAdmitCard = outputCategory === "admit";
    const isDocumentPage = outputCategory === "certificate";
    const layout = outputLayout;
    if (!layout) return null;
    const hasBackDesign = outputDesign.elements.some(
      (element) => element.side === "back" && !element.hidden
    );
    const recordsPerPage = layout?.recordsPerPage || 0;
    const recordGroups = recordsPerPage > 0
      ? groupRecords(outputRecords, recordsPerPage)
      : [];
    const printPages = recordGroups.flatMap((pageRecords, pageIndex) => {
      const grid = gridForRecordCount(
        pageRecords.length,
        layout.columns,
        layout.rows
      );
      const pages: {
        key: string;
        records: IdDocumentRecord[];
        side: "front" | "back";
        columns: number;
        rows: number;
      }[] = [{
        key: `${pageIndex}-front`,
        records: pageRecords,
        side: "front" as const,
        ...grid,
      }];
      if (canPrintBack && includeBack && hasBackDesign) {
        pages.push({
          key: `${pageIndex}-back`,
          records: pageRecords,
          side: "back" as const,
          ...grid,
        });
      }
      return pages;
    });

    return (
      <div className="min-h-screen bg-[#f4f6fa] text-slate-800">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setScreen("manage")} className="inline-flex items-center gap-2 text-sm font-semibold text-[#061D42]">
              <ArrowLeft size={17} /> Back to records
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <OutputIcon size={17} /> {CATEGORY_DETAILS[outputCategory].title}
            </div>
          </div>

          <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold text-[#061D42]">
                  {printMode === "single" ? "Single Print" : "Bulk Print"} preview
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  {outputRecords.length} selected record(s) · {printPages.length} print page(s) · all selected records shown
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canPrintBack && (
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                    <input type="checkbox" checked={includeBack} onChange={(event) => setIncludeBack(event.target.checked)} />
                    {isAdmitCard ? "Print front and back" : "Include back side"}
                  </label>
                )}
                {canPrintBack && !isAdmitCard && (
                  <>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                      Width (mm)
                      <input type="number" min="30" max="200" value={cardWidthMm} onChange={(event) => setCardWidthMm(Math.min(200, Math.max(30, Number(event.target.value) || 30)))} className="w-14 bg-transparent outline-none" />
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                      Height (mm)
                      <input type="number" min="30" max="200" value={cardHeightMm} onChange={(event) => setCardHeightMm(Math.min(200, Math.max(30, Number(event.target.value) || 30)))} className="w-14 bg-transparent outline-none" />
                    </label>
                  </>
                )}
                {paperSize !== "Card" && !isAdmitCard && (
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                    Margin (mm)
                    <input type="number" min="0" max="20" value={printMarginMm} onChange={(event) => setPrintMarginMm(Math.min(20, Math.max(0, Number(event.target.value) || 0)))} className="w-12 bg-transparent outline-none" />
                  </label>
                )}
                {!isAdmitCard && !isDocumentPage && <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                  Alignment
                  <select value={printAlignment} onChange={(event) => setPrintAlignment(event.target.value as "start" | "center" | "end")} className="bg-transparent outline-none">
                    <option value="start">Left</option>
                    <option value="center">Center</option>
                    <option value="end">Right</option>
                  </select>
                </label>}
                {!isAdmitCard && <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium">
                  Paper
                  <select value={paperSize} onChange={(event) => setPaperSize(event.target.value)} className="bg-transparent outline-none">
                    <option>A4</option>
                    <option>Letter</option>
                    {canPrintBack && <option>Card</option>}
                  </select>
                </label>}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void printDocuments()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0b2c5e] disabled:opacity-50"
                >
                  {busy ? <LoaderCircle className="animate-spin" size={16} /> : <Printer size={16} />}
                  Print {printMode === "single" ? "document" : "documents"}
                </button>
              </div>
            </div>
            <div className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-800">
              Your browser print dialog opens. Choose <strong>Save as PDF</strong> to download a PDF. Use the same browser print settings for repeat output.
            </div>
            {isAdmitCard && <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">A4 {layout?.orientation} · for duplex, enable two-sided printing and select flip on short edge. Print in color for the navy and gold design.</div>}
            {outputError && <p className="mt-3 text-sm text-rose-700">{outputError}</p>}
            {outputJobId && <p className="mt-2 text-[11px] text-slate-400">Generation history saved · Job {outputJobId.slice(0, 8)}</p>}
          </section>

        </div>
        {layout && (
          <div
            id="id-document-print"
            className="id-document-print"
            data-category={outputCategory}
            style={{
              width: `${layout.pageWidthMm}mm`,
              "--id-doc-align": printAlignment,
            } as React.CSSProperties}
          >
            {printPages.map((printPage) => (
              <div
                className="id-document-print-page"
                key={printPage.key}
                data-side={printPage.side}
                style={{
                  width: `${layout.pageWidthMm}mm`,
                  height: `${layout.pageHeightMm}mm`,
                  padding: `${layout.pagePaddingMm}mm`,
                }}
              >
                <div
                  className="id-document-print-side"
                  style={{
                    width: `${layout.contentWidthMm}mm`,
                    height: `${layout.contentHeightMm}mm`,
                    gridTemplateColumns: `repeat(${printPage.columns}, ${layout.itemWidthMm}mm)`,
                    gridTemplateRows: `repeat(${printPage.rows}, ${layout.itemHeightMm}mm)`,
                    gap: `${layout.gapMm}mm`,
                    justifyContent: isDocumentPage ? "center" : printAlignment,
                    direction: printPage.side === "back" ? "rtl" : "ltr",
                  }}
                >
                  {printPage.records.map((record) => (
                    <div
                      className="id-document-print-card"
                      key={`${record.id}-${printPage.side}`}
                      style={{
                        width: `${layout.itemWidthMm}mm`,
                        height: `${layout.itemHeightMm}mm`,
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          left: `${layout.offsetXmm}mm`,
                          top: `${layout.offsetYmm}mm`,
                          width: outputDesign.width,
                          height: outputDesign.height,
                          transform: `scale(${layout.scale})`,
                          transformOrigin: "top left",
                          direction: "ltr",
                        }}
                      >
                        <DocumentCard
                          category={outputCategory}
                          design={outputDesign}
                          record={record}
                          side={printPage.side}
                          className="rounded-none shadow-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <style jsx global>{`
          .id-document-print {
            display: flex;
            flex-direction: column;
            gap: 24px;
            color: #17233b;
          }
          .id-document-print-page {
            position: relative;
            display: flex;
            flex: none;
            align-items: center;
            justify-content: center;
            box-sizing: border-box;
            overflow: hidden;
            background: #fff;
            border: 1px solid #cbd5e1;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
            break-inside: avoid;
            page-break-inside: avoid;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .id-document-print-side {
            display: grid;
            box-sizing: border-box;
            align-content: center;
          }
          .id-document-print-card {
            position: relative;
            display: block;
            flex: none;
            overflow: hidden;
            box-sizing: border-box;
            background: #fff;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .id-document-print-card [data-document-category] {
            box-shadow: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          @media print {
            body > * {
              visibility: hidden !important;
            }
            #id-document-print,
            #id-document-print * {
              visibility: visible !important;
            }
            #id-document-print {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              display: block !important;
              background: white !important;
              color: #17233b !important;
            }
            .id-document-print-page {
              margin: 0 !important;
              border: 0 !important;
              box-shadow: none !important;
              break-after: page !important;
              page-break-after: always !important;
            }
            .id-document-print-page:last-child {
              break-after: auto !important;
              page-break-after: auto !important;
            }
            html,
            body {
              background: white !important;
              overflow: visible !important;
            }
          }
        `}</style>
        <style jsx>{`
          @media print {
            @page {
              size: ${paperSize === "Card"
                ? `${layout.pageWidthMm}mm ${layout.pageHeightMm}mm`
                : `${paperSize === "Letter" ? "letter" : "A4"} ${layout.orientation}`};
              margin: 0;
            }
          }
        `}</style>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f6fa] text-slate-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#061D42] text-[#FFA928]"><CreditCard size={22} /></div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#b77712]">TCSS Management</div>
              <div className="text-lg font-extrabold text-[#061D42]">ID Card & Certificate Management</div>
            </div>
          </div>
          <Link href="/" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#061D42] hover:bg-slate-50">Back to dashboard</Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
        {databaseError && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            <CircleAlert className="mt-0.5 shrink-0" size={18} />
            <div>
              <div className="text-sm font-bold">Database migration required</div>
              <p className="mt-1 text-xs leading-5">{databaseError} Saved designs and generation history need the proposed ID document migration to be applied. No migration was run by this implementation.</p>
            </div>
            <button type="button" onClick={() => void refreshDashboard()} className="ml-auto shrink-0 rounded-md px-2 py-1 text-xs font-bold hover:bg-amber-100">Retry</button>
          </div>
        )}

        {screen === "dashboard" ? (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#b77712]"><Sparkles size={14} /> Document centre</div>
                <h1 className="text-2xl font-extrabold text-[#061D42]">Design, generate and print</h1>
                <p className="mt-1 text-sm text-slate-500">A single workspace for identity cards, admit cards and certificates.</p>
              </div>
              <button type="button" onClick={() => void refreshDashboard()} disabled={loadingDashboard} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
                {loadingDashboard ? "Refreshing…" : "Refresh"}
              </button>
            </div>

            <section className={`mb-7 grid gap-3 sm:grid-cols-2 ${canViewDocuments ? "xl:grid-cols-4" : "xl:grid-cols-2"}`}>
              <StatCard label="Saved designs" value={designs.length} icon={FileText} />
              {canViewDocuments && <StatCard label="Generated records" value={jobTotals.generated_count} icon={BadgeCheck} />}
              {canViewDocuments && <StatCard label="Generation jobs" value={jobTotals.job_count} icon={History} />}
              <StatCard label="Design categories" value={5} icon={ShieldCheck} />
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#061D42]">Choose a workspace</h2>
                <span className="text-xs text-slate-400">Five independent design libraries</span>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {categories.map((item) => {
                  const Icon = categoryIcons[item];
                  const count = designs.filter((design) => design.category === item).length;
                  return (
                    <button
                      type="button"
                      key={item}
                      onClick={() => openCategory(item)}
                      className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#ffa928] hover:shadow-md"
                    >
                      <div className="mb-4 flex items-start justify-between">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#061D42] text-[#FFA928]"><Icon size={22} /></div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">{count} design{count === 1 ? "" : "s"}</span>
                      </div>
                      <div className="text-base font-extrabold text-[#061D42]">{CATEGORY_DETAILS[item].title}</div>
                      <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{CATEGORY_DETAILS[item].description}</p>
                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold text-[#061D42]">
                        Open workspace <ArrowRight className="transition group-hover:translate-x-1" size={15} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className={`mt-8 grid gap-5 ${canViewDocuments ? "lg:grid-cols-2" : ""}`}>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between"><h2 className="font-extrabold text-[#061D42]">Recent designs</h2><FileText size={17} className="text-[#b77712]" /></div>
                {designs.length === 0 ? <EmptyState text="Saved designs will appear here." /> : designs.slice(0, 5).map((design) => (
                  <button type="button" key={design.id} onClick={() => {
                    openCategory(design.category);
                    if (canManageDesigns) {
                      setEditingDesign(design);
                      setStudioOpen(true);
                    } else {
                      setSelectedDesignId(design.id);
                    }
                  }} className="flex w-full items-center justify-between border-t border-slate-100 py-3 text-left hover:bg-slate-50">
                    <span><span className="block text-sm font-bold text-slate-700">{design.name}</span><span className="text-xs text-slate-400">{CATEGORY_DETAILS[design.category].shortTitle}</span></span>
                    <span className="text-[10px] text-slate-400">{shortDate(design.updated_at)}</span>
                  </button>
                ))}
              </div>
              {canViewDocuments && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between"><h2 className="font-extrabold text-[#061D42]">Recent generation jobs</h2><Clock3 size={17} className="text-[#b77712]" /></div>
                {jobs.length === 0 ? <EmptyState text="Generated documents will appear here." /> : jobs.slice(0, 5).map((job) => (
                  <div key={job.id} className="flex items-center justify-between border-t border-slate-100 py-3">
                    <span><span className="block text-sm font-bold text-slate-700">{CATEGORY_DETAILS[job.category].shortTitle} · {job.generated_count} generated</span><span className="text-xs text-slate-400">{job.failed_count ? `${job.failed_count} failed` : "Ready to print"}</span></span>
                    <span className="text-[10px] text-slate-400">{shortDate(job.created_at)}</span>
                  </div>
                ))}
              </div>}
            </section>
          </>
        ) : (
          <section>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setScreen("dashboard")} className="rounded-lg p-2 text-slate-500 hover:bg-white" aria-label="Back"><ArrowLeft size={18} /></button>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#b77712]">Independent workspace</div>
                  <h1 className="text-xl font-extrabold text-[#061D42]">{CATEGORY_DETAILS[category].title}</h1>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ["designs", "Designs", FileText],
                  ...(canViewDocuments
                    ? ([
                        ["records", "Select records", Search],
                        ["history", "Print history", History],
                      ] as const)
                    : []),
                ] as const).map(([id, label, Icon]) => (
                  <button type="button" key={id} onClick={() => { setPanel(id); setRecordsError(""); if (id === "history") { setHistoryPage(1); setHistoryLoaded(false); } }} className={classNames("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold", panel === id ? "bg-[#061D42] text-white" : "border border-slate-200 bg-white text-slate-600")}>
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
            </div>

            {recordsError && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{recordsError}</div>}

            {panel === "designs" && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="font-extrabold text-[#061D42]">Saved designs</h2><p className="mt-1 text-xs text-slate-500">Shared templates are stored independently for this category.</p></div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{categoryDesigns.length} saved</span>
                  </div>
                  {categoryDesigns.length === 0 ? (
                    <EmptyState text={canManageDesigns ? "No saved designs yet. Create a new design to open the visual studio." : "No shared designs exist for this category yet."} />
                  ) : (
                    <div className="space-y-2">
                      {categoryDesigns.map((design) => (
                        <div key={design.id} className={classNames("flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3", design.id === selectedDesignId ? "border-[#ffa928] bg-amber-50/40" : "border-slate-100")}>
                          <button type="button" onClick={() => setSelectedDesignId(design.id)} className="min-w-0 flex-1 text-left">
                            <span className="flex items-center gap-2 text-sm font-bold text-slate-700">{design.name}{design.is_default && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-700">Default</span>}</span>
                            <span className="text-[10px] text-slate-400">Updated {shortDate(design.updated_at)}</span>
                          </button>
                          {canManageDesigns && (
                            <div className="flex items-center gap-1">
                              <button type="button" title="Edit design" onClick={() => openStudio(design)} className="rounded-md px-2.5 py-2 text-xs font-semibold text-[#061D42] hover:bg-slate-100">Edit</button>
                              {!design.is_default && <button type="button" title="Set as default" onClick={() => void setDefaultDesign(design)} className="rounded-md px-2 py-2 text-[10px] font-semibold text-slate-500 hover:bg-slate-100">Set default</button>}
                              <button type="button" title="Delete design" onClick={() => void deleteDesign(design)} className="rounded-md px-2 py-2 text-xs text-rose-500 hover:bg-rose-50"><X size={15} /></button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canManageDesigns ? (
                <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-2 flex items-center gap-2 text-sm font-extrabold text-[#061D42]"><Sparkles size={16} className="text-[#b77712]" /> Create a design</div>
                  <p className="mb-4 text-xs leading-5 text-slate-500">Start with a ready-made layout, then drag fields and images in the Design Studio.</p>
                  <label className="block text-xs font-semibold text-slate-600">Design name
                    <input value={designName} onChange={(event) => setDesignName(event.target.value)} maxLength={100} placeholder={`${CATEGORY_DETAILS[category].shortTitle} - Main`} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal outline-none focus:border-[#061D42]" />
                  </label>
                  <button type="button" disabled={busy || !designName.trim()} onClick={() => void createDesign()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0b2c5e] disabled:opacity-50">
                    {busy ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />} Create & open studio
                  </button>
                  <button type="button" disabled={!chosenDesign} onClick={() => chosenDesign && openStudio(chosenDesign)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-[#061D42] hover:bg-slate-50 disabled:opacity-40">
                    <FileText size={15} /> Open selected design
                  </button>
                </div>
                ) : (
                  <div className="h-fit rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm text-blue-900">
                    <div className="font-bold">Shared designs are read-only</div>
                    <p className="mt-2 text-xs leading-5">You can select and use shared designs. Settings management permission is required to create, edit, delete, or change defaults.</p>
                  </div>
                )}
              </div>
            )}

            {panel === "records" && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="font-extrabold text-[#061D42]">Select records</h2><p className="mt-1 text-xs text-slate-500">Search and select records across pages. Up to 500 records per generation job.</p></div>
                  <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">{selectedIds.length} selected</span>
                </div>

                <div className={`mb-4 grid gap-2 ${category === "admit" ? "md:grid-cols-4" : "md:grid-cols-[minmax(220px,1fr)_repeat(3,minmax(140px,0.7fr))]"}`}>
                  {category !== "admit" && <label className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search records..." className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#061D42]" />
                  </label>}
                  {category === "admit" && (
                    <>
                      <select value={sessionId} onChange={(event) => { setSessionId(event.target.value); setClassId(""); setSectionId(""); setExaminationId(""); setSelectedRecords({}); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Academic session">
                        <option value="">Select academic session</option>
                        {selectedSessionOptions.map((session) => <option key={session.id} value={session.id}>{session.session_name}{session.is_active ? " · Active" : ""}</option>)}
                      </select>
                      <select value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(""); setExaminationId(""); setSelectedRecords({}); }} disabled={!sessionId} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Class">
                        <option value="">Select class</option>
                        {classOptions.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
                      </select>
                      <select value={examinationId} onChange={(event) => { setExaminationId(event.target.value); setSectionId(""); setSelectedRecords({}); }} disabled={!classId} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Examination">
                        <option value="">Select examination</option>
                        {admitExaminations.map((item) => <option key={item.id} value={item.id}>{item.exam_name} · {item.exam_type_name || "Exam"}</option>)}
                      </select>
                      <select value={sectionId} onChange={(event) => { setSectionId(event.target.value); setSelectedRecords({}); }} disabled={!examinationId} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Section">
                        <option value="">All sections</option>
                        {sectionOptions.map((item) => <option key={item.id} value={item.id}>{item.section_name}</option>)}
                      </select>
                    </>
                  )}
                  {category !== "admit" && isStudentCategory && (
                    <>
                      <select value={sessionId || activeSession?.id || ""} onChange={(event) => { setSessionId(event.target.value); setClassId(""); setSectionId(""); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                        <option value="">All/active session</option>
                        {selectedSessionOptions.map((session) => <option key={session.id} value={session.id}>{session.session_name}{session.is_active ? " · Active" : ""}</option>)}
                      </select>
                      <select value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(""); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                        <option value="">All classes</option>
                        {classOptions.map((item) => <option key={item.id} value={item.id}>{item.class_name}</option>)}
                      </select>
                      <select value={sectionId} onChange={(event) => { setSectionId(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                        <option value="">All sections</option>
                        {sectionOptions.map((item) => <option key={item.id} value={item.id}>{item.section_name}</option>)}
                      </select>
                    </>
                  )}
                  {category === "teacher" && (
                    <>
                      <select value={teacherDepartmentId} onChange={(event) => { setTeacherDepartmentId(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                        <option value="">All departments</option>
                        {(filters.departments || []).map((item) => <option key={item.id} value={item.id}>{item.department_name}</option>)}
                      </select>
                      <select value={teacherDesignationId} onChange={(event) => { setTeacherDesignationId(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                        <option value="">All designations</option>
                        {(filters.designations || []).map((item) => <option key={item.id} value={item.id}>{item.designation_name}</option>)}
                      </select>
                    </>
                  )}
                  {!isStudentCategory && <div className="flex items-center text-xs text-slate-400">Page {page} · {totalRecords} records</div>}
                </div>

                {recordsError && <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{recordsError}</div>}
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <input type="checkbox" checked={(category === "admit" ? records.filter((record) => !record.issues?.length) : records).length > 0 && (category === "admit" ? records.filter((record) => !record.issues?.length) : records).every((record) => selectedRecords[record.id])} onChange={togglePageSelection} />
                    {category === "admit" ? `Select all eligible students (${records.filter((record) => !record.issues?.length).length})` : `Select all on this page (${records.length})`}
                  </label>
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      setSelectedRecords({});
                      setRecordsError("");
                    }}
                    className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Clear selection
                  </button>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                    Design
                    <select value={chosenDesign?.id || ""} onChange={(event) => setSelectedDesignId(event.target.value)} className="max-w-[230px] rounded-md border border-slate-200 bg-white px-2 py-1.5">
                      <option value="">Choose design</option>
                      {categoryDesigns.map((design) => <option key={design.id} value={design.id}>{design.name}{design.is_default ? " (Default)" : ""}</option>)}
                    </select>
                  </label>
                </div>

                {recordsLoading ? (
                  <div className="flex justify-center py-12"><LoaderCircle className="animate-spin text-[#061D42]" size={24} /></div>
                ) : records.length === 0 ? (
                  <EmptyState text={recordsError ? "Records could not be loaded." : "No records found for this search and filter."} />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {records.map((record) => (
                      <label key={record.id} className={`flex items-center gap-3 py-3 hover:bg-slate-50 ${category === "admit" && record.issues?.length ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                        <input type="checkbox" disabled={category === "admit" && Boolean(record.issues?.length)} checked={Boolean(selectedRecords[record.id])} onChange={() => toggleRecord(record)} />
                        {record.photoUrl ? (
                          // Existing photos are served from the configured school data source.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={record.photoUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-[#061D42]"><UserRound size={16} /></span>
                        )}
                        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-700">{record.label}{category === "admit" && record.issues?.length ? <span className="mt-1 block text-xs font-normal text-rose-700">{record.issues.join(" ")}</span> : null}</span>
                        <span className="text-right text-[10px] text-slate-400">{category === "admit" ? `Roll: ${record.fields.roll_number || "—"} · ${record.fields.class_name || ""}${record.fields.section_name ? ` / ${record.fields.section_name}` : ""}` : record.fields.class_name || record.fields.designation || record.fields.family_id || ""}</span>
                      </label>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-500">Page {page} of {totalPages} · {totalRecords} records</span>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={page <= 1 || recordsLoading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-40">Previous</button>
                    <button type="button" disabled={page >= totalPages || recordsLoading} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-40">Next</button>
                    <button type="button" disabled={busy || selectedIds.length !== 1 || !chosenDesign} onClick={() => startPrintPreview("single")} className="inline-flex items-center gap-2 rounded-lg border border-[#061D42] px-4 py-2 text-xs font-bold text-[#061D42] disabled:opacity-40">
                      <Printer size={15} /> Single Print
                    </button>
                    <button type="button" disabled={busy || selectedIds.length < 2 || !chosenDesign} onClick={() => startPrintPreview("bulk")} className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">
                      <Printer size={15} /> Bulk Print {selectedIds.length > 1 ? `(${selectedIds.length})` : ""}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {panel === "history" && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="font-extrabold text-[#061D42]">Print history</h2><p className="mt-1 text-xs text-slate-500">Reprint reloads only the saved record IDs that are still accessible under your current permissions.</p></div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{historyTotal} jobs</span>
                </div>
                {!historyLoaded ? (
                  <div className="flex justify-center py-10"><LoaderCircle className="animate-spin text-[#061D42]" size={22} /></div>
                ) : historyJobs.length === 0 ? <EmptyState text="No generation history for this category." /> : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-xs">
                      <thead><tr className="border-b border-slate-100 text-slate-400"><th className="pb-3 font-semibold">Date</th><th className="pb-3 font-semibold">Design</th><th className="pb-3 font-semibold">Records</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 text-right font-semibold">Action</th></tr></thead>
                      <tbody>
                        {historyJobs.map((job) => (
                          <tr key={job.id} className="border-b border-slate-50">
                            <td className="py-3 text-slate-600">{shortDate(job.created_at)}</td>
                            <td className="py-3 font-semibold text-slate-700">{designs.find((item) => item.id === job.design_id)?.name || "Saved design snapshot"}</td>
                            <td className="py-3 text-slate-600">{job.generated_count} / {job.selected_count}{job.failed_count ? ` · ${job.failed_count} failed` : ""}</td>
                            <td className="py-3"><span className={classNames("rounded-full px-2 py-1 text-[10px] font-bold", job.status === "generated" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{job.status}</span></td>
                            <td className="py-3 text-right"><button type="button" disabled={busy} onClick={() => void reprintJob(job)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-40">{busy ? <LoaderCircle className="animate-spin" size={13} /> : <Printer size={13} />} {job.selected_count === 1 ? "Single Print" : "Bulk Print"}</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {historyTotal > 20 && (
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                    <span>Page {historyPage} of {Math.ceil(historyTotal / 20)}</span>
                    <div className="flex gap-2">
                      <button type="button" disabled={historyPage <= 1} onClick={() => { setHistoryLoaded(false); setHistoryPage((value) => Math.max(1, value - 1)); }} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Previous</button>
                      <button type="button" disabled={historyPage >= Math.ceil(historyTotal / 20)} onClick={() => { setHistoryLoaded(false); setHistoryPage((value) => Math.min(Math.ceil(historyTotal / 20), value + 1)); }} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Next</button>
                    </div>
                  </div>
                )}
                {outputError && <p className="mt-3 text-sm text-rose-700">{outputError}</p>}
              </div>
            )}

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 text-blue-900">
                <ShieldCheck size={18} className="mt-0.5 shrink-0" />
                <p className="text-xs leading-5">Generation and saved-design APIs require an authenticated active Super Admin. Student records continue to use the existing student-view permission and Supabase RLS.</p>
              </div>
              {(category === "admit" || category === "certificate") && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
                  <CircleAlert size={18} className="mt-0.5 shrink-0" />
                  <p className="text-xs leading-5">
                    {category === "admit"
                      ? "Admit cards use the existing examination, subject timetable, and active student enrollment records. Examination centre is not present in the confirmed schema; no centre value is invented."
                      : "Certificate type, achievement, issue number, principal signature, stamp and verification fields are not evidenced in the checked-in project. Student fields are available; those values are not fabricated."}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

    </main>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof FileText;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div><div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</div><div className="mt-1 text-2xl font-extrabold text-[#061D42]">{value}</div></div>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-[#b77712]"><Icon size={20} /></div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400">
      {text}
    </div>
  );
}
