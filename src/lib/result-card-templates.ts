export type ResultCardOrientation = "portrait" | "landscape";
export type ResultCardElementType =
  | "field"
  | "text"
  | "image"
  | "student_photo"
  | "subject_table"
  | "shape";

export type ResultCardField =
  | "school_name"
  | "student_name"
  | "roll_number"
  | "admission_number"
  | "section_name"
  | "exam_name"
  | "start_date"
  | "end_date"
  | "result_date"
  | "overall_status"
  | "obtained_marks"
  | "total_marks"
  | "percentage"
  | "grade";

export type ResultCardElement = {
  id: string;
  type: ResultCardElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  field?: ResultCardField;
  src?: string;
  fontSize: number;
  fontWeight: "normal" | "bold";
  color: string;
  backgroundColor: string;
  textAlign: "left" | "center" | "right";
  borderColor: string;
  borderWidth: number;
};

export type ResultCardLayout = {
  version: 1;
  elements: ResultCardElement[];
};

export type ResultCardTemplate = {
  id: string;
  template_name: string;
  orientation: ResultCardOrientation;
  layout: ResultCardLayout;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export const RESULT_CARD_FIELDS: Array<{
  field: ResultCardField;
  label: string;
}> = [
  { field: "school_name", label: "School name" },
  { field: "student_name", label: "Student name" },
  { field: "roll_number", label: "Roll number" },
  { field: "admission_number", label: "Admission number" },
  { field: "section_name", label: "Section" },
  { field: "exam_name", label: "Examination name" },
  { field: "start_date", label: "Examination start date" },
  { field: "end_date", label: "Examination end date" },
  { field: "result_date", label: "Result date" },
  { field: "overall_status", label: "Overall result status" },
  { field: "obtained_marks", label: "Final obtained marks" },
  { field: "total_marks", label: "Final total marks" },
  { field: "percentage", label: "Final percentage" },
  { field: "grade", label: "Final grade" },
];

const fieldSet = new Set<string>(RESULT_CARD_FIELDS.map(({ field }) => field));
const elementTypes = new Set<string>([
  "field",
  "text",
  "image",
  "student_photo",
  "subject_table",
  "shape",
]);
const colorPattern = /^#[0-9a-f]{6}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isResultCardOrientation(
  value: unknown
): value is ResultCardOrientation {
  return value === "portrait" || value === "landscape";
}

export function validateResultCardLayout(
  value: unknown
): value is ResultCardLayout {
  if (
    !isObject(value) ||
    value.version !== 1 ||
    !Array.isArray(value.elements) ||
    value.elements.length > 80
  ) {
    return false;
  }

  const ids = new Set<string>();
  let subjectTableCount = 0;
  return value.elements.every((candidate) => {
    if (!isObject(candidate)) return false;
    const element = candidate;
    const numericFields = ["x", "y", "width", "height", "fontSize", "borderWidth"];
    if (
      Object.keys(element).some(
        (key) =>
          ![
            "id", "type", "x", "y", "width", "height", "text", "field",
            "src", "fontSize", "fontWeight", "color", "backgroundColor",
            "textAlign", "borderColor", "borderWidth",
          ].includes(key)
      ) ||
      typeof element.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(element.id) ||
      ids.has(element.id) ||
      typeof element.type !== "string" ||
      !elementTypes.has(element.type) ||
      !numericFields.every(
        (key) =>
          typeof element[key] === "number" &&
          Number.isFinite(element[key])
      )
    ) {
      return false;
    }

    ids.add(element.id);
    if (element.type === "subject_table" && ++subjectTableCount > 1) {
      return false;
    }
    if (
      (element.x as number) < 0 ||
      (element.y as number) < 0 ||
      (element.width as number) <= 0 ||
      (element.height as number) <= 0 ||
      (element.x as number) + (element.width as number) > 100 ||
      (element.y as number) + (element.height as number) > 100 ||
      (element.type === "subject_table" &&
        ((element.height as number) < 12 || (element.width as number) < 60)) ||
      (element.fontSize as number) < 6 ||
      (element.fontSize as number) > 48 ||
      (element.borderWidth as number) < 0 ||
      (element.borderWidth as number) > 4 ||
      typeof element.fontWeight !== "string" ||
      !["normal", "bold"].includes(element.fontWeight) ||
      typeof element.textAlign !== "string" ||
      !["left", "center", "right"].includes(element.textAlign) ||
      typeof element.color !== "string" ||
      !colorPattern.test(element.color) ||
      typeof element.backgroundColor !== "string" ||
      !(
        element.backgroundColor === "transparent" ||
        colorPattern.test(element.backgroundColor)
      ) ||
      typeof element.borderColor !== "string" ||
      !colorPattern.test(element.borderColor)
    ) {
      return false;
    }

    if (
      element.text !== undefined &&
      (typeof element.text !== "string" || element.text.length > 500)
    ) {
      return false;
    }
    if (
      element.field !== undefined &&
      (typeof element.field !== "string" || !fieldSet.has(element.field))
    ) {
      return false;
    }
    if (
      element.type === "field" &&
      (typeof element.field !== "string" || !fieldSet.has(element.field))
    ) {
      return false;
    }
    if (element.type === "text" && typeof element.text !== "string") return false;
    if (
      element.type === "image" &&
      (typeof element.src !== "string" ||
        element.src.length > 500 ||
          !/^\/(?!\/)/.test(element.src))
    ) {
      return false;
    }
    return true;
  });
}

export function createResultCardElement(
  type: ResultCardElementType,
  values: Partial<ResultCardElement> = {}
): ResultCardElement {
  const dimensions: Record<
    ResultCardElementType,
    { width: number; height: number }
  > = {
    field: { width: 30, height: 5 },
    text: { width: 30, height: 5 },
    image: { width: 12, height: 10 },
    student_photo: { width: 15, height: 18 },
    subject_table: { width: 90, height: 42 },
    shape: { width: 25, height: 5 },
  };
  return {
    id: crypto.randomUUID(),
    type,
    x: 5,
    y: 5,
    ...dimensions[type],
    fontSize: 10,
    fontWeight: "normal",
    color: "#17233B",
    backgroundColor: "transparent",
    textAlign: "left",
    borderColor: "#CBD5E1",
    borderWidth: 0,
    ...values,
  };
}

export function createStarterResultCardLayout(): ResultCardLayout {
  return {
    version: 1,
    elements: [
      createResultCardElement("image", {
        x: 5, y: 3, width: 11, height: 10, src: "/logo.png",
      }),
      createResultCardElement("field", {
        x: 18, y: 4, width: 77, height: 6, field: "school_name",
        fontSize: 19, fontWeight: "bold", color: "#061D42",
      }),
      createResultCardElement("field", {
        x: 18, y: 11, width: 77, height: 6, field: "exam_name",
        fontSize: 15, fontWeight: "bold", color: "#061D42",
      }),
      createResultCardElement("field", {
        x: 18, y: 17, width: 77, height: 4, field: "start_date",
        fontSize: 9, color: "#475569",
      }),
      createResultCardElement("student_photo", {
        x: 83, y: 22, width: 12, height: 15,
        borderWidth: 1, backgroundColor: "#F1F5F9",
      }),
      createResultCardElement("field", {
        x: 5, y: 23, width: 75, height: 5, field: "student_name",
        fontSize: 14, fontWeight: "bold", color: "#061D42",
      }),
      createResultCardElement("field", {
        x: 5, y: 29, width: 36, height: 4, field: "admission_number",
        fontSize: 9,
      }),
      createResultCardElement("field", {
        x: 43, y: 29, width: 34, height: 4, field: "roll_number",
        fontSize: 9,
      }),
      createResultCardElement("field", {
        x: 5, y: 34, width: 36, height: 4, field: "section_name",
        fontSize: 9,
      }),
      createResultCardElement("field", {
        x: 43, y: 34, width: 37, height: 4, field: "overall_status",
        fontSize: 10, fontWeight: "bold", color: "#061D42",
      }),
      createResultCardElement("subject_table", {
        x: 5, y: 41, width: 90, height: 42, fontSize: 8,
      }),
      createResultCardElement("field", {
        x: 5, y: 85, width: 43, height: 5, field: "obtained_marks",
        fontSize: 10, fontWeight: "bold",
      }),
      createResultCardElement("field", {
        x: 51, y: 85, width: 43, height: 5, field: "total_marks",
        fontSize: 10, fontWeight: "bold",
      }),
      createResultCardElement("field", {
        x: 5, y: 91, width: 43, height: 5, field: "percentage",
        fontSize: 10,
      }),
      createResultCardElement("field", {
        x: 51, y: 91, width: 43, height: 5, field: "grade",
        fontSize: 10,
      }),
    ],
  };
}
