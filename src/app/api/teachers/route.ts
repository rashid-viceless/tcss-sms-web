
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasActiveProfile } from "@/lib/security-access";
import {
  normalizePakistaniCnic,
  normalizePakistaniMobile,
} from "@/lib/teacher-details";

const MAX_LENGTH = {
  employee_number: 50,
  first_name: 100,
  last_name: 100,
  phone: 30,
  email: 254,
  address: 1000,
  father_husband_name: 200,
  whatsapp_number: 30,
  cnic_number: 15,
  education: 100,
};

const genders = ["male", "female", "other"];

const employmentTypes = [
  "permanent",
  "contract",
  "part_time",
  "temporary",
];

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function optionalDate(value: unknown): string | null | false {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return isValidDate(value) ? value : false;
}

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function ensureTeacherCreationAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
) {
  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    console.error("Teacher creation profile lookup error:", profileError);

    return {
      allowed: false,
      status: 500,
      error: "Unable to verify the active user profile.",
    } as const;
  }

  if (!hasActiveProfile(profile)) {
    return {
      allowed: false,
      status: 403,
      error: "An active user profile is required.",
    } as const;
  }

  const { data: isSuperAdmin, error: roleError } = await supabase.rpc(
    "is_super_admin"
  );

  if (roleError || isSuperAdmin !== true) {
    return {
      allowed: false,
      status: 403,
      error: "Super Admin permission required.",
    } as const;
  }

  return { allowed: true, status: 200, error: null } as const;
}

export async function POST(request: Request) {
  try {
    // 1. Origin Protection
    if (!isAllowedOrigin(request)) {
      return NextResponse.json(
        { error: "Forbidden request origin." },
        { status: 403 }
      );
    }

    // 2. Authentication
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    // 3. Super Admin Authorization
    const access = await ensureTeacherCreationAccess(supabase, user.id);

    if (!access.allowed) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status }
      );
    }

    // 4. Database Rate Limiting
    const {
      data: rateLimitAllowed,
      error: rateLimitError,
    } = await supabase.rpc("check_teacher_registration_rate_limit");

    if (rateLimitError) {
      console.error("Teacher rate limit error:", rateLimitError);

      return NextResponse.json(
        { error: "Registration security check failed." },
        { status: 500 }
      );
    }

    if (rateLimitAllowed !== true) {
      return NextResponse.json(
        {
          error:
            "Too many registration requests. Please try again after 10 minutes.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": "600",
          },
        }
      );
    }

    // 5. Content Type Validation
    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      );
    }

    // 6. Parse Request Body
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
        { error: "Invalid registration data." },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    // 7. Required Fields
    const requiredFields = [
      "employee_number",
      "first_name",
      "gender",
      "phone",
      "email",
      "password",
    ] as const;

    for (const field of requiredFields) {
      if (
        typeof body[field] !== "string" ||
        (field !== "password" && !body[field].trim())
      ) {
        return NextResponse.json(
          { error: `Valid ${field} is required.` },
          { status: 400 }
        );
      }
    }

    const employeeNumber = (body.employee_number as string).trim();
    const firstName = (body.first_name as string).trim();
    const phone = (body.phone as string).trim();
    const email = (body.email as string).trim().toLowerCase();
    const password = body.password as string;

    if (password.length < 8 || password.length > 72) {
      return NextResponse.json(
        {
          error: "Initial password must contain 8 to 72 characters.",
        },
        { status: 400 }
      );
    }

    if (
      body.last_name !== undefined &&
      body.last_name !== null &&
      typeof body.last_name !== "string"
    ) {
      return NextResponse.json(
        { error: "Invalid last name." },
        { status: 400 }
      );
    }

    if (
      body.address !== undefined &&
      body.address !== null &&
      typeof body.address !== "string"
    ) {
      return NextResponse.json(
        { error: "Invalid address." },
        { status: 400 }
      );
    }

    const lastName =
      typeof body.last_name === "string"
        ? body.last_name.trim()
        : "";

    const address =
      typeof body.address === "string"
        ? body.address.trim()
        : "";

    const fatherHusbandName =
      typeof body.father_husband_name === "string"
        ? body.father_husband_name.trim()
        : "";

    const whatsappInput =
      typeof body.whatsapp_number === "string"
        ? body.whatsapp_number.trim()
        : "";

    const cnicInput =
      typeof body.cnic_number === "string"
        ? body.cnic_number.trim()
        : "";

    const education =
      typeof body.education === "string"
        ? body.education.trim()
        : "";

    // 8. Maximum Length Validation
    if (
      employeeNumber.length > MAX_LENGTH.employee_number ||
      firstName.length > MAX_LENGTH.first_name ||
      lastName.length > MAX_LENGTH.last_name ||
      phone.length > MAX_LENGTH.phone ||
      email.length > MAX_LENGTH.email ||
      address.length > MAX_LENGTH.address ||
      fatherHusbandName.length > MAX_LENGTH.father_husband_name ||
      whatsappInput.length > MAX_LENGTH.whatsapp_number ||
      cnicInput.length > MAX_LENGTH.cnic_number ||
      education.length > MAX_LENGTH.education
    ) {
      return NextResponse.json(
        { error: "One or more fields exceed the allowed length." },
        { status: 400 }
      );
    }

    if (!fatherHusbandName) {
      return NextResponse.json(
        { error: "Father / Husband Name is required." },
        { status: 400 }
      );
    }

    if (
      body.whatsapp_number !== undefined &&
      body.whatsapp_number !== null &&
      typeof body.whatsapp_number !== "string"
    ) {
      return NextResponse.json(
        { error: "Invalid WhatsApp number." },
        { status: 400 }
      );
    }

    if (whatsappInput && !normalizePakistaniMobile(whatsappInput)) {
      return NextResponse.json(
        {
          error:
            "Enter a valid Pakistani mobile number, such as 03XXXXXXXXX or +923XXXXXXXXX.",
        },
        { status: 400 }
      );
    }

    if (
      body.cnic_number !== undefined &&
      body.cnic_number !== null &&
      typeof body.cnic_number !== "string"
    ) {
      return NextResponse.json(
        { error: "Invalid CNIC number." },
        { status: 400 }
      );
    }

    const cnicNumber = cnicInput
      ? normalizePakistaniCnic(cnicInput)
      : null;

    if (cnicInput && !cnicNumber) {
      return NextResponse.json(
        {
          error:
            "CNIC must contain 13 digits in 00000-0000000-0 format.",
        },
        { status: 400 }
      );
    }

    if (
      body.education !== undefined &&
      body.education !== null &&
      typeof body.education !== "string"
    ) {
      return NextResponse.json(
        { error: "Invalid education qualification." },
        { status: 400 }
      );
    }

    // 9. Email Validation
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    // 10. Gender Validation
    if (
      typeof body.gender !== "string" ||
      !genders.includes(body.gender)
    ) {
      return NextResponse.json(
        { error: "Invalid gender." },
        { status: 400 }
      );
    }

    // 11. Employment Type Validation
    if (
      typeof body.employment_type !== "string" ||
      !employmentTypes.includes(body.employment_type)
    ) {
      return NextResponse.json(
        { error: "Invalid employment type." },
        { status: 400 }
      );
    }

    // 12. Date Validation
    const dateOfBirth = optionalDate(body.date_of_birth);
    const joiningDate = optionalDate(body.joining_date);

    if (dateOfBirth === false || joiningDate === false) {
      return NextResponse.json(
        { error: "Invalid date. Use YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().slice(0, 10);

    if (dateOfBirth && dateOfBirth > today) {
      return NextResponse.json(
        { error: "Date of birth cannot be in the future." },
        { status: 400 }
      );
    }

    if (joiningDate && joiningDate > today) {
      return NextResponse.json(
        { error: "Joining date cannot be in the future." },
        { status: 400 }
      );
    }

    // 13. Salary Validation
    if (
      typeof body.base_salary !== "string" &&
      typeof body.base_salary !== "number"
    ) {
      return NextResponse.json(
        { error: "A valid base salary is required." },
        { status: 400 }
      );
    }

    const salaryText = String(body.base_salary).trim();

    if (!/^\d+(\.\d{1,2})?$/.test(salaryText)) {
      return NextResponse.json(
        {
          error:
            "Salary must be a valid number with maximum two decimal places.",
        },
        { status: 400 }
      );
    }

    const salary = Number(salaryText);

    if (
      !Number.isFinite(salary) ||
      salary < 0 ||
      salary > 1000000000
    ) {
      return NextResponse.json(
        { error: "Invalid monthly salary." },
        { status: 400 }
      );
    }

    // 14. Create Admin Client
    const admin = createAdminClient();

    // Verify required teacher detail columns exist.
    const { error: detailsSchemaError } = await admin
      .from("staff")
      .select(
        "father_husband_name, whatsapp_number, cnic_number, education"
      )
      .limit(0);

    if (detailsSchemaError) {
      console.error(
        "Teacher personal-details schema is unavailable:",
        detailsSchemaError
      );

      return NextResponse.json(
        {
          error:
            "Teacher profile fields are not ready. Apply the teacher personal-details SQL migration before registering teachers.",
        },
        { status: 503 }
      );
    }

    // 15. Create Teacher Auth Account With Admin-Set Password
    const { data: createdAccount, error: createAccountError } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: [firstName, lastName]
            .filter(Boolean)
            .join(" "),
          phone,
        },
      });

    if (createAccountError || !createdAccount.user) {
      const errorMessage =
        createAccountError?.message?.toLowerCase() || "";

      if (
        errorMessage.includes("already") ||
        errorMessage.includes("exists") ||
        errorMessage.includes("registered")
      ) {
        return NextResponse.json(
          { error: "An account with this email may already exist." },
          { status: 409 }
        );
      }

      console.error(
        "Teacher account creation error:",
        createAccountError
      );

      return NextResponse.json(
        {
          error:
            createAccountError?.message ||
            "Teacher login account could not be created.",
        },
        { status: 400 }
      );
    }

    const teacherUserId = createdAccount.user.id;

    // 16. Register Teacher Staff Record
    const { data: staffId, error: staffError } =
      await supabase.rpc("register_teacher_staff", {
        p_user_id: teacherUserId,
        p_employee_number: employeeNumber,
        p_first_name: firstName,
        p_last_name: lastName || null,
        p_gender: body.gender,
        p_date_of_birth: dateOfBirth,
        p_phone: phone,
        p_email: email,
        p_address: address || null,
        p_joining_date: joiningDate,
        p_employment_type: body.employment_type,
        p_base_salary: salary,
      });

    // 17. Cleanup Auth Account if Staff Registration Fails
    if (staffError || !staffId) {
      console.error(
        "Teacher staff registration failed:",
        staffError
      );

      try {
        const { error: deleteError } =
          await admin.auth.admin.deleteUser(teacherUserId);

        if (deleteError) {
          console.error("Teacher account cleanup failed:", {
            teacherUserId,
            email,
            error: deleteError,
          });

          return NextResponse.json(
            {
              error:
                "Registration failed. The new login account requires administrator attention.",
            },
            { status: 500 }
          );
        }
      } catch (cleanupError) {
        console.error("Teacher account cleanup exception:", {
          teacherUserId,
          email,
          error: cleanupError,
        });

        return NextResponse.json(
          {
            error:
              "Registration failed. The new login account requires administrator attention.",
          },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { error: "Teacher database registration failed." },
        { status: 400 }
      );
    }

    // 18. Save Additional Teacher Personal Details
    const { error: detailsError } = await admin
      .from("staff")
      .update({
        father_husband_name: fatherHusbandName,
        whatsapp_number: whatsappInput
          ? normalizePakistaniMobile(whatsappInput)
          : null,
        cnic_number: cnicNumber,
        education: education || null,
      })
      .eq("id", staffId);

    if (detailsError) {
      console.error("Teacher personal details save failed:", {
        staffId,
        error: detailsError,
      });

      return NextResponse.json(
        {
          error:
            "Teacher login account and staff record were created, but additional personal details could not be saved. Please contact the administrator.",
          user_id: teacherUserId,
          staff_id: staffId,
        },
        { status: 500 }
      );
    }

    // 19. Success Response
    return NextResponse.json(
      {
        message:
          "Teacher account and registration created successfully. The teacher can now log in using the email and password set by the Super Admin.",
        staff_id: staffId,
        user_id: teacherUserId,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Teacher registration error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
