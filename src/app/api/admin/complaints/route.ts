import { connection, NextRequest, NextResponse } from "next/server";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";
import { createAdminClient } from "@/lib/supabase/admin";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const allowedRoles = ["SUPER_ADMIN", "ADMIN", "PRINCIPAL"] as const;
const allowedStatuses = ["pending", "in_review", "resolved"] as const;
const allowedCategories = [
  "General",
  "Fee",
  "Academics",
  "Transport",
  "Facility",
  "Other",
] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const schoolTimezoneOffset = 5 * 60 * 60 * 1000;

type ComplaintRow = {
  id: string;
  parent_id: string;
  student_id: string | null;
  student_name: string | null;
  class_name: string | null;
  category: string;
  subject: string;
  message: string;
  status: string;
  admin_reply: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders },
  );
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function startOfSchoolDate(value: string) {
  return new Date(
    new Date(`${value}T00:00:00.000Z`).getTime() - schoolTimezoneOffset,
  ).toISOString();
}

function startOfNextSchoolDate(value: string) {
  const nextDate = new Date(`${value}T00:00:00.000Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  return new Date(nextDate.getTime() - schoolTimezoneOffset).toISOString();
}

async function authorizeComplaintStaff() {
  const authorization = await resolveAuthorizationActor();
  if (!authorization.actor) {
    return { actor: null, response: authorization.response };
  }

  const roleResponse = requireAnyRole(authorization.actor, allowedRoles);
  if (roleResponse) {
    return { actor: null, response: roleResponse };
  }

  return { actor: authorization.actor, response: null };
}

export async function GET(request: NextRequest) {
  await connection();

  try {
    const authorization = await authorizeComplaintStaff();
    if (!authorization.actor) return authorization.response;

    const searchParams = request.nextUrl.searchParams;
    const fromDate = searchParams.get("fromDate")?.trim() ?? "";
    const toDate = searchParams.get("toDate")?.trim() ?? "";
    const status = searchParams.get("status") ?? "all";
    const category = searchParams.get("category") ?? "all";

    if (fromDate && !isValidDate(fromDate)) {
      return failure("Start date is invalid.", 400);
    }
    if (toDate && !isValidDate(toDate)) {
      return failure("End date is invalid.", 400);
    }
    if (fromDate && toDate && fromDate > toDate) {
      return failure("Start date must not be after end date.", 400);
    }
    if (
      status !== "all" &&
      !allowedStatuses.includes(status as (typeof allowedStatuses)[number])
    ) {
      return failure("Complaint status is invalid.", 400);
    }
    if (
      category !== "all" &&
      !allowedCategories.includes(category as (typeof allowedCategories)[number])
    ) {
      return failure("Complaint category is invalid.", 400);
    }

    const admin = createAdminClient();
    const complaints: ComplaintRow[] = [];
    const batchSize = 1000;

    for (let offset = 0; ; offset += batchSize) {
      let query = admin
        .from("complaints")
        .select(
          "id, parent_id, student_id, student_name, class_name, category, subject, message, status, admin_reply, created_at, updated_at, resolved_at",
        )
        .order("created_at", { ascending: false })
        .range(offset, offset + batchSize - 1);

      if (fromDate) {
        query = query.gte("created_at", startOfSchoolDate(fromDate));
      }
      if (toDate) {
        query = query.lt("created_at", startOfNextSchoolDate(toDate));
      }
      if (status !== "all") query = query.eq("status", status);
      if (category !== "all") query = query.eq("category", category);

      const { data, error } = await query;
      if (error) {
        console.error("Complaint list query failed:", error);
        return failure("Unable to load complaints.", 500);
      }

      complaints.push(...(data || []));
      if (!data || data.length < batchSize) break;
    }

    const parentIds = [
      ...new Set(complaints.map((complaint) => complaint.parent_id)),
    ];
    const profilesResult = parentIds.length
      ? await admin
          .from("user_profiles")
          .select("id, full_name, email, phone")
          .in("id", parentIds)
      : { data: [], error: null };

    if (profilesResult.error) {
      console.error("Complaint parent profile lookup failed:", profilesResult.error);
      return failure("Unable to load complaint submitter details.", 500);
    }

    const profilesById = new Map<
      string,
      { id: string; full_name: string | null; email: string | null; phone: string | null }
    >(
      (profilesResult.data || []).map((profile) => [
        profile.id,
        profile,
      ]),
    );

    return NextResponse.json(
      {
        complaints: complaints.map((complaint) => ({
          ...complaint,
          parent: profilesById.get(complaint.parent_id) ?? null,
        })),
      },
      { headers: noStoreHeaders },
    );
  } catch (error) {
    console.error("Admin complaints GET error:", error);
    return failure("Unable to load complaints.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  await connection();

  try {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host && new URL(origin).host !== host) {
      return failure("Invalid request origin.", 403);
    }

    const authorization = await authorizeComplaintStaff();
    if (!authorization.actor) return authorization.response;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return failure("Invalid complaint update request.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return failure("Invalid complaint update request.", 400);
    }

    const payload = body as Record<string, unknown>;
    const id = typeof payload.id === "string" ? payload.id.trim() : "";
    const status = typeof payload.status === "string" ? payload.status : "";
    const adminReply =
      payload.admin_reply === null
        ? ""
        : typeof payload.admin_reply === "string"
          ? payload.admin_reply.trim()
          : null;

    if (!uuidPattern.test(id)) {
      return failure("Complaint ID is invalid.", 400);
    }
    if (!allowedStatuses.includes(status as (typeof allowedStatuses)[number])) {
      return failure("Complaint status is invalid.", 400);
    }
    if (adminReply === null || adminReply.length > 5000) {
      return failure("Admin reply must be no more than 5000 characters.", 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("complaints")
      .update({
        status,
        admin_reply: adminReply || null,
        resolved_at: status === "resolved" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select(
        "id, parent_id, student_id, student_name, class_name, category, subject, message, status, admin_reply, created_at, updated_at, resolved_at",
      )
      .maybeSingle();

    if (error) {
      console.error("Complaint update failed:", error);
      return failure("Unable to update this complaint.", 500);
    }
    if (!data) return failure("Complaint not found.", 404);

    return NextResponse.json(
      { complaint: data },
      { headers: noStoreHeaders },
    );
  } catch (error) {
    console.error("Admin complaints PATCH error:", error);
    return failure("Unable to update this complaint.", 500);
  }
}
