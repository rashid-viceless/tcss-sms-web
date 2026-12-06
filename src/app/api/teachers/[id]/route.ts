import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  normalizePakistaniCnic,
  normalizePakistaniMobile,
} from "@/lib/teacher-details";

const editableTextFields = {
  employee_number: 50,
  first_name: 100,
  last_name: 100,
  phone: 30,
  address: 1000,
  father_husband_name: 200,
  education: 100,
} as const;

const employmentTypes = [
  "permanent",
  "contract",
  "part_time",
  "temporary",
] as const;

const employmentStatuses = ["active", "inactive"] as const;
const genders = ["male", "female", "other"] as const;

function isAllowedOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

async function verifySuperAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: NextResponse.json(
        { error: "Unauthorized access." },
        { status: 401 }
      ),
      user: null,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.is_active) {
    return {
      error: NextResponse.json(
        { error: "Active user profile required." },
        { status: 403 }
      ),
      user: null,
    };
  }

  const { data: isSuperAdmin, error: roleError } =
    await supabase.rpc("is_super_admin");

  if (roleError || isSuperAdmin !== true) {
    return {
      error: NextResponse.json(
        { error: "Super Admin permission required." },
        { status: 403 }
      ),
      user: null,
    };
  }

  return { error: null, user };
}

async function verifyTeacher(admin: ReturnType<typeof createAdminClient>, id: string) {
  const { data: staff, error: staffError } = await admin
    .from("staff")
    .select("id, user_id")
    .eq("id", id)
    .maybeSingle();

  if (staffError) {
    console.error("Teacher lookup failed:", staffError);
    return {
      staff: null,
      response: NextResponse.json(
        { error: "Unable to verify teacher record." },
        { status: 500 }
      ),
    };
  }

  if (!staff?.user_id) {
    return {
      staff: null,
      response: NextResponse.json(
        { error: "Teacher record not found." },
        { status: 404 }
      ),
    };
  }

  const { data: assignments, error: assignmentError } = await admin
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", staff.user_id);

  if (assignmentError) {
    console.error("Teacher role verification failed:", assignmentError);
    return {
      staff: null,
      response: NextResponse.json(
        { error: "Unable to verify teacher account." },
        { status: 500 }
      ),
    };
  }

  const isTeacher = (assignments || []).some((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code === "TEACHER";
  });

  if (!isTeacher) {
    return {
      staff: null,
      response: NextResponse.json(
        { error: "The selected account is not a Teacher." },
        { status: 403 }
      ),
    };
  }

  return { staff, response: null };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifySuperAdmin();

    if (auth.error) return auth.error;

    const { id } = await params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id
      )
    ) {
      return NextResponse.json(
        { error: "Invalid teacher ID." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: staff, error: staffError } = await admin
      .from("staff")
      .select(
        "id, user_id, employee_number, first_name, last_name, gender, date_of_birth, phone, email, address, photo_url, department_id, designation_id, joining_date, employment_type, employment_status, base_salary, father_husband_name, whatsapp_number, cnic_number, education"
      )
      .eq("id", id)
      .maybeSingle();

    if (staffError) {
      console.error("Teacher profile lookup failed:", staffError);
      return NextResponse.json(
        { error: "Unable to load teacher profile." },
        { status: 500 }
      );
    }

    if (!staff?.user_id) {
      return NextResponse.json(
        { error: "Teacher record not found." },
        { status: 404 }
      );
    }

    const { data: assignments, error: assignmentError } = await admin
      .from("user_roles")
      .select("roles(role_code)")
      .eq("user_id", staff.user_id);

    if (assignmentError) {
      console.error("Teacher profile role check failed:", assignmentError);
      return NextResponse.json(
        { error: "Unable to verify teacher account." },
        { status: 500 }
      );
    }

    const isTeacher = (assignments || []).some((assignment) => {
      const roleData = assignment.roles;
      const role = Array.isArray(roleData) ? roleData[0] : roleData;
      return role?.role_code === "TEACHER";
    });

    if (!isTeacher) {
      return NextResponse.json(
        { error: "The selected account is not a Teacher." },
        { status: 403 }
      );
    }

    const [
      { data: account, error: accountError },
      departmentResult,
      designationResult,
    ] = await Promise.all([
      admin
        .from("user_profiles")
        .select("full_name, email, profile_photo_url, is_active")
        .eq("id", staff.user_id)
        .maybeSingle(),

      staff.department_id
        ? admin
            .from("departments")
            .select("department_name")
            .eq("id", staff.department_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),

      staff.designation_id
        ? admin
            .from("designations")
            .select("designation_name")
            .eq("id", staff.designation_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (
      accountError ||
      departmentResult.error ||
      designationResult.error
    ) {
      console.error("Teacher profile related data lookup failed:", {
        account: accountError,
        department: departmentResult.error,
        designation: designationResult.error,
      });

      return NextResponse.json(
        { error: "Unable to load complete teacher profile." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        teacher: {
          ...staff,
          full_name:
            account?.full_name ||
            [staff.first_name, staff.last_name].filter(Boolean).join(" "),
          email: staff.email || account?.email || null,
          photo_url:
            staff.photo_url || account?.profile_photo_url || null,
          account_is_active: account?.is_active ?? false,
          department_name:
            departmentResult.data?.department_name || "Not Assigned",
          designation_name:
            designationResult.data?.designation_name || "Not Assigned",
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  } catch (error) {
    console.error("Teacher profile API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    const auth = await verifySuperAdmin();

    if (auth.error) return auth.error;

    const { id } = await params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id
      )
    ) {
      return NextResponse.json(
        { error: "Invalid teacher ID." },
        { status: 400 }
      );
    }

    let parsedBody: unknown;

    try {
      parsedBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    if (
      typeof parsedBody !== "object" ||
      parsedBody === null ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        { error: "Invalid teacher update." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    const allowedFields = new Set([
      ...Object.keys(editableTextFields),
      "gender",
      "date_of_birth",
      "joining_date",
      "employment_type",
      "employment_status",
      "base_salary",
      "account_is_active",
      "father_husband_name",
      "whatsapp_number",
      "cnic_number",
      "education",
    ]);

    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
      return NextResponse.json(
        { error: "One or more fields cannot be updated." },
        { status: 400 }
      );
    }

    const staffUpdates: Record<string, string | number | null> = {};

    for (const [field, maxLength] of Object.entries(editableTextFields)) {
      if (!(field in body)) continue;

      const value = body[field];

      if (typeof value !== "string" || value.trim().length > maxLength) {
        return NextResponse.json(
          { error: `Invalid ${field.replaceAll("_", " ")}.` },
          { status: 400 }
        );
      }

      if (
        (field === "employee_number" ||
          field === "first_name" ||
          field === "phone" ||
          field === "father_husband_name") &&
        !value.trim()
      ) {
        return NextResponse.json(
          { error: `${field.replaceAll("_", " ")} is required.` },
          { status: 400 }
        );
      }

      if (
        field === "phone" &&
        (value.replace(/\D/g, "").length < 7 ||
          value.replace(/\D/g, "").length > 20)
      ) {
        return NextResponse.json(
          { error: "Please enter a valid phone number." },
          { status: 400 }
        );
      }

      staffUpdates[field] = value.trim() || null;
    }

    if ("whatsapp_number" in body) {
      if (
        body.whatsapp_number !== null &&
        typeof body.whatsapp_number !== "string"
      ) {
        return NextResponse.json(
          { error: "Invalid WhatsApp number." },
          { status: 400 }
        );
      }

      const value =
        typeof body.whatsapp_number === "string"
          ? body.whatsapp_number.trim()
          : "";

      const normalized = value ? normalizePakistaniMobile(value) : null;

      if (value && (!normalized || value.length > 30)) {
        return NextResponse.json(
          { error: "Enter a valid Pakistani WhatsApp mobile number." },
          { status: 400 }
        );
      }

      staffUpdates.whatsapp_number = normalized;
    }

    if ("cnic_number" in body) {
      if (
        body.cnic_number !== null &&
        typeof body.cnic_number !== "string"
      ) {
        return NextResponse.json(
          { error: "Invalid CNIC number." },
          { status: 400 }
        );
      }

      const value =
        typeof body.cnic_number === "string"
          ? body.cnic_number.trim()
          : "";

      const normalized = value ? normalizePakistaniCnic(value) : null;

      if (value && (!normalized || value.length > 15)) {
        return NextResponse.json(
          {
            error:
              "CNIC must contain 13 digits in 00000-0000000-0 format.",
          },
          { status: 400 }
        );
      }

      staffUpdates.cnic_number = normalized;
    }

    if ("education" in body) {
      if (
        body.education !== null &&
        (typeof body.education !== "string" ||
          body.education.trim().length > 100)
      ) {
        return NextResponse.json(
          {
            error:
              "Education qualification cannot exceed 100 characters.",
          },
          { status: 400 }
        );
      }

      staffUpdates.education =
        typeof body.education === "string"
          ? body.education.trim() || null
          : null;
    }

    if ("gender" in body) {
      if (
        typeof body.gender !== "string" ||
        !genders.includes(body.gender as (typeof genders)[number])
      ) {
        return NextResponse.json(
          { error: "Invalid gender." },
          { status: 400 }
        );
      }

      staffUpdates.gender = body.gender;
    }

    for (const field of ["date_of_birth", "joining_date"] as const) {
      if (!(field in body)) continue;

      const value = body[field];

      if (value !== null && value !== "" && !isValidDate(value)) {
        return NextResponse.json(
          { error: `Invalid ${field.replaceAll("_", " ")}.` },
          { status: 400 }
        );
      }

      if (
        typeof value === "string" &&
        value > new Date().toISOString().slice(0, 10)
      ) {
        return NextResponse.json(
          {
            error: `${field.replaceAll("_", " ")} cannot be in the future.`,
          },
          { status: 400 }
        );
      }

      staffUpdates[field] = value ? (value as string) : null;
    }

    if ("employment_type" in body) {
      if (
        typeof body.employment_type !== "string" ||
        !employmentTypes.includes(
          body.employment_type as (typeof employmentTypes)[number]
        )
      ) {
        return NextResponse.json(
          { error: "Invalid employment type." },
          { status: 400 }
        );
      }

      staffUpdates.employment_type = body.employment_type;
    }

    if ("employment_status" in body) {
      if (
        typeof body.employment_status !== "string" ||
        !employmentStatuses.includes(
          body.employment_status as (typeof employmentStatuses)[number]
        )
      ) {
        return NextResponse.json(
          {
            error: "Employment status must be active or inactive.",
          },
          { status: 400 }
        );
      }

      staffUpdates.employment_status = body.employment_status;
    }

    if ("base_salary" in body) {
      const salaryText = String(body.base_salary).trim();
      const salary = Number(salaryText);

      if (
        !/^\d+(\.\d{1,2})?$/.test(salaryText) ||
        !Number.isFinite(salary) ||
        salary < 0 ||
        salary > 1_000_000_000
      ) {
        return NextResponse.json(
          { error: "Please enter a valid monthly salary." },
          { status: 400 }
        );
      }

      staffUpdates.base_salary = salary;
    }

    if (
      "account_is_active" in body &&
      typeof body.account_is_active !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Account status must be active or inactive." },
        { status: 400 }
      );
    }

    if (
      Object.keys(staffUpdates).length === 0 &&
      !("account_is_active" in body)
    ) {
      return NextResponse.json(
        { error: "No teacher changes were provided." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const verification = await verifyTeacher(admin, id);

    if (verification.response) return verification.response;

    const staff = verification.staff!;

    if (Object.keys(staffUpdates).length > 0) {
      const { error: updateError } = await admin
        .from("staff")
        .update(staffUpdates)
        .eq("id", id);

      if (updateError) {
        console.error("Teacher update failed:", updateError);

        return NextResponse.json(
          {
            error: `Unable to update teacher information: ${updateError.message}`,
            code: updateError.code,
            details: updateError.details,
            hint: updateError.hint,
          },
          { status: 500 }
        );
      }
    }

    if ("account_is_active" in body) {
      const { error: accountUpdateError } = await admin
        .from("user_profiles")
        .update({ is_active: body.account_is_active })
        .eq("id", staff.user_id);

      if (accountUpdateError) {
        console.error(
          "Teacher account status update failed:",
          accountUpdateError
        );

        return NextResponse.json(
          {
            error:
              "Teacher information was updated, but the account status could not be changed.",
            details: accountUpdateError.message,
          },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      message: "Teacher updated successfully.",
    });
  } catch (error) {
    console.error("Teacher update API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}