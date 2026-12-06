import { NextResponse } from "next/server";

import {
  calculateAdmissionAge,
  isAdmissionStatus,
  type AdmissionStatus,
} from "@/lib/admission-management";
import { createClient } from "@/lib/supabase/server";

type AdmissionRecord = {
  id: string;
  application_number: string;
  student_name: string;
  father_name: string;
  date_of_birth: string;
  age: number | null;
  cnic_number: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  address: string | null;
  status: AdmissionStatus;
  created_at: string;
};

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
  );
}

function isUUID(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

async function authorizeActiveUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      user: null,
      supabase,
      error: "Unauthorized. Please log in.",
      status: 401,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || !profile.is_active) {
    return {
      user: null,
      supabase,
      error: "Your account is inactive or access is denied.",
      status: 403,
    };
  }

  return { user, supabase, error: null, status: 200 };
}

function serializeApplication(
  record: Record<string, unknown>
): AdmissionRecord {
  const dateOfBirth =
    typeof record.date_of_birth === "string" ? record.date_of_birth : "";
  const status = record.status;

  if (!isAdmissionStatus(status)) {
    throw new Error("Unexpected admission status returned by the database.");
  }

  return {
    id: typeof record.id === "string" ? record.id : "",
    application_number:
      typeof record.application_number === "string"
        ? record.application_number
        : "",
    student_name:
      typeof record.applicant_name === "string" ? record.applicant_name : "",
    father_name:
      typeof record.guardian_name === "string" ? record.guardian_name : "",
    date_of_birth: dateOfBirth,
    age: dateOfBirth ? calculateAdmissionAge(dateOfBirth) : null,
    cnic_number:
      typeof record.cnic_number === "string" ? record.cnic_number : null,
    mobile_number:
      typeof record.guardian_phone === "string" ? record.guardian_phone : null,
    whatsapp_number:
      typeof record.whatsapp_number === "string"
        ? record.whatsapp_number
        : null,
    address: typeof record.address === "string" ? record.address : null,
    status,
    created_at:
      typeof record.created_at === "string" ? record.created_at : "",
  };
}

export async function GET(request: Request) {
  try {
    const authorization = await authorizeActiveUser();

    if (authorization.user === null) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    const { searchParams } = new URL(request.url);
    const page = Number(searchParams.get("page") || "1");
    const pageSize = Number(searchParams.get("pageSize") || "10");
    const statusFilter = searchParams.get("status") || "all";
    const searchTerm = searchParams.get("search")?.trim() || "";

    if (statusFilter !== "all" && !isAdmissionStatus(statusFilter)) {
      return NextResponse.json(
        { error: "Invalid admission status filter." },
        { status: 400 }
      );
    }

    const requestPage = Number.isFinite(page) && page > 0 ? page : 1;
    const requestPageSize =
      Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 10;
    const rangeFrom = (requestPage - 1) * requestPageSize;
    const rangeTo = rangeFrom + requestPageSize - 1;

    let query = authorization.supabase
      .from("admission_applications")
      .select(
        "id, application_number, applicant_name, date_of_birth, guardian_name, guardian_phone, cnic_number, whatsapp_number, address, status, created_at",
        { count: "exact" }
      )
      .order("created_at", { ascending: false });

    if (statusFilter !== "all") {
      query = query.eq("status", statusFilter);
    }

    if (searchTerm) {
      const term = searchTerm.replace(/[%_,()]/g, "");
      query = query.or(
        `application_number.ilike.%${term}%,applicant_name.ilike.%${term}%,guardian_name.ilike.%${term}%,guardian_phone.ilike.%${term}%`
      );
    }

    const { data, count, error } = await query.range(rangeFrom, rangeTo);

    if (error) {
      console.error("Admission directory query error:", error);
      return NextResponse.json(
        { error: "Unable to load the admission directory." },
        { status: 500 }
      );
    }

    const applications = (data || []).map((record) =>
      serializeApplication(record)
    );
    const { data: statusRows, error: statsError } = await authorization.supabase
      .from("admission_applications")
      .select("status");

    if (statsError) {
      console.error("Admission stats query error:", statsError);
      return NextResponse.json(
        { error: "Unable to load the application summary." },
        { status: 500 }
      );
    }

    const statuses = statusRows || [];
    const stats = {
      totalApplications: statuses.length,
      enquiry: statuses.filter((row) => row.status === "enquiry").length,
      approved: statuses.filter((row) => row.status === "approved").length,
      admitted: statuses.filter((row) => row.status === "admitted").length,
      rejected: statuses.filter((row) => row.status === "reject").length,
    };

    return NextResponse.json(
      {
        success: true,
        applications,
        stats,
        pagination: {
          page: requestPage,
          page_size: requestPageSize,
          total_records: count ?? 0,
          total_pages: Math.max(
            1,
            Math.ceil((count ?? 0) / requestPageSize)
          ),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Admission directory error:", error);
    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const authorization = await authorizeActiveUser();

    if (authorization.user === null) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const supabase = authorization.supabase;

    if (body.action === "status-update") {
      if (!isUUID(body.id) || !isAdmissionStatus(body.status)) {
        return NextResponse.json(
          { error: "A valid application id and status are required." },
          { status: 400 }
        );
      }

      const { data, error } = await supabase
        .from("admission_applications")
        .update({ status: body.status })
        .eq("id", body.id)
        .select(
          "id, application_number, applicant_name, date_of_birth, guardian_name, guardian_phone, cnic_number, whatsapp_number, address, status, created_at"
        )
        .maybeSingle();

      if (error) {
        console.error("Admission status update error:", error);
        return NextResponse.json(
          { error: "Unable to update the application status." },
          { status: 500 }
        );
      }

      if (!data) {
        return NextResponse.json(
          { error: "Application not found." },
          { status: 404 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: `Status updated to ${body.status}.`,
          application: serializeApplication(data),
        },
        { status: 200 }
      );
    }

    const studentName =
      typeof body.student_name === "string" ? body.student_name.trim() : "";
    const fatherName =
      typeof body.father_name === "string" ? body.father_name.trim() : "";
    const dateOfBirth = body.date_of_birth;

    if (!studentName || !fatherName || !isValidDate(dateOfBirth)) {
      return NextResponse.json(
        {
          error:
            "Student name, father name, and a valid date of birth not in the future are required.",
        },
        { status: 400 }
      );
    }

    const requestedStatus = body.status ?? "enquiry";
    if (!isAdmissionStatus(requestedStatus)) {
      return NextResponse.json(
        { error: "Invalid admission status." },
        { status: 400 }
      );
    }

    const payload = {
      applicant_name: studentName,
      guardian_name: fatherName,
      date_of_birth: dateOfBirth,
      cnic_number:
        typeof body.cnic_number === "string"
          ? body.cnic_number.trim() || null
          : null,
      guardian_phone:
        typeof body.mobile_number === "string"
          ? body.mobile_number.trim() || null
          : null,
      whatsapp_number:
        typeof body.whatsapp_number === "string"
          ? body.whatsapp_number.trim() || null
          : null,
      address:
        typeof body.address === "string" ? body.address.trim() || null : null,
      status: requestedStatus,
    };

    if (body.id !== undefined) {
      if (!isUUID(body.id)) {
        return NextResponse.json(
          { error: "A valid application id is required." },
          { status: 400 }
        );
      }

      const { data, error } = await supabase
        .from("admission_applications")
        .update(payload)
        .eq("id", body.id)
        .select(
          "id, application_number, applicant_name, date_of_birth, guardian_name, guardian_phone, cnic_number, whatsapp_number, address, status, created_at"
        )
        .maybeSingle();

      if (error) {
        console.error("Admission update error:", error);
        return NextResponse.json(
          { error: "Unable to save the application changes." },
          { status: 500 }
        );
      }

      if (!data) {
        return NextResponse.json(
          { error: "Application not found." },
          { status: 404 }
        );
      }

      return NextResponse.json(
        { success: true, application: serializeApplication(data) },
        { status: 200 }
      );
    }

    const { data, error } = await supabase
      .from("admission_applications")
      .insert({
        ...payload,
        application_date: new Date().toISOString().slice(0, 10),
      })
      .select(
        "id, application_number, applicant_name, date_of_birth, guardian_name, guardian_phone, cnic_number, whatsapp_number, address, status, created_at"
      )
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Unable to generate a unique application number. Please retry." },
          { status: 409 }
        );
      }

      console.error("Admission insert error:", error);
      return NextResponse.json(
        { error: "Unable to create the application record." },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "The application was not returned after saving." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { success: true, application: serializeApplication(data) },
      { status: 201 }
    );
  } catch (error) {
    console.error("Admission save error:", error);
    return NextResponse.json(
      { error: "An unexpected server error occurred while saving the application." },
      { status: 500 }
    );
  }
}
