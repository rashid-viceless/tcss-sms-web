import {
  CATEGORY_FIELDS,
  ID_DOCUMENT_CATEGORIES,
  type DesignDocument,
  type DesignElement,
  type IdDocumentCategory,
} from "@/lib/id-documents";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const colors = new Set([
  "transparent",
  "white",
  "black",
  "navy",
  "gold",
  "red",
  "blue",
  "green",
]);

function isColor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (colors.has(value.toLowerCase()) ||
      /^#[0-9a-f]{3,8}$/i.test(value) ||
      /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*[\d.]+)?\s*\)$/i.test(
        value
      ))
  );
}

function isImageData(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 700_000 &&
    /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value)
  );
}

function boundedNumber(
  value: unknown,
  minimum: number,
  maximum: number
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function normalizeElement(
  category: IdDocumentCategory,
  value: unknown
): DesignElement | null {
  if (!isObject(value)) return null;

  const { id, type, side, x, y, width, height } = value;
  const validTypes = [
    "text",
    "field",
    "photo",
    "image",
    "shape",
    "barcode",
    "qr",
  ];

  if (
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,60}$/.test(id) ||
    typeof type !== "string" ||
    !validTypes.includes(type) ||
    (side !== "front" && side !== "back") ||
    !boundedNumber(x, 0, 2000) ||
    !boundedNumber(y, 0, 2000) ||
    !boundedNumber(width, 1, 2000) ||
    !boundedNumber(height, 1, 2000)
  ) {
    return null;
  }

  const element: DesignElement = {
    id,
    type: type as DesignElement["type"],
    side,
    x,
    y,
    width,
    height,
  };

  if (type === "field" || type === "photo" || type === "barcode" || type === "qr") {
    const field = value.field;
    const availableField = CATEGORY_FIELDS[category].some(
      (item) => item.key === field && item.available
    );

    if (typeof field !== "string" || !availableField) return null;
    element.field = field;
  }

  if (type === "text") {
    if (typeof value.text !== "string" || value.text.length > 500) return null;
    element.text = value.text;
  }

  if (type === "image") {
    if (!isImageData(value.src)) return null;
    element.src = value.src;
  }

  if (value.color !== undefined) {
    if (!isColor(value.color)) return null;
    element.color = value.color;
  }

  if (value.background !== undefined) {
    if (!isColor(value.background)) return null;
    element.background = value.background;
  }

  if (value.fontFamily !== undefined) {
    const families = [
      "Arial",
      "Georgia",
      "Verdana",
      "Tahoma",
      "Times New Roman",
      "Courier New",
    ];
    if (
      typeof value.fontFamily !== "string" ||
      !families.includes(value.fontFamily)
    ) {
      return null;
    }
    element.fontFamily = value.fontFamily;
  }

  if (value.fontSize !== undefined) {
    if (!boundedNumber(value.fontSize, 6, 96)) return null;
    element.fontSize = value.fontSize;
  }

  if (value.fontWeight !== undefined) {
    if (value.fontWeight !== "normal" && value.fontWeight !== "bold") {
      return null;
    }
    element.fontWeight = value.fontWeight;
  }

  if (value.align !== undefined) {
    if (!["left", "center", "right"].includes(String(value.align))) return null;
    element.align = value.align as DesignElement["align"];
  }

  if (value.letterSpacing !== undefined) {
    if (!boundedNumber(value.letterSpacing, -5, 20)) return null;
    element.letterSpacing = value.letterSpacing;
  }

  if (value.rotation !== undefined) {
    if (!boundedNumber(value.rotation, -360, 360)) return null;
    element.rotation = value.rotation;
  }

  if (value.borderRadius !== undefined) {
    if (!boundedNumber(value.borderRadius, 0, 2000)) return null;
    element.borderRadius = value.borderRadius;
  }

  if (value.locked !== undefined) {
    if (typeof value.locked !== "boolean") return null;
    element.locked = value.locked;
  }

  if (value.hidden !== undefined) {
    if (typeof value.hidden !== "boolean") return null;
    element.hidden = value.hidden;
  }

  return element;
}

export function normalizeDesign(
  category: IdDocumentCategory,
  value: unknown
): DesignDocument | null {
  if (!isObject(value)) return null;

  if (
    !boundedNumber(value.width, 120, 2000) ||
    !boundedNumber(value.height, 120, 2000) ||
    !isColor(value.frontBackground) ||
    !isColor(value.backBackground) ||
    !Array.isArray(value.elements) ||
    value.elements.length > 100
  ) {
    return null;
  }

  const elements = value.elements.map((item) =>
    normalizeElement(category, item)
  );

  if (elements.some((element) => element === null)) return null;

  const result: DesignDocument = {
    width: value.width,
    height: value.height,
    frontBackground: value.frontBackground,
    backBackground: value.backBackground,
    elements: elements as DesignElement[],
  };

  if (value.academicSessionId !== undefined) {
    if (
      (category !== "student" && category !== "certificate") ||
      typeof value.academicSessionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value.academicSessionId
      )
    ) {
      return null;
    }
    result.academicSessionId = value.academicSessionId;
  }

  if (value.admitContext !== undefined && category !== "admit") return null;

  if (value.cornerRadius !== undefined) {
    if (!boundedNumber(value.cornerRadius, 0, 100)) return null;
    result.cornerRadius = value.cornerRadius;
  }

  if (value.borderColor !== undefined) {
    if (!isColor(value.borderColor)) return null;
    result.borderColor = value.borderColor;
  }

  if (value.borderWidth !== undefined) {
    if (!boundedNumber(value.borderWidth, 0, 20)) return null;
    result.borderWidth = value.borderWidth;
  }

  if (value.backgroundImage !== undefined) {
    if (!isImageData(value.backgroundImage)) return null;
    result.backgroundImage = value.backgroundImage;
  }

  if (category === "admit" && value.admitContext !== undefined) {
    if (
      !isObject(value.admitContext) ||
      typeof value.admitContext.academicSessionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.admitContext.academicSessionId) ||
      typeof value.admitContext.classId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.admitContext.classId) ||
      typeof value.admitContext.examinationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.admitContext.examinationId)
    ) {
      return null;
    }
    result.admitContext = {
      academicSessionId: value.admitContext.academicSessionId,
      classId: value.admitContext.classId,
      examinationId: value.admitContext.examinationId,
    };
  }

  return result;
}

export function isDocumentCategory(
  value: unknown
): value is IdDocumentCategory {
  return (
    typeof value === "string" &&
    (ID_DOCUMENT_CATEGORIES as readonly string[]).includes(value)
  );
}
