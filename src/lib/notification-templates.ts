export const NOTIFICATION_CHANNELS = ["sms", "whatsapp", "in_app"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_CATEGORIES = [
  "general",
  "student",
  "attendance",
  "fees",
  "results",
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export type NotificationPlaceholder =
  | "student_name"
  | "student_id"
  | "father_name"
  | "father_mobile"
  | "class_name"
  | "section_name"
  | "fee_amount"
  | "due_date"
  | "paid_amount"
  | "receipt_number"
  | "exam_name"
  | "result_grade"
  | "attendance_date"
  | "school_name";

export type NotificationTemplate = {
  id: string;
  template_name: string;
  channel: NotificationChannel;
  category: NotificationCategory;
  title: string | null;
  body: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type PlaceholderDefinition = {
  key: NotificationPlaceholder;
  label: string;
  source: string;
  categories: NotificationCategory[];
};

const allStudentCategories: NotificationCategory[] = [
  "student",
  "attendance",
  "fees",
  "results",
];

export const NOTIFICATION_PLACEHOLDERS: PlaceholderDefinition[] = [
  {
    key: "school_name",
    label: "School name",
    source: "TCSS application brand",
    categories: [...NOTIFICATION_CATEGORIES],
  },
  {
    key: "student_name",
    label: "Student name",
    source: "students.first_name + students.last_name",
    categories: allStudentCategories,
  },
  {
    key: "student_id",
    label: "Student ID / admission number",
    source: "students.admission_number (display ID; not internal UUID)",
    categories: allStudentCategories,
  },
  {
    key: "father_name",
    label: "Father name",
    source: "families.father_name via students.family_id",
    categories: allStudentCategories,
  },
  {
    key: "father_mobile",
    label: "Father mobile",
    source: "families.father_mobile via students.family_id",
    categories: allStudentCategories,
  },
  {
    key: "class_name",
    label: "Class name",
    source: "classes.class_name via active student_enrollments",
    categories: allStudentCategories,
  },
  {
    key: "section_name",
    label: "Section name",
    source: "sections.section_name via active student_enrollments",
    categories: allStudentCategories,
  },
  {
    key: "fee_amount",
    label: "Invoice amount",
    source: "fee_invoices.total_amount (invoice total, not outstanding balance)",
    categories: ["fees"],
  },
  {
    key: "due_date",
    label: "Invoice due date",
    source: "fee_invoices.due_date",
    categories: ["fees"],
  },
  {
    key: "paid_amount",
    label: "Payment amount",
    source: "fee_payments.amount_paid (saved payment)",
    categories: ["fees"],
  },
  {
    key: "receipt_number",
    label: "Receipt number",
    source: "fee_payments.receipt_number",
    categories: ["fees"],
  },
  {
    key: "exam_name",
    label: "Examination name",
    source: "examinations.exam_name",
    categories: ["results"],
  },
  {
    key: "result_grade",
    label: "Result grade",
    source: "Results API grade from the configured result_grade_bands policy",
    categories: ["results"],
  },
  {
    key: "attendance_date",
    label: "Attendance date",
    source: "attendance_sessions.attendance_date",
    categories: ["attendance"],
  },
];

const placeholdersByKey = new Map(
  NOTIFICATION_PLACEHOLDERS.map((item) => [item.key, item])
);

export function isNotificationChannel(
  value: unknown
): value is NotificationChannel {
  return (
    typeof value === "string" &&
    (NOTIFICATION_CHANNELS as readonly string[]).includes(value)
  );
}

export function isNotificationCategory(
  value: unknown
): value is NotificationCategory {
  return (
    typeof value === "string" &&
    (NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
  );
}

export function placeholdersForCategory(category: NotificationCategory) {
  return NOTIFICATION_PLACEHOLDERS.filter((item) =>
    item.categories.includes(category)
  );
}

export function validateNotificationTemplateContent(input: {
  channel: NotificationChannel;
  category: NotificationCategory;
  title: unknown;
  body: unknown;
}): { title: string | null; body: string } | null {
  if (typeof input.body !== "string") return null;
  const body = input.body.trim();
  const bodyLimit =
    input.channel === "sms" ? 1600 : input.channel === "whatsapp" ? 4096 : 2000;
  if (!body || body.length > bodyLimit) return null;

  let title: string | null = null;
  if (input.title !== null && input.title !== undefined) {
    if (typeof input.title !== "string") return null;
    title = input.title.trim() || null;
  }
  if (input.channel === "in_app") {
    if (!title || title.length > 120) return null;
  } else if (title !== null) {
    return null;
  }

  const availableKeys = new Set(
    placeholdersForCategory(input.category).map((item) => item.key)
  );
  const tokenPattern = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(body)) !== null) {
    const key = match[1] as NotificationPlaceholder;
    if (!placeholdersByKey.has(key) || !availableKeys.has(key)) return null;
  }

  const withoutTokens = body.replace(tokenPattern, "");
  if (/[{}]/.test(withoutTokens)) return null;

  return { title, body };
}
