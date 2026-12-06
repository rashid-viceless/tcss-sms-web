import { NextResponse } from "next/server";
import { resolveAuthorizationActor, requireAnyRole } from "@/lib/auth/authorization-server";
import { createAdminClient } from "@/lib/supabase/admin";

const viewRoles = ["SUPER_ADMIN", "ACCOUNTANT", "DIRECTOR", "PRINCIPAL"] as const;
const manageRoles = ["SUPER_ADMIN", "ACCOUNTANT"] as const;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const frequencies = ["one_time", "monthly", "quarterly", "yearly", "custom"] as const;
const paymentMethods = ["cash", "bank_transfer", "card", "online", "cheque", "other"] as const;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
}

function money(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1_000_000_000
    ? Math.round(parsed * 100) / 100
    : null;
}

function failure(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function authorize(request: Request, write = false) {
  if (write && !isSameOrigin(request)) {
    return { response: failure("Forbidden request origin.", 403), actor: null, admin: null };
  }

  const authorization = await resolveAuthorizationActor();
  if (authorization.response) {
    return { response: authorization.response, actor: null, admin: null };
  }
  const denied = requireAnyRole(
    authorization.actor,
    write ? manageRoles : viewRoles
  );
  if (denied) return { response: denied, actor: null, admin: null };

  return {
    response: null,
    actor: authorization.actor,
    admin: createAdminClient(),
  };
}

type StudentAssignmentWrite = {
  student_id: string;
  category_id: string;
  fee_structure_id: string | null;
  custom_amount: number;
  billing_frequency: (typeof frequencies)[number];
  is_active: boolean;
  remarks: string | null;
};

async function persistStudentAssignments(
  admin: ReturnType<typeof createAdminClient>,
  rows: StudentAssignmentWrite[]
) {
  const existingByKey = new Map<string, { id: string }>();
  for (let offset = 0; offset < rows.length; offset += 200) {
    const batch = rows.slice(offset, offset + 200);
    const studentIds = [...new Set(batch.map((row) => row.student_id))];
    const categoryIds = [...new Set(batch.map((row) => row.category_id))];
    const { data, error } = await admin.from("student_fee_assignments")
      .select("id, student_id, category_id")
      .in("student_id", studentIds)
      .in("category_id", categoryIds);
    if (error) return { error, count: 0 };
    for (const assignment of data || []) {
      existingByKey.set(`${assignment.student_id}:${assignment.category_id}`, { id: assignment.id });
    }
  }

  const updates: PromiseLike<{ error: { code: string; message: string } | null }>[] = [];
  const inserts: StudentAssignmentWrite[] = [];
  for (const row of rows) {
    const existing = existingByKey.get(`${row.student_id}:${row.category_id}`);
    if (existing) {
      updates.push(
        admin.from("student_fee_assignments").update({
          fee_structure_id: row.fee_structure_id,
          custom_amount: row.custom_amount,
          billing_frequency: row.billing_frequency,
          is_active: row.is_active,
          remarks: row.remarks,
        }).eq("id", existing.id).then(({ error }) => ({ error }))
      );
    } else {
      inserts.push(row);
    }
  }
  const updateResults = await Promise.all(updates);
  const updateFailure = updateResults.find((result) => result.error);
  if (updateFailure?.error) return { error: updateFailure.error, count: 0 };

  if (inserts.length) {
    const { error } = await admin.from("student_fee_assignments")
      .upsert(inserts, { onConflict: "student_id,category_id" });
    if (error) return { error, count: 0 };
  }
  return { error: null, count: rows.length };
}

async function getData(request: Request) {
  const access = await authorize(request);
  if (access.response || !access.admin) return access.response;

  const admin = access.admin;
  const [categoryResult, structureResult, assignmentResult, invoiceResult, paymentResult, deletedResult, sessionResult] =
    await Promise.all([
      admin.from("fee_categories").select("*").order("name"),
      admin.from("fee_structures").select("*").order("class_name").order("title"),
      admin.from("student_fee_assignments").select("*").order("created_at", { ascending: false }),
      admin.from("fee_invoices").select("*").order("issue_date", { ascending: false }).range(0, 4999),
      admin.from("fee_payments").select("*").order("payment_date", { ascending: false }).range(0, 4999),
      admin.from("deleted_fee_records").select("*").order("deleted_at", { ascending: false }).range(0, 4999),
      admin.from("academic_sessions").select("id").eq("is_active", true).limit(1).maybeSingle(),
    ]);

  const failed = [
    categoryResult.error,
    structureResult.error,
    assignmentResult.error,
    invoiceResult.error,
    paymentResult.error,
    deletedResult.error,
    sessionResult.error,
  ].find(Boolean);
  if (failed) {
    console.error("Fee workspace data load error:", failed);
    return failure("Unable to load fee management data.", 500);
  }

  const sessionId = sessionResult.data?.id;
  let classes: { id: string; class_name: string; class_order: number }[] = [];
  let students: {
    id: string;
    student_code: string;
    name: string;
    class_id: string;
    class_name: string;
    family_id: string | null;
    family_code: string | null;
    photo_url: string | null;
    family_photo_url: string | null;
  }[] = [];
  if (sessionId) {
    const [classResult, enrollmentResult] = await Promise.all([
      admin.from("classes")
        .select("id, class_name, class_order")
        .eq("academic_session_id", sessionId)
        .order("class_order"),
      admin.from("student_enrollments")
        .select("student_id, class_id")
        .eq("academic_session_id", sessionId)
        .in("enrollment_status", ["enrolled", "promoted"]),
    ]);
    if (classResult.error || enrollmentResult.error) {
      console.error("Fee student and class lookup error:", classResult.error || enrollmentResult.error);
      return failure("Unable to load enrolled students and classes.", 500);
    }
    classes = classResult.data || [];
    const enrollments = enrollmentResult.data || [];
    const studentIds = [...new Set(enrollments.map((row) => row.student_id))];
    if (studentIds.length) {
      const { data: studentRows, error: studentError } = await admin.from("students")
        .select("id, admission_number, first_name, last_name, family_id, photo_url")
        .in("id", studentIds)
        .eq("student_status", "active")
        .order("admission_number");
      if (studentError) {
        console.error("Fee student lookup error:", studentError);
        return failure("Unable to load active students.", 500);
      }
      const classMap = new Map(classes.map((item) => [item.id, item.class_name]));
      const studentMap = new Map((studentRows || []).map((item) => [item.id, item]));
      const familyIds = [...new Set((studentRows || [])
        .map((item) => item.family_id)
        .filter((id): id is string => typeof id === "string"))];
      const familyMap = new Map<string, { family_code: string | null; photo_url: string | null }>();
      if (familyIds.length) {
        const { data: familyRows, error: familyError } = await admin.from("families")
          .select("id, family_id, photo_url, father_photo_url")
          .in("id", familyIds);
        if (familyError) {
          console.error("Fee family profile lookup error:", familyError);
          return failure("Unable to load student family profiles.", 500);
        }
        for (const family of familyRows || []) {
          familyMap.set(family.id, {
            family_code: family.family_id || null,
            photo_url: family.photo_url || family.father_photo_url || null,
          });
        }
      }
      students = enrollments.flatMap((enrollment) => {
        const student = studentMap.get(enrollment.student_id);
        const className = classMap.get(enrollment.class_id);
        if (!student || !className) return [];
        return [{
          id: student.id,
          student_code: student.admission_number,
          name: [student.first_name, student.last_name].filter(Boolean).join(" "),
          class_id: enrollment.class_id,
          class_name: className,
          family_id: student.family_id || null,
          family_code: student.family_id ? familyMap.get(student.family_id)?.family_code || null : null,
          photo_url: student.photo_url || null,
          family_photo_url: student.family_id ? familyMap.get(student.family_id)?.photo_url || null : null,
        }];
      });
    }
  }

  const categories = categoryResult.data || [];
  const structures = structureResult.data || [];
  const categoryMap = new Map(categories.map((item) => [item.id, item.name]));
  const structureMap = new Map(structures.map((item) => [item.id, item.title]));
  const studentMap = new Map(students.map((item) => [item.id, item]));
  const assignments = (assignmentResult.data || []).map((assignment) => ({
    ...assignment,
    student_name: studentMap.get(assignment.student_id)?.name || "Unknown student",
    student_code: studentMap.get(assignment.student_id)?.student_code || "",
    class_name: studentMap.get(assignment.student_id)?.class_name || "",
    category_name: categoryMap.get(assignment.category_id) || "Unknown category",
    structure_title: assignment.fee_structure_id
      ? structureMap.get(assignment.fee_structure_id) || ""
      : "",
  }));
  const invoices = (invoiceResult.data || []).map((invoice) => ({
    ...invoice,
    student_name: studentMap.get(invoice.student_id)?.name || "Unknown student",
    student_code: studentMap.get(invoice.student_id)?.student_code || "",
    class_name: studentMap.get(invoice.student_id)?.class_name || "",
    category_name: categoryMap.get(invoice.category_id) || "Unknown category",
    structure_title: invoice.fee_structure_id
      ? structureMap.get(invoice.fee_structure_id) || ""
      : "",
  }));
  const paymentInvoices = new Map(invoices.map((item) => [item.id, item]));
  const payments = (paymentResult.data || []).map((payment) => {
    const invoice = paymentInvoices.get(payment.invoice_id);
    return {
      ...payment,
      student_name: invoice?.student_name || studentMap.get(payment.student_id)?.name || "Unknown student",
      student_code: invoice?.student_code || studentMap.get(payment.student_id)?.student_code || "",
      invoice_number: invoice?.invoice_number || "",
      category_name: categoryMap.get(payment.category_id) || "Unknown category",
      billing_month: invoice?.billing_month || null,
      billing_period: invoice?.billing_period || "",
      total_amount: invoice?.total_amount,
      balance_due: invoice?.balance_due,
    };
  });
  const deletedRecords = (deletedResult.data || []).map((record) => ({
    ...record,
    student_name: record.student_name || studentMap.get(record.student_id)?.name || "Unknown student",
    student_code: record.student_code || studentMap.get(record.student_id)?.student_code || "",
    category_name: record.category_name || categoryMap.get(record.category_id) || "Unknown category",
  }));

  return NextResponse.json({
    categories,
    structures,
    assignments,
    classes,
    students,
    invoices,
    payments,
    deleted_records: deletedRecords,
  });
}

async function mutate(request: Request) {
  const access = await authorize(request, true);
  if (access.response || !access.admin || !access.actor) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure("Invalid JSON request body.");
  }
  if (!isRecord(body) || typeof body.action !== "string") {
    return failure("A valid fee management action is required.");
  }
  const admin = access.admin;

  if (body.action === "save-category") {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
      return failure("Category name must contain 1–100 characters.");
    }
    if (body.description !== null && body.description !== undefined &&
      (typeof body.description !== "string" || body.description.length > 500)) {
      return failure("Category description cannot exceed 500 characters.");
    }
    const values = {
      name: body.name.trim(),
      description: typeof body.description === "string" ? body.description.trim() || null : null,
      is_monthly: body.is_monthly === true,
    };
    const result = isUuid(body.id)
      ? await admin.from("fee_categories").update(values).eq("id", body.id).select("*").single()
      : await admin.from("fee_categories").insert(values).select("*").single();
    if (result.error) {
      console.error("Fee category save error:", result.error);
      return failure(result.error.code === "23505" ? "A category with this name already exists." : "Unable to save the fee category.", result.error.code === "23505" ? 409 : 500);
    }
    return NextResponse.json({ category: result.data });
  }

  if (body.action === "toggle-category" || body.action === "toggle-structure") {
    const table = body.action === "toggle-category" ? "fee_categories" : "fee_structures";
    if (!isUuid(body.id) || typeof body.is_active !== "boolean") {
      return failure("A valid record and active state are required.");
    }
    const { data, error } = await admin.from(table)
      .update({ is_active: body.is_active })
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) {
      console.error("Fee active state update error:", error);
      return failure("Unable to update the active state.", 500);
    }
    return NextResponse.json({ record: data });
  }

  if (body.action === "save-structure") {
    const amount = money(body.amount);
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 120 ||
      typeof body.class_name !== "string" || !body.class_name.trim() || body.class_name.trim().length > 100 ||
      !isUuid(body.category_id) || !amount ||
      typeof body.billing_frequency !== "string" ||
      !frequencies.includes(body.billing_frequency as (typeof frequencies)[number])) {
      return failure("Enter a title, class, category, valid billing frequency, and positive amount.");
    }
    const values = {
      title: body.title.trim(),
      category_id: body.category_id,
      class_name: body.class_name.trim(),
      billing_frequency: body.billing_frequency,
      amount,
    };
    const result = isUuid(body.id)
      ? await admin.from("fee_structures").update(values).eq("id", body.id).select("*").single()
      : await admin.from("fee_structures").insert(values).select("*").single();
    if (result.error) {
      console.error("Fee structure save error:", result.error);
      return failure("Unable to save the fee structure.", 500);
    }
    return NextResponse.json({ structure: result.data });
  }

  if (body.action === "save-structures-bulk") {
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 200) {
      return failure("Include between 1 and 200 fee categories in the matrix.");
    }
    const { data: session, error: sessionError } = await admin.from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (sessionError || !session) {
      console.error("Bulk fee structure session lookup error:", sessionError);
      return failure("No active academic session is available.", 409);
    }
    const { data: activeClasses, error: classError } = await admin.from("classes")
      .select("id, class_name")
      .eq("academic_session_id", session.id);
    if (classError) {
      console.error("Bulk fee structure class lookup error:", classError);
      return failure("Unable to load active classes.", 500);
    }
    const classNames = body.apply_to_all_classes === true
      ? [...new Set((activeClasses || []).map((item) => item.class_name))]
      : typeof body.class_name === "string" && body.class_name.trim()
        ? [body.class_name.trim()]
        : [];
    if (!classNames.length || classNames.some((name) =>
      name.length > 100 || !(activeClasses || []).some((item) => item.class_name === name)
    )) {
      return failure("Select an active class or choose All Classes.");
    }

    const items: {
      category_id: string;
      amount: number;
      billing_frequency: (typeof frequencies)[number];
      title: string | null;
      is_active: boolean;
    }[] = [];
    const seenCategories = new Set<string>();
    for (const rawItem of body.items) {
      if (!isRecord(rawItem) || !isUuid(rawItem.category_id) ||
        typeof rawItem.billing_frequency !== "string" ||
        !frequencies.includes(rawItem.billing_frequency as (typeof frequencies)[number]) ||
        typeof rawItem.is_active !== "boolean" ||
        seenCategories.has(rawItem.category_id)) {
        return failure("Each fee matrix row must have a unique category, billing frequency, and active state.");
      }
      const amount = money(rawItem.amount);
      if (!amount) return failure("Included fee structures must have a positive amount.");
      if (rawItem.title !== null && rawItem.title !== undefined && typeof rawItem.title !== "string") {
        return failure("Structure titles must be text.");
      }
      const title = rawItem.title === null || rawItem.title === undefined || rawItem.title === ""
        ? null
        : rawItem.title.trim() || null;
      if (title && title.length > 120) return failure("Structure titles cannot exceed 120 characters.");
      seenCategories.add(rawItem.category_id);
      const { data: category, error: categoryError } = await admin.from("fee_categories")
        .select("id, is_active")
        .eq("id", rawItem.category_id)
        .maybeSingle();
      if (categoryError || !category?.is_active) {
        return failure("Every selected fee category must be active.");
      }
      items.push({
        category_id: rawItem.category_id,
        amount,
        billing_frequency: rawItem.billing_frequency as (typeof frequencies)[number],
        title,
        is_active: rawItem.is_active,
      });
    }

    const categoryIds = items.map((item) => item.category_id);
    const { data: existingStructures, error: existingError } = await admin.from("fee_structures")
      .select("id, class_name, category_id")
      .in("class_name", classNames)
      .in("category_id", categoryIds);
    if (existingError) {
      console.error("Bulk fee structure existing-row lookup error:", existingError);
      return failure("Unable to check existing fee structures.", 500);
    }
    const existingKeys = new Set((existingStructures || []).map((structure) =>
      `${structure.class_name}:${structure.category_id}`
    ));
    const categoriesResult = await admin.from("fee_categories")
      .select("id, name")
      .in("id", categoryIds);
    if (categoriesResult.error) {
      console.error("Bulk fee structure category title lookup error:", categoriesResult.error);
      return failure("Unable to load fee category names.", 500);
    }
    const categoryNames = new Map((categoriesResult.data || []).map((category) => [category.id, category.name]));
    const structureValues = (className: string, item: typeof items[number]) => ({
      title: item.title || `${className} - ${categoryNames.get(item.category_id) || "Fee"}`,
      category_id: item.category_id,
      class_name: className,
      billing_frequency: item.billing_frequency,
      amount: item.amount,
      is_active: item.is_active,
    });
    const updates: Array<{ class_name: string; category_id: string; values: ReturnType<typeof structureValues> }> = [];
    const inserts: ReturnType<typeof structureValues>[] = [];
    for (const className of classNames) {
      for (const item of items) {
        const values = structureValues(className, item);
        if (existingKeys.has(`${className}:${item.category_id}`)) {
          updates.push({ class_name: className, category_id: item.category_id, values });
        } else {
          inserts.push(values);
        }
      }
    }
    const updateResults = await Promise.all(updates.map(({ class_name, category_id, values }) =>
      admin.from("fee_structures").update(values)
        .eq("class_name", class_name)
        .eq("category_id", category_id)
    ));
    const updateError = updateResults.find((result) => result.error)?.error;
    if (updateError) {
      console.error("Bulk fee structure update error:", updateError);
      return failure("Unable to update existing fee structures.", 500);
    }

    if (inserts.length) {
      const { error: insertError } = await admin.from("fee_structures").insert(inserts);
      if (insertError?.code === "23505") {
        const { data: racedRows, error: racedLookupError } = await admin.from("fee_structures")
          .select("id, class_name, category_id")
          .in("class_name", classNames)
          .in("category_id", categoryIds);
        if (racedLookupError) {
          console.error("Bulk fee structure race lookup error:", racedLookupError);
          return failure("Unable to reconcile concurrent fee structure changes.", 500);
        }
        const racedKeys = new Set((racedRows || []).map((structure) =>
          `${structure.class_name}:${structure.category_id}`
        ));
        const racedUpdates = inserts.filter((row) =>
          racedKeys.has(`${row.class_name}:${row.category_id}`)
        );
        const stillMissing = inserts.filter((row) =>
          !racedKeys.has(`${row.class_name}:${row.category_id}`)
        );
        const recoveredUpdates = await Promise.all(racedUpdates.map((row) =>
          admin.from("fee_structures").update(row)
            .eq("class_name", row.class_name)
            .eq("category_id", row.category_id)
        ));
        const recoveredError = recoveredUpdates.find((result) => result.error)?.error;
        if (recoveredError) {
          console.error("Bulk fee structure conflict recovery error:", recoveredError);
          return failure("Unable to update a concurrently created fee structure.", 500);
        }
        if (stillMissing.length) {
          const { error } = await admin.from("fee_structures").insert(stillMissing);
          if (error) {
            console.error("Bulk fee structure insert error:", error);
            return failure("Unable to create fee structures.", error.code === "23505" ? 409 : 500);
          }
        }
      } else if (insertError) {
        console.error("Bulk fee structure insert error:", insertError);
        return failure("Unable to create fee structures.", 500);
      }
    }
    return NextResponse.json({ saved: classNames.length * items.length });
  }

  if (body.action === "save-assignment") {
    const categoryId = isUuid(body.category_id) ? body.category_id : null;
    const structureId = isUuid(body.fee_structure_id) ? body.fee_structure_id : null;
    const customAmount = body.custom_amount === null || body.custom_amount === undefined || body.custom_amount === ""
      ? null
      : money(body.custom_amount);
    const frequency = typeof body.billing_frequency === "string" ? body.billing_frequency : "";
    if (!categoryId || (!structureId && !customAmount) ||
      (body.custom_amount !== null && body.custom_amount !== undefined &&
      body.custom_amount !== "" && !customAmount) ||
      !frequencies.includes(frequency as (typeof frequencies)[number])) {
      return failure("Select a category, valid billing frequency, and a positive optional custom amount.");
    }

    const { data: category, error: categoryError } = await admin.from("fee_categories")
      .select("id, is_active")
      .eq("id", categoryId)
      .maybeSingle();
    if (categoryError || !category?.is_active) {
      console.error("Fee assignment category lookup error:", categoryError);
      return failure("Select an active fee category.");
    }
    let structure: { id: string; category_id: string; class_name: string; is_active: boolean } | null = null;
    if (structureId) {
      const { data, error } = await admin.from("fee_structures")
        .select("id, category_id, class_name, is_active")
        .eq("id", structureId)
        .maybeSingle();
      if (error || !data?.is_active || data.category_id !== categoryId) {
        console.error("Fee assignment structure lookup error:", error);
        return failure("Select an active structure that belongs to the selected category.");
      }
      structure = data;
    }

    let studentIds: string[] = [];
    if (isUuid(body.student_id) && !body.class_id) {
      studentIds = [body.student_id];
    } else if (isUuid(body.class_id) && !body.student_id) {
      const { data: session, error: sessionError } = await admin.from("academic_sessions")
        .select("id")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (sessionError || !session) {
        console.error("Fee assignment session lookup error:", sessionError);
        return failure("No active academic session is available.", 409);
      }
      const { data: enrollments, error: enrollmentError } = await admin.from("student_enrollments")
        .select("student_id, class_id")
        .eq("academic_session_id", session.id)
        .eq("class_id", body.class_id)
        .in("enrollment_status", ["enrolled", "promoted"]);
      if (enrollmentError) {
        console.error("Fee assignment enrollment lookup error:", enrollmentError);
        return failure("Unable to verify students in the selected class.", 500);
      }
      if (structure) {
        const { data: schoolClass, error: classError } = await admin.from("classes")
          .select("class_name")
          .eq("id", body.class_id)
          .eq("academic_session_id", session.id)
          .maybeSingle();
        if (classError || !schoolClass || schoolClass.class_name !== structure.class_name) {
          return failure("The selected structure does not apply to this class.");
        }
      }
      const enrolledIds = [...new Set((enrollments || []).map((item) => item.student_id))];
      if (enrolledIds.length) {
        const { data: activeStudents, error } = await admin.from("students")
          .select("id")
          .in("id", enrolledIds)
          .eq("student_status", "active");
        if (error) {
          console.error("Fee assignment student lookup error:", error);
          return failure("Unable to verify active students.", 500);
        }
        studentIds = (activeStudents || []).map((item) => item.id);
      }
    } else {
      return failure("Select one student or one active class.");
    }

    if (studentIds.length === 1 && body.student_id) {
      const { data: activeStudent, error } = await admin.from("students")
        .select("id")
        .eq("id", studentIds[0])
        .eq("student_status", "active")
        .maybeSingle();
      if (error || !activeStudent) return failure("Select an active student.");
    }
    if (!studentIds.length) return failure("No active students are enrolled in the selected group.", 409);
    if (structure && body.student_id) {
      const { data: session, error: sessionError } = await admin.from("academic_sessions")
        .select("id")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (sessionError || !session) return failure("No active academic session is available.", 409);
      const { data: enrollment, error: enrollmentError } = await admin.from("student_enrollments")
        .select("class_id")
        .eq("student_id", body.student_id)
        .eq("academic_session_id", session.id)
        .in("enrollment_status", ["enrolled", "promoted"])
        .maybeSingle();
      if (enrollmentError || !enrollment) return failure("The student is not enrolled in the active session.", 409);
      const { data: schoolClass, error: classError } = await admin.from("classes")
        .select("class_name")
        .eq("id", enrollment.class_id)
        .eq("academic_session_id", session.id)
        .maybeSingle();
      if (classError || !schoolClass || schoolClass.class_name !== structure.class_name) {
        return failure("The selected structure does not apply to this student's class.");
      }
    }
    const rows = studentIds.map((studentId) => ({
      student_id: studentId,
      category_id: categoryId,
      fee_structure_id: structureId,
      custom_amount: customAmount ?? 0,
      billing_frequency: frequency as (typeof frequencies)[number],
      is_active: body.is_active !== false,
      remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
    }));
    const saved = await persistStudentAssignments(admin, rows);
    if (saved.error) {
      console.error("Student fee assignment save error:", saved.error);
      return failure("Unable to save student fee assignments.", 500);
    }
    return NextResponse.json({ assigned: saved.count });
  }

  if (body.action === "save-student-fees") {
    if (!isUuid(body.student_id) || !Array.isArray(body.items) ||
      !body.items.length || body.items.length > 200) {
      return failure("Select a student and provide valid fee category rows.");
    }
    const { data: student, error: studentError } = await admin.from("students")
      .select("id, student_status")
      .eq("id", body.student_id)
      .maybeSingle();
    if (studentError || !student || student.student_status !== "active") {
      return failure("Select an active student.");
    }
    const { data: session, error: sessionError } = await admin.from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (sessionError || !session) return failure("No active academic session is available.", 409);
    const { data: enrollment, error: enrollmentError } = await admin.from("student_enrollments")
      .select("class_id")
      .eq("student_id", student.id)
      .eq("academic_session_id", session.id)
      .in("enrollment_status", ["enrolled", "promoted"])
      .maybeSingle();
    if (enrollmentError || !enrollment) return failure("The student is not enrolled in the active session.", 409);
    const { data: schoolClass, error: classError } = await admin.from("classes")
      .select("class_name")
      .eq("id", enrollment.class_id)
      .eq("academic_session_id", session.id)
      .maybeSingle();
    if (classError || !schoolClass) return failure("Unable to verify the student's class.", 500);

    const rows: StudentAssignmentWrite[] = [];
    const seenCategories = new Set<string>();
    for (const rawItem of body.items) {
      if (!isRecord(rawItem) || !isUuid(rawItem.category_id) ||
        typeof rawItem.is_active !== "boolean" ||
        typeof rawItem.billing_frequency !== "string" ||
        !frequencies.includes(rawItem.billing_frequency as (typeof frequencies)[number]) ||
        seenCategories.has(rawItem.category_id)) {
        return failure("Each student fee row must have a unique category, active state, and valid billing frequency.");
      }
      seenCategories.add(rawItem.category_id);
      const { data: category, error: categoryError } = await admin.from("fee_categories")
        .select("id, is_active")
        .eq("id", rawItem.category_id)
        .maybeSingle();
      if (categoryError || !category?.is_active) return failure("A selected fee category is inactive.");

      const parsedCustomAmount = Number(rawItem.custom_amount);
      const customAmount = Number.isFinite(parsedCustomAmount)
        ? Math.max(0, parsedCustomAmount)
        : 0;
      const structureId = rawItem.fee_structure_id === null || rawItem.fee_structure_id === undefined ||
        rawItem.fee_structure_id === "" ? null : isUuid(rawItem.fee_structure_id)
          ? rawItem.fee_structure_id : "";
      if (structureId === "") return failure("Select a valid fee structure.");
      if (rawItem.is_active && customAmount <= 0 && !structureId) {
        return failure("Enter a custom amount or select a fee structure for every enabled category.");
      }

      if (structureId) {
        const { data: structure, error: structureError } = await admin.from("fee_structures")
          .select("id, category_id, class_name, is_active")
          .eq("id", structureId)
          .maybeSingle();
        if (structureError || !structure?.is_active ||
          structure.category_id !== rawItem.category_id ||
          structure.class_name !== schoolClass.class_name) {
          return failure("A selected structure must be active and match the student's category and class.");
        }
      }
      rows.push({
        student_id: student.id,
        category_id: rawItem.category_id,
        fee_structure_id: structureId,
        custom_amount: customAmount,
        billing_frequency: rawItem.billing_frequency as (typeof frequencies)[number],
        is_active: rawItem.is_active,
        remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
      });
    }

    const saved = await persistStudentAssignments(admin, rows);
    if (saved.error) {
      console.error("Student fee batch save error:", saved.error);
      return failure("Unable to save student fee assignments.", saved.error.code === "23505" ? 409 : 500);
    }
    return NextResponse.json({ saved: saved.count });
  }

  if (body.action === "update-assignment-amount" ||
    body.action === "toggle-assignment" ||
    body.action === "delete-assignment") {
    if (!isUuid(body.id)) return failure("Select a valid student fee assignment.");
    if (body.action === "delete-assignment") {
      const { data, error } = await admin.from("student_fee_assignments")
        .delete()
        .eq("id", body.id)
        .select("id")
        .maybeSingle();
      if (error || !data) {
        console.error("Student fee assignment deletion error:", error);
        return failure("Unable to remove the student fee assignment.", 500);
      }
      return NextResponse.json({ deleted: true });
    }
    const parsedAmount = Number(body.custom_amount);
    const customAmount = Number.isFinite(parsedAmount) ? Math.max(0, parsedAmount) : 0;
    const values = body.action === "toggle-assignment"
      ? typeof body.is_active === "boolean" ? { is_active: body.is_active } : null
      : { custom_amount: customAmount };
    if (!values) return failure("Enter a valid active state.");
    if ("custom_amount" in values && values.custom_amount === 0) {
      const { data: assignment, error: lookupError } = await admin.from("student_fee_assignments")
        .select("fee_structure_id")
        .eq("id", body.id)
        .maybeSingle();
      if (lookupError || !assignment) return failure("The student fee assignment was not found.", 404);
      if (!assignment.fee_structure_id) {
        return failure("A custom amount is required when the assignment has no fee structure.");
      }
    }
    const { data, error } = await admin.from("student_fee_assignments")
      .update(values)
      .eq("id", body.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      console.error("Student fee assignment update error:", error);
      return failure("Unable to update the student fee assignment.", 500);
    }
    return NextResponse.json({ updated: true });
  }

  if (body.action === "create-selected-invoices") {
    if (!isUuid(body.student_id) || !Array.isArray(body.items) || !body.items.length ||
      body.items.length > 100) {
      return failure("Select a student and at least one fee item (up to 100).");
    }
    const issueDate = isDate(body.issue_date) ? body.issue_date : null;
    const dueDate = isDate(body.due_date) ? body.due_date : null;
    if (!issueDate || !dueDate || issueDate > dueDate) {
      return failure("Enter valid issue and due dates (due date cannot precede issue date).");
    }
    const { data: student, error: studentError } = await admin.from("students")
      .select("id, student_status")
      .eq("id", body.student_id)
      .maybeSingle();
    if (studentError || !student || student.student_status !== "active") {
      return failure("Select an active student.");
    }
    const { data: session, error: sessionError } = await admin.from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (sessionError || !session) return failure("No active academic session is available.", 409);
    const { data: enrollment, error: enrollmentError } = await admin.from("student_enrollments")
      .select("class_id")
      .eq("student_id", student.id)
      .eq("academic_session_id", session.id)
      .in("enrollment_status", ["enrolled", "promoted"])
      .maybeSingle();
    if (enrollmentError || !enrollment) return failure("The student is not enrolled in the active session.", 409);
    const { data: schoolClass, error: classError } = await admin.from("classes")
      .select("class_name")
      .eq("id", enrollment.class_id)
      .eq("academic_session_id", session.id)
      .maybeSingle();
    if (classError || !schoolClass) return failure("Unable to verify the student's class.", 500);

    const rows: {
      student_id: string;
      category_id: string;
      fee_structure_id: string | null;
      billing_month: string | null;
      billing_period: string;
      issue_date: string;
      due_date: string;
      subtotal: number;
      discount_amount: number;
      total_amount: number;
      paid_amount: number;
      status: string;
    }[] = [];
    for (const rawItem of body.items) {
      if (!isRecord(rawItem) || !isUuid(rawItem.category_id)) {
        return failure("A selected fee item is invalid.");
      }
      const amount = money(rawItem.amount);
      const period = typeof rawItem.billing_period === "string" ? rawItem.billing_period.trim() : "";
      const month = typeof rawItem.billing_month === "string" &&
        /^\d{4}-\d{2}$/.test(rawItem.billing_month) &&
        isDate(`${rawItem.billing_month}-01`) ? `${rawItem.billing_month}-01` : null;
      if (!amount || !period || period.length > 80 ||
        (rawItem.billing_month && !month)) {
        return failure("Each selected fee requires a positive amount and valid billing period.");
      }
      const { data: category, error: categoryError } = await admin.from("fee_categories")
        .select("id, is_active")
        .eq("id", rawItem.category_id)
        .maybeSingle();
      if (categoryError || !category?.is_active) return failure("A selected fee category is inactive.");

      let structureId: string | null = null;
      if (isUuid(rawItem.assignment_id)) {
        const { data: assignment, error } = await admin.from("student_fee_assignments")
          .select("id, category_id, fee_structure_id, is_active")
          .eq("id", rawItem.assignment_id)
          .eq("student_id", student.id)
          .maybeSingle();
        if (error || !assignment?.is_active || assignment.category_id !== rawItem.category_id) {
          return failure("A selected fee assignment is no longer active.");
        }
        const selectedStructureId = rawItem.fee_structure_id
          ? isUuid(rawItem.fee_structure_id) ? rawItem.fee_structure_id : ""
          : null;
        if (selectedStructureId === "" || selectedStructureId !== assignment.fee_structure_id) {
          return failure("The selected structure does not match the student's fee assignment.");
        }
        structureId = assignment.fee_structure_id;
      } else if (isUuid(rawItem.fee_structure_id)) {
        structureId = rawItem.fee_structure_id;
      } else {
        return failure("A selected fee must be linked to an assignment or class structure.");
      }
      if (structureId) {
        const { data: structure, error } = await admin.from("fee_structures")
          .select("id, category_id, class_name, is_active")
          .eq("id", structureId)
          .maybeSingle();
        if (error || !structure?.is_active || structure.category_id !== rawItem.category_id ||
          structure.class_name !== schoolClass.class_name) {
          return failure("A selected fee structure is no longer active for this student's class.");
        }
      }
      rows.push({
        student_id: student.id,
        category_id: rawItem.category_id,
        fee_structure_id: structureId,
        billing_month: month,
        billing_period: period,
        issue_date: issueDate,
        due_date: dueDate,
        subtotal: amount,
        discount_amount: 0,
        total_amount: amount,
        paid_amount: 0,
        status: "unpaid",
      });
    }
    const duplicateChecks = await Promise.all(rows.map(async (row) => {
      let query = admin.from("fee_invoices")
        .select("id")
        .eq("student_id", row.student_id)
        .eq("category_id", row.category_id);
      query = row.billing_month
        ? query.eq("billing_month", row.billing_month)
        : query.is("billing_month", null).eq("billing_period", row.billing_period);
      const { data: duplicates, error } = await query;
      return { duplicate: Boolean(duplicates?.length), error };
    }));
    const duplicateFailure = duplicateChecks.find((check) => check.error);
    if (duplicateFailure) {
      console.error("Selected invoice duplicate check error:", duplicateFailure.error);
      return failure("Unable to check for duplicate invoices.", 500);
    }
    const newRows = rows.filter((_, index) => !duplicateChecks[index].duplicate);
    if (!newRows.length) return NextResponse.json({ created: 0, duplicates: rows.length });
    const { data: created, error: insertError } = await admin.from("fee_invoices")
      .insert(newRows)
      .select("id");
    if (insertError) {
      console.error("Selected invoice creation error:", insertError);
      return failure(insertError.code === "23505"
        ? "One or more invoices were generated concurrently. Refresh and retry."
        : "Unable to generate selected invoices.", insertError.code === "23505" ? 409 : 500);
    }
    return NextResponse.json({ created: created?.length || 0, duplicates: rows.length - newRows.length });
  }

  if (body.action === "generate-invoices") {
    const categoryId = isUuid(body.category_id) ? body.category_id : null;
    const issueDate = isDate(body.issue_date) ? body.issue_date : null;
    const dueDate = isDate(body.due_date) ? body.due_date : null;
    const hasBillingMonth = body.billing_month !== null &&
      body.billing_month !== undefined &&
      body.billing_month !== "";
    const billingMonth = !hasBillingMonth
      ? null
      : typeof body.billing_month === "string" &&
        /^\d{4}-\d{2}$/.test(body.billing_month) &&
        isDate(`${body.billing_month}-01`)
        ? `${body.billing_month}-01`
        : null;
    const billingPeriod = typeof body.billing_period === "string" ? body.billing_period.trim() : "";
    if (!categoryId || !issueDate || !dueDate || issueDate > dueDate ||
      !billingPeriod || billingPeriod.length > 80 ||
      (hasBillingMonth && !billingMonth)) {
      return failure("Enter a category, valid billing period, and issue/due dates (due date cannot precede issue date).");
    }

    const { data: category, error: categoryError } = await admin.from("fee_categories")
      .select("id, is_active")
      .eq("id", categoryId)
      .maybeSingle();
    if (categoryError || !category?.is_active) {
      console.error("Fee invoice category lookup error:", categoryError);
      return failure("Select an active fee category.", 400);
    }

    let feeStructureId: string | null = null;
    let className: string | null = null;
    let amount = money(body.amount);
    if (body.fee_structure_id !== null && body.fee_structure_id !== undefined && body.fee_structure_id !== "") {
      if (!isUuid(body.fee_structure_id)) return failure("Select a valid fee structure.");
      const { data: structure, error } = await admin.from("fee_structures")
        .select("id, category_id, class_name, amount, is_active")
        .eq("id", body.fee_structure_id)
        .maybeSingle();
      if (error || !structure?.is_active || structure.category_id !== categoryId) {
        console.error("Fee structure lookup error:", error);
        return failure("Select an active structure that belongs to the selected category.");
      }
      feeStructureId = structure.id;
      className = structure.class_name;
      amount = money(structure.amount);
    }
    if (!amount) return failure("Enter a positive fee amount.");

    const { data: session, error: sessionError } = await admin.from("academic_sessions")
      .select("id")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (sessionError || !session) {
      console.error("Fee invoice active session lookup error:", sessionError);
      return failure("No active academic session is available.", 409);
    }
    const { data: enrollments, error: enrollmentError } = await admin.from("student_enrollments")
      .select("student_id, class_id")
      .eq("academic_session_id", session.id)
      .in("enrollment_status", ["enrolled", "promoted"]);
    if (enrollmentError) {
      console.error("Fee invoice enrollment lookup error:", enrollmentError);
      return failure("Unable to verify student enrollment.", 500);
    }
    const { data: activeClasses, error: classError } = await admin.from("classes")
      .select("id, class_name")
      .eq("academic_session_id", session.id);
    if (classError) {
      console.error("Fee invoice class lookup error:", classError);
      return failure("Unable to verify student classes.", 500);
    }

    const classMap = new Map((activeClasses || []).map((item) => [item.id, item.class_name]));
    let eligibleEnrollments = (enrollments || []).filter((item) => classMap.has(item.class_id));
    if (isUuid(body.student_id)) {
      eligibleEnrollments = eligibleEnrollments.filter((item) => item.student_id === body.student_id);
    } else if (isUuid(body.class_id)) {
      eligibleEnrollments = eligibleEnrollments.filter((item) => item.class_id === body.class_id);
    } else {
      return failure("Select one student or an active class.");
    }
    if (className) {
      eligibleEnrollments = eligibleEnrollments.filter((item) => classMap.get(item.class_id) === className);
    }
    const studentIds = [...new Set(eligibleEnrollments.map((item) => item.student_id))];
    if (!studentIds.length) return failure("No active students are enrolled in the selected group.", 409);
    const { data: students, error: studentError } = await admin.from("students")
      .select("id")
      .in("id", studentIds)
      .eq("student_status", "active");
    if (studentError) {
      console.error("Fee invoice active student lookup error:", studentError);
      return failure("Unable to verify active students.", 500);
    }
    const eligibleIds = (students || []).map((item) => item.id);
    if (!eligibleIds.length) return failure("No active students are enrolled in the selected group.", 409);

    let existingInvoicesQuery = admin.from("fee_invoices")
      .select("student_id")
      .in("student_id", eligibleIds)
      .eq("category_id", categoryId);
    existingInvoicesQuery = billingMonth
      ? existingInvoicesQuery.eq("billing_month", billingMonth)
      : existingInvoicesQuery.is("billing_month", null).eq("billing_period", billingPeriod);
    const { data: existingRows, error: existingError } = await existingInvoicesQuery;
    if (existingError) {
      console.error("Fee invoice duplicate lookup error:", existingError);
      return failure("Unable to check for duplicate invoices.", 500);
    }
    const existing = new Set((existingRows || []).map((item) => item.student_id));
    const newIds = eligibleIds.filter((id) => !existing.has(id));
    if (!newIds.length) {
      return NextResponse.json({ created: 0, duplicates: eligibleIds.length });
    }
    const rows = newIds.map((studentId) => ({
      student_id: studentId,
      category_id: categoryId,
      fee_structure_id: feeStructureId,
      billing_month: billingMonth,
      billing_period: billingPeriod,
      issue_date: issueDate,
      due_date: dueDate,
      subtotal: amount,
      discount_amount: 0,
      total_amount: amount,
      paid_amount: 0,
      status: "unpaid",
      remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
    }));
    const { data: created, error: insertError } = await admin.from("fee_invoices")
      .insert(rows)
      .select("id");
    if (insertError) {
      console.error("Fee invoice generation error:", insertError);
      return failure(insertError.code === "23505"
        ? "One or more invoices were generated concurrently. Refresh and retry."
        : "Unable to generate invoices.", insertError.code === "23505" ? 409 : 500);
    }
    return NextResponse.json({
      created: created?.length || 0,
      duplicates: eligibleIds.length - newIds.length,
    });
  }

  if (body.action === "collect-payment") {
    if (!isUuid(body.invoice_id) ||
      typeof body.payment_method !== "string" ||
      !paymentMethods.includes(body.payment_method as (typeof paymentMethods)[number]) ||
      !isDate(body.payment_date)) {
      return failure("Select a valid invoice, payment method, and payment date.");
    }
    const amount = money(body.amount_paid);
    if (!amount) return failure("Enter a positive payment amount.");
    const { data: invoice, error: invoiceError } = await admin.from("fee_invoices")
      .select("id, student_id, category_id, total_amount, paid_amount, balance_due")
      .eq("id", body.invoice_id)
      .maybeSingle();
    if (invoiceError || !invoice) {
      console.error("Fee payment invoice lookup error:", invoiceError);
      return failure("The invoice was not found.", 404);
    }
    if (amount > Number(invoice.balance_due)) {
      return failure("Payment cannot exceed the remaining invoice balance.", 409);
    }
    const { data: payment, error: paymentError } = await admin.from("fee_payments")
      .insert({
        invoice_id: invoice.id,
        student_id: invoice.student_id,
        category_id: invoice.category_id,
        amount_paid: amount,
        payment_method: body.payment_method,
        payment_date: body.payment_date,
        transaction_reference: typeof body.transaction_reference === "string"
          ? body.transaction_reference.trim().slice(0, 120) || null
          : null,
        remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
        collected_by: access.actor.userId,
      })
      .select("*")
      .single();
    if (paymentError) {
      console.error("Fee payment creation error:", paymentError);
      return failure(paymentError.code === "23514" || paymentError.code === "P0001"
        ? "Payment exceeds the invoice balance."
        : "Unable to record the payment.", paymentError.code === "23514" || paymentError.code === "P0001" ? 409 : 500);
    }
    return NextResponse.json({ payment }, { status: 201 });
  }

  if (body.action === "collect-full-balances") {
    const invoiceIds = Array.isArray(body.invoice_ids) ? [...new Set(body.invoice_ids)] : [];
    if (!invoiceIds.length || invoiceIds.length > 100 || !invoiceIds.every(isUuid) ||
      typeof body.payment_method !== "string" ||
      !paymentMethods.includes(body.payment_method as (typeof paymentMethods)[number]) ||
      !isDate(body.payment_date)) {
      return failure("Select valid invoices, payment method, and payment date.");
    }
    const { data: invoices, error } = await admin.from("fee_invoices")
      .select("id, student_id, category_id, balance_due")
      .in("id", invoiceIds);
    if (error || !invoices || invoices.length !== invoiceIds.length ||
      invoices.some((invoice) => Number(invoice.balance_due) <= 0)) {
      console.error("Quick full payment invoice lookup error:", error);
      return failure("One or more selected invoices have no remaining balance.", 409);
    }
    const rows = invoices.map((invoice) => ({
      invoice_id: invoice.id,
      student_id: invoice.student_id,
      category_id: invoice.category_id,
      amount_paid: Number(invoice.balance_due),
      payment_method: body.payment_method,
      payment_date: body.payment_date,
      remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
      collected_by: access.actor.userId,
    }));
    const { data: payments, error: paymentError } = await admin.from("fee_payments")
      .insert(rows)
      .select("*");
    if (paymentError) {
      console.error("Quick full payment creation error:", paymentError);
      return failure(paymentError.code === "23514" || paymentError.code === "P0001"
        ? "A payment exceeds the invoice balance."
        : "Unable to record selected payments.", paymentError.code === "23514" || paymentError.code === "P0001" ? 409 : 500);
    }
    return NextResponse.json({ payments: payments || [] }, { status: 201 });
  }

  if (body.action === "undo-paid-invoices") {
    const invoiceIds = Array.isArray(body.invoice_ids) ? [...new Set(body.invoice_ids)] : [];
    if (!invoiceIds.length || invoiceIds.length > 100 || !invoiceIds.every(isUuid)) {
      return failure("Select one or more valid invoices.");
    }
    const { data: invoices, error } = await admin.from("fee_invoices")
      .select("id, status")
      .in("id", invoiceIds);
    if (error || !invoices || invoices.length !== invoiceIds.length ||
      invoices.some((invoice) => invoice.status !== "paid")) {
      console.error("Paid invoice undo lookup error:", error);
      return failure("Only fully paid invoices can be reverted to unpaid.", 409);
    }
    const { data: deleted, error: deleteError } = await admin.from("fee_payments")
      .delete()
      .in("invoice_id", invoiceIds)
      .select("id");
    if (deleteError || !deleted?.length) {
      console.error("Paid invoice payment undo error:", deleteError);
      return failure("Unable to remove payment records for the selected invoices.", 500);
    }
    return NextResponse.json({ removed_payments: deleted.length });
  }

  if (body.action === "update-invoice") {
    if (!isUuid(body.id)) return failure("Select a valid invoice.");
    const subtotal = money(body.subtotal);
    const discount = body.discount_amount === "" || body.discount_amount === null ||
      body.discount_amount === undefined ? 0 : Number(body.discount_amount);
    const dueDate = isDate(body.due_date) ? body.due_date : null;
    const billingPeriod = typeof body.billing_period === "string" ? body.billing_period.trim() : "";
    const hasBillingMonth = body.billing_month !== null && body.billing_month !== undefined &&
      body.billing_month !== "";
    const billingMonth = !hasBillingMonth
      ? null
      : typeof body.billing_month === "string" &&
        /^\d{4}-\d{2}$/.test(body.billing_month) &&
        isDate(`${body.billing_month}-01`) ? `${body.billing_month}-01` : null;
    if (!subtotal || !Number.isFinite(discount) || discount < 0 ||
      Math.round(discount * 100) / 100 > subtotal || !dueDate ||
      !billingPeriod || billingPeriod.length > 80 || (hasBillingMonth && !billingMonth)) {
      return failure("Enter a valid amount, discount, due date, and billing period.");
    }
    const { data: invoice, error: invoiceError } = await admin.from("fee_invoices")
      .select("id, issue_date, paid_amount")
      .eq("id", body.id)
      .maybeSingle();
    if (invoiceError || !invoice) return failure("The invoice was not found.", 404);
    if (Number(invoice.paid_amount) > 0) {
      return failure("Only unpaid invoices can be edited.", 409);
    }
    if (dueDate < invoice.issue_date) return failure("Due date cannot precede the issue date.");
    const total = Math.round((subtotal - discount) * 100) / 100;
    const { error } = await admin.from("fee_invoices")
      .update({
        subtotal,
        discount_amount: Math.round(discount * 100) / 100,
        total_amount: total,
        due_date: dueDate,
        billing_period: billingPeriod,
        billing_month: billingMonth,
      })
      .eq("id", body.id);
    if (error) {
      console.error("Invoice update error:", error);
      return failure("Unable to update the invoice.", 500);
    }
    return NextResponse.json({ updated: true });
  }

  if (body.action === "update-payment") {
    if (!isUuid(body.id) || typeof body.payment_method !== "string" ||
      !paymentMethods.includes(body.payment_method as (typeof paymentMethods)[number]) ||
      !isDate(body.payment_date)) {
      return failure("Select a valid payment method and date.");
    }
    const amount = money(body.amount_paid);
    if (!amount) return failure("Enter a positive payment amount.");
    const { data, error } = await admin.from("fee_payments")
      .update({
        amount_paid: amount,
        payment_method: body.payment_method,
        payment_date: body.payment_date,
        remarks: typeof body.remarks === "string" ? body.remarks.trim().slice(0, 500) || null : null,
      })
      .eq("id", body.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      console.error("Fee payment update error:", error);
      return failure(error?.code === "23514" || error?.code === "P0001"
        ? "The updated payment amount exceeds the invoice balance."
        : "Unable to update the payment record.",
      error?.code === "23514" || error?.code === "P0001" ? 409 : 500);
    }
    return NextResponse.json({ updated: true });
  }

  if (body.action === "delete-payment") {
    if (!isUuid(body.id)) return failure("Select a valid payment record.");
    const { data, error } = await admin.from("fee_payments")
      .delete()
      .eq("id", body.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      console.error("Fee payment deletion error:", error);
      return failure("Unable to delete the payment record.", 500);
    }
    return NextResponse.json({ deleted: true });
  }

  if (body.action === "delete-invoice" || body.action === "delete-invoices") {
    const invoiceIds = body.action === "delete-invoice"
      ? isUuid(body.id) ? [body.id] : []
      : Array.isArray(body.invoice_ids) ? [...new Set(body.invoice_ids)] : [];
    if (!invoiceIds.length || invoiceIds.length > 100 || !invoiceIds.every(isUuid)) {
      return failure("Select one or more valid invoices.");
    }
    const reason = typeof body.deletion_reason === "string"
      ? body.deletion_reason.trim().slice(0, 500) || null
      : null;
    const { data: invoices, error: invoiceError } = await admin.from("fee_invoices")
      .select("id, paid_amount")
      .in("id", invoiceIds);
    if (invoiceError || !invoices || invoices.length !== invoiceIds.length ||
      invoices.some((invoice) => Number(invoice.paid_amount) > 0)) {
      console.error("Fee invoice delete validation error:", invoiceError);
      return failure("Only unpaid invoices without payments can be deleted.", 409);
    }
    const { data: deleted, error } = await admin.from("fee_invoices")
      .delete()
      .in("id", invoiceIds)
      .select("id");
    if (error || !deleted || deleted.length !== invoiceIds.length) {
      console.error("Fee invoice deletion error:", error);
      return failure(error?.code === "23503"
        ? "This invoice cannot be deleted while related payment records exist."
        : "Unable to delete the invoice.", error?.code === "23503" ? 409 : 500);
    }
    const { error: logError } = await admin.from("deleted_fee_records")
      .update({ deletion_reason: reason, deleted_by: access.actor.userId })
      .in("original_invoice_id", deleted.map((item) => item.id));
    if (logError) {
      console.error("Deleted fee reason update error:", logError);
      return failure("Invoice deleted, but its deletion reason could not be saved. Check Deleted Fee Records.", 500);
    }
    return NextResponse.json({ deleted: deleted.length });
  }

  return failure("Unknown fee management action.");
}

export async function GET(request: Request) {
  try {
    return await getData(request);
  } catch (error) {
    console.error("Fee workspace GET error:", error);
    return failure("Unable to load fee management data.", 500);
  }
}

export async function POST(request: Request) {
  try {
    return await mutate(request);
  } catch (error) {
    console.error("Fee workspace mutation error:", error);
    return failure("Unable to complete the fee management action.", 500);
  }
}
