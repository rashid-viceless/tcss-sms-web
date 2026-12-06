import { NextResponse } from "next/server";

import {
  getTeacherLeaveActor,
  isUuid,
  isValidTeacherLeaveDecision,
} from "@/lib/teacher-leave-server";

type RouteContext = {
  params: { id: string } | Promise<{ id: string }>;
};

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(
  request: Request,
  context: RouteContext
) {
  try {
    const { actor, error } = await getTeacherLeaveActor();

    if (error || !actor) {
      return error ?? errorResponse("Access denied.", 403);
    }

    if (!actor.canManage) {
      return errorResponse(
        "You do not have permission to process leave applications.",
        403
      );
    }

    const { id } = await Promise.resolve(context.params);

    if (!isUuid(id)) {
      return errorResponse("Invalid leave request ID.");
    }

    let body: { decision?: unknown };

    try {
      body = await request.json();
    } catch {
      return errorResponse("Invalid request body.");
    }

    if (!isValidTeacherLeaveDecision(body.decision)) {
      return errorResponse(
        "Decision must be approved or rejected."
      );
    }

    const { data, error: rpcError } = await actor.supabase.rpc(
      "process_staff_leave_request",
      {
        p_request_id: id,
        p_decision: body.decision,
      }
    );

    if (rpcError) {
      return errorResponse(rpcError.message, 400);
    }

    if (data !== true) {
      return errorResponse(
        "The leave request could not be processed.",
        400
      );
    }

    return NextResponse.json({
      success: true,
      message:
        body.decision === "approved"
          ? "Leave application approved successfully."
          : "Leave application rejected successfully.",
    });
  } catch (error) {
    console.error("Teacher Leave Decision API error:", error);

    return errorResponse(
      "Unable to process the leave application.",
      500
    );
  }
}