export const ID_DOCUMENT_CATEGORIES = [
  "student",
  "teacher",
  "parent",
  "admit",
  "certificate",
] as const;

export type IdDocumentCategory = (typeof ID_DOCUMENT_CATEGORIES)[number];
export type DesignSide = "front" | "back";

export type DesignElement = {
  id: string;
  type: "text" | "field" | "photo" | "image" | "shape" | "barcode" | "qr";
  side: DesignSide;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  field?: string;
  src?: string;
  color?: string;
  background?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: "normal" | "bold";
  align?: "left" | "center" | "right";
  letterSpacing?: number;
  rotation?: number;
  borderRadius?: number;
  locked?: boolean;
  hidden?: boolean;
};

export type DesignDocument = {
  width: number;
  height: number;
  frontBackground: string;
  backBackground: string;
  backgroundImage?: string;
  cornerRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  elements: DesignElement[];
  academicSessionId?: string;
  admitContext?: {
    academicSessionId: string;
    classId: string;
    examinationId: string;
  };
};

export type SavedDesign = {
  id: string;
  category: IdDocumentCategory;
  name: string;
  design: DesignDocument;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type IdDocumentRecord = {
  id: string;
  label: string;
  fields: Record<string, string>;
  photoUrl?: string | null;
  fatherPhotoUrl?: string | null;
  issues?: string[];
};

export type DocumentJob = {
  id: string;
  category: IdDocumentCategory;
  design_id: string | null;
  status: "generated" | "partial";
  selected_count: number;
  generated_count: number;
  failed_count: number;
  record_ids: string[];
  design_snapshot: DesignDocument;
  created_at: string;
};

export const CATEGORY_DETAILS: Record<
  IdDocumentCategory,
  { title: string; shortTitle: string; description: string; icon: string }
> = {
  student: {
    title: "Student ID Card",
    shortTitle: "Student ID",
    description: "Design, generate and print student identity cards.",
    icon: "graduation",
  },
  teacher: {
    title: "Teacher ID Card",
    shortTitle: "Teacher ID",
    description: "Create staff identity cards with verified staff details.",
    icon: "teacher",
  },
  parent: {
    title: "Parents ID Card",
    shortTitle: "Parents ID",
    description: "Prepare family and guardian identification cards.",
    icon: "family",
  },
  admit: {
    title: "Admit Card",
    shortTitle: "Admit Card",
    description: "Prepare student admit-card layouts for examinations.",
    icon: "exam",
  },
  certificate: {
    title: "Certificate",
    shortTitle: "Certificate",
    description: "Design certificates and prepare student selections.",
    icon: "certificate",
  },
};

export const CATEGORY_FIELDS: Record<
  IdDocumentCategory,
  { key: string; label: string; available: boolean }[]
> = {
  student: [
    { key: "student_name", label: "Student name", available: true },
    { key: "admission_number", label: "Admission number", available: true },
    { key: "father_name", label: "Father name", available: true },
    { key: "mother_name", label: "Mother name", available: true },
    { key: "class_name", label: "Class", available: true },
    { key: "section_name", label: "Section", available: true },
    { key: "academic_session", label: "Academic session", available: true },
    { key: "date_of_birth", label: "Date of birth", available: true },
    { key: "blood_group", label: "Blood group", available: true },
    { key: "phone", label: "Family contact number", available: true },
    { key: "student_photo", label: "Student photo", available: true },
    { key: "school_name", label: "School name", available: false },
    { key: "school_logo", label: "School logo", available: false },
  ],
  teacher: [
    { key: "teacher_name", label: "Teacher name", available: true },
    { key: "teacher_id", label: "Teacher ID", available: true },
    { key: "designation", label: "Designation", available: true },
    { key: "department", label: "Department", available: true },
    { key: "joining_date", label: "Joining date", available: true },
    { key: "phone", label: "Contact number", available: true },
    { key: "email", label: "Email", available: true },
    { key: "teacher_photo", label: "Teacher photo", available: true },
    { key: "school_name", label: "School name", available: false },
    { key: "school_logo", label: "School logo", available: false },
  ],
  parent: [
    { key: "father_name", label: "Father name", available: true },
    { key: "mother_name", label: "Mother name", available: true },
    { key: "family_id", label: "Family ID", available: true },
    { key: "father_mobile", label: "Father's mobile", available: true },
    { key: "mother_mobile", label: "Mother's mobile", available: true },
    { key: "address", label: "Address", available: true },
    { key: "linked_student", label: "Linked students", available: true },
    { key: "student_class", label: "Linked student classes", available: true },
    { key: "linked_children", label: "Linked children (IDs and classes)", available: true },
    { key: "family_photo", label: "Family photo", available: true },
    { key: "school_name", label: "School name", available: false },
    { key: "school_logo", label: "School logo", available: false },
  ],
  admit: [
    { key: "student_name", label: "Student name", available: true },
    { key: "admission_number", label: "Admission number", available: true },
    { key: "student_id", label: "Student ID", available: true },
    { key: "class_name", label: "Class", available: true },
    { key: "section_name", label: "Section", available: true },
    { key: "academic_session", label: "Academic session", available: true },
    { key: "student_photo", label: "Student photo", available: true },
    { key: "date_of_birth", label: "Date of birth", available: true },
    { key: "gender", label: "Gender", available: true },
    { key: "father_name", label: "Father name", available: true },
    { key: "father_photo", label: "Father photo", available: true },
    { key: "examination_name", label: "Examination name", available: true },
    { key: "examination_type", label: "Examination type", available: true },
    { key: "examination_start_date", label: "Examination start date", available: true },
    { key: "examination_end_date", label: "Examination end date", available: true },
    { key: "examination_schedule", label: "Subject timetable", available: true },
    { key: "roll_number", label: "Roll number", available: true },
    { key: "admit_qr_payload", label: "Admit card QR code", available: true },
  ],
  certificate: [
    { key: "student_name", label: "Student name", available: true },
    { key: "admission_number", label: "Admission number", available: true },
    { key: "father_name", label: "Father name", available: true },
    { key: "class_name", label: "Class", available: true },
    { key: "section_name", label: "Section", available: true },
    { key: "academic_session", label: "Academic session", available: true },
    { key: "date_of_birth", label: "Date of birth", available: true },
    { key: "admission_date", label: "Admission date", available: true },
    { key: "student_photo", label: "Student photo", available: true },
    { key: "certificate_title", label: "Certificate title", available: false },
    { key: "achievement", label: "Achievement", available: false },
    { key: "issue_date", label: "Issue date", available: false },
    { key: "certificate_number", label: "Certificate number", available: false },
    { key: "principal_name", label: "Principal name", available: false },
    { key: "signature", label: "Signature", available: false },
    { key: "school_stamp", label: "School stamp", available: false },
    { key: "verification_code", label: "Verification code", available: false },
  ],
};

export const DEFAULT_DESIGN: DesignDocument = {
  width: 340,
  height: 215,
  frontBackground: "#ffffff",
  backBackground: "#f8fafc",
  cornerRadius: 8,
  borderColor: "#cbd5e1",
  borderWidth: 1,
  elements: [
    {
      id: "school-title",
      type: "text",
      side: "front",
      x: 16,
      y: 12,
      width: 300,
      height: 26,
      text: "THE CREATIVE SCHOOLING SYSTEM",
      color: "#061d42",
      fontFamily: "Arial",
      fontSize: 13,
      fontWeight: "bold",
      align: "center",
    },
    {
      id: "student-photo",
      type: "photo",
      side: "front",
      x: 16,
      y: 52,
      width: 78,
      height: 96,
      field: "student_photo",
      borderRadius: 8,
    },
    {
      id: "student-name",
      type: "field",
      side: "front",
      x: 108,
      y: 55,
      width: 210,
      height: 30,
      field: "student_name",
      color: "#061d42",
      fontFamily: "Arial",
      fontSize: 16,
      fontWeight: "bold",
      align: "left",
    },
    {
      id: "admission-number",
      type: "field",
      side: "front",
      x: 108,
      y: 94,
      width: 210,
      height: 24,
      field: "admission_number",
      color: "#334155",
      fontFamily: "Arial",
      fontSize: 12,
      align: "left",
    },
    {
      id: "class-section",
      type: "field",
      side: "front",
      x: 108,
      y: 124,
      width: 210,
      height: 24,
      field: "class_name",
      color: "#334155",
      fontFamily: "Arial",
      fontSize: 12,
      align: "left",
    },
    {
      id: "gold-rule",
      type: "shape",
      side: "front",
      x: 16,
      y: 176,
      width: 308,
      height: 4,
      background: "#ffa928",
      borderRadius: 2,
    },
  ],
};
