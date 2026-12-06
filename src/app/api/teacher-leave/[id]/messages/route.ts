
import { NextResponse } from "next/server";

import {
  getTeacherLeaveActor,
  getOwnTeacherStaffId,
  isUuid,
} from "@/lib/teacher-leave-server";

type RouteContext = {
  params: { id: string } | Promise<{ id: string }>;
};

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function getAuthorizedLeaveRequest(
  actor: NonNullable<
    Awaited<ReturnType<typeof getTeacherLeaveActor>>["actor"]
  >,
  requestId: string
) {
  const { data: leaveRequest, error } = await actor.supabase
    .from("staff_leave_requests")
    .select("id, staff_id")
    .eq("id", requestId)
    .maybeSingle();

  if (error || !leaveRequest) {
    return {
      leaveRequest: null,
      error: errorResponse(
        "Leave application not found or access denied.",
        404
      ),
    };
  }

  if (actor.canViewAll) {
    return { leaveRequest, error: null };
  }

  if (!actor.roles.includes("TEACHER")) {
    return {
      leaveRequest: null,
      error: errorResponse("Access denied.", 403),
    };
  }

  const ownStaff = await getOwnTeacherStaffId(actor);

  if (ownStaff.error || !ownStaff.staffId) {
    return {
      leaveRequest: null,
      error:
        ownStaff.error ??
        errorResponse("Teacher staff record not found.", 403),
    };
  }

  if (leaveRequest.staff_id !== ownStaff.staffId) {
    return {
      leaveRequest: null,
      error: errorResponse(
        "You cannot access another teacher's conversation.",
        403
      ),
    };
  }

  return { leaveRequest, error: null };
}

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const { actor, error } = await getTeacherLeaveActor();

    if (error || !actor) {
      return error ?? errorResponse("Access denied.", 403);
    }

    const { id } = await Promise.resolve(context.params);

    if (!isUuid(id)) {
      return errorResponse("Invalid leave request ID.");
    }

    const access = await getAuthorizedLeaveRequest(actor, id);

    if (access.error || !access.leaveRequest) {
      return access.error ?? errorResponse("Access denied.", 403);
    }

    const { data: messages, error: messagesError } =
      await actor.supabase
        .from("staff_leave_messages")
        .select("id, leave_request_id, sender_id, message, created_at")
        .eq("leave_request_id", id)
        .order("created_at", { ascending: true });

    if (messagesError) {
      console.error("Teacher Leave Messages GET error:", messagesError);
      return errorResponse(
        "Unable to load conversation messages.",
        500
      );
    }

    return NextResponse.json({
      success: true,
      messages: messages ?? [],
      currentUserId: actor.userId,
      canManage: actor.canManage,
    });
  } catch (error) {
    console.error("Teacher Leave Messages GET error:", error);

    return errorResponse(
      "Unable to load the conversation.",
      500
    );
  }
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

    const { id } = await Promise.resolve(context.params);

    if (!isUuid(id)) {
      return errorResponse("Invalid leave request ID.");
    }

    const access = await getAuthorizedLeaveRequest(actor, id);

    if (access.error || !access.leaveRequest) {
      return access.error ?? errorResponse("Access denied.", 403);
    }

    const isTeacher = actor.roles.includes("TEACHER");

    if (!isTeacher && !actor.canManage) {
      return errorResponse(
        "You do not have permission to send messages.",
        403
      );
    }

    if (isTeacher && !actor.canManage) {
      // Teacher can message only in their own application.
      const ownStaff = await getOwnTeacherStaffId(actor);

      if (
        ownStaff.error ||
        ownStaff.staffId !== access.leaveRequest.staff_id
      ) {
        return errorResponse("Access denied.", 403);
      }
    }

    let body: { message?: unknown };

    try {
      body = await request.json();
    } catch {
      return errorResponse("Invalid request body.");
    }

    if (typeof body.message !== "string") {
      return errorResponse("Please enter a valid message.");
    }

    const cleanMessage = body.message.trim();

    if (!cleanMessage) {
      return errorResponse("Message cannot be empty.");
    }

    if (cleanMessage.length > 5000) {
      return errorResponse(
        "Message cannot exceed 5000 characters."
      );
    }

    const { data: newMessage, error: insertError } =
      await actor.supabase
        .from("staff_leave_messages")
        .insert({
          leave_request_id: id,
          sender_id: actor.userId,
          message: cleanMessage,
        })
        .select(
          "id, leave_request_id, sender_id, message, created_at"
        )
        .single();

    if (insertError) {
      console.error(
        "Teacher Leave Messages INSERT error:",
        insertError
      );

      return errorResponse(
        "Unable to send message. Please try again.",
        400
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Message sent successfully.",
        data: newMessage,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Teacher Leave Messages POST error:", error);

    return errorResponse(
      "Unable to send the message.",
      500
    );
  }
}
