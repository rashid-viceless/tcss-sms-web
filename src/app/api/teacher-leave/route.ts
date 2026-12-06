import { NextResponse } from "next/server";

import {
  getOwnTeacherStaffId,
  getTeacherLeaveActor,
  isUuid,
  isValidTeacherLeaveDate,
} from "@/lib/teacher-leave-server";

type LeaveRequestBody = {
  leave_type_id?: unknown;
  start_date?: unknown;
  end_date?: unknown;
  reason?: unknown;
};

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET() {
  try {
    const { actor, error } = await getTeacherLeaveActor();

    if (error || !actor) {
      return error ?? errorResponse("Access denied.", 403);
    }

    let staffId: string | null = null;

    if (!actor.canViewAll) {
      const ownStaff = await getOwnTeacherStaffId(actor);

      if (ownStaff.error || !ownStaff.staffId) {
        return ownStaff.error ?? errorResponse(
          "Teacher staff record not found.",
          403
        );
      }

      staffId = ownStaff.staffId;
    }

    let requestQuery = actor.supabase
      .from("staff_leave_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (staffId) {
      requestQuery = requestQuery.eq("staff_id", staffId);
    }

    const [
      { data: requests, error: requestsError },
      { data: leaveTypes, error: typesError },
    ] = await Promise.all([
      requestQuery,
      actor.supabase
        .from("staff_leave_types")
        .select("*")
        .order("leave_type_name", { ascending: true }),
    ]);

    if (requestsError) {
      return errorResponse(requestsError.message, 500);
    }

    if (typesError) {
      return errorResponse(typesError.message, 500);
    }

    const requestRows = requests ?? [];
    const staffIds = [
      ...new Set(
        requestRows
          .map((item) => item.staff_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    let staffRecords: Array<Record<string, unknown>> = [];

    if (staffIds.length > 0) {
      const { data, error: staffError } = await actor.supabase
        .from("staff")
        .select(
          "id, employee_number, first_name, last_name, department_id, designation_id"
        )
        .in("id", staffIds);

      if (staffError) {
        return errorResponse(staffError.message, 500);
      }

      staffRecords = (data ?? []) as Array<Record<string, unknown>>;
    }

    const staffMap = new Map(
      staffRecords.map((staff) => [staff.id, staff])
    );

    const leaveTypeMap = new Map(
      (leaveTypes ?? []).map((type) => [type.id, type])
    );

    const enrichedRequests = requestRows.map((request) => ({
      ...request,
      staff: staffMap.get(request.staff_id) ?? null,
      leave_type:
        leaveTypeMap.get(request.leave_type_id) ?? null,
    }));

    return NextResponse.json({
      success: true,
      canManage: actor.canManage,
      canViewAll: actor.canViewAll,
      staffId,
      leaveTypes: leaveTypes ?? [],
      requests: enrichedRequests,
    });
  } catch (error) {
    console.error("Teacher Leave GET error:", error);

    return errorResponse(
      "Unable to load Teacher Leave Management data.",
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const { actor, error } = await getTeacherLeaveActor();

    if (error || !actor) {
      return error ?? errorResponse("Access denied.", 403);
    }

    if (!actor.roles.includes("TEACHER")) {
      return errorResponse(
        "Only a Teacher can submit a personal leave application.",
        403
      );
    }

    const ownStaff = await getOwnTeacherStaffId(actor);

    if (ownStaff.error || !ownStaff.staffId) {
      return ownStaff.error ?? errorResponse(
        "Teacher staff record not found.",
        403
      );
    }

    let body: LeaveRequestBody;

    try {
      body = (await request.json()) as LeaveRequestBody;
    } catch {
      return errorResponse("Invalid request body.");
    }

    const leaveTypeId = body.leave_type_id;
    const startDate = body.start_date;
    const endDate = body.end_date;
    const reason = body.reason;

    if (!isUuid(leaveTypeId)) {
      return errorResponse("Please select a valid leave type.");
    }

    if (!isValidTeacherLeaveDate(startDate)) {
      return errorResponse("Please provide a valid start date.");
    }

    if (!isValidTeacherLeaveDate(endDate)) {
      return errorResponse("Please provide a valid end date.");
    }

    if (endDate < startDate) {
      return errorResponse(
        "End date cannot be earlier than start date."
      );
    }

    if (
      reason !== undefined &&
      reason !== null &&
      typeof reason !== "string"
    ) {
      return errorResponse("Invalid leave reason.");
    }

    const cleanReason =
      typeof reason === "string" ? reason.trim() : "";

    if (cleanReason.length > 2000) {
      return errorResponse(
        "Leave reason cannot exceed 2000 characters."
      );
    }

    const { data: leaveType, error: typeError } =
      await actor.supabase
        .from("staff_leave_types")
        .select("id, leave_type_name")
        .eq("id", leaveTypeId)
        .maybeSingle();

    if (typeError || !leaveType) {
      return errorResponse(
        "Selected leave type was not found.",
        404
      );
    }

    const { data: newRequest, error: insertError } =
      await actor.supabase
        .from("staff_leave_requests")
        .insert({
          staff_id: ownStaff.staffId,
          leave_type_id: leaveTypeId,
          start_date: startDate,
          end_date: endDate,
          reason: cleanReason || null,
          leave_status: "pending",
          approved_by: null,
          approved_at: null,
        })
        .select("*")
        .single();

    if (insertError) {
      return errorResponse(insertError.message, 400);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Leave application submitted successfully.",
        request: newRequest,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Teacher Leave POST error:", error);

    return errorResponse(
      "Unable to submit the leave application.",
      500
    );
  }
}