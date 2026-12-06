import { NextResponse } from "next/server";
import {
  getTeacherAttendanceActor,
  isAllowedTeacherAttendanceOrigin,
  isUuid,
  TEACHER_ATTENDANCE_STATUSES,
} from "@/lib/teacher-attendance-server";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isAllowedTeacherAttendanceOrigin(request)) {
    return NextResponse.json(
      { error: "Forbidden request origin." },
      { status: 403 }
    );
  }

  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  if (!actor.canManage) {
    return NextResponse.json(
      { error: "Only Super Admins and Principals may correct attendance." },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: "Select a valid attendance record." },
      { status: 400 }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return NextResponse.json(
      { error: "Invalid Teacher attendance correction." },
      { status: 400 }
    );
  }

  const body = payload as Record<string, unknown>;
  if (
    typeof body.attendance_status !== "string" ||
    !TEACHER_ATTENDANCE_STATUSES.includes(
      body.attendance_status as (typeof TEACHER_ATTENDANCE_STATUSES)[number]
    ) ||
    (body.remarks !== null && typeof body.remarks !== "string")
  ) {
    return NextResponse.json(
      { error: "Enter a valid attendance status and remarks." },
      { status: 400 }
    );
  }

  const remarks =
    typeof body.remarks === "string" ? body.remarks.trim() : null;
  if (remarks && remarks.length > 1000) {
    return NextResponse.json(
      { error: "Remarks cannot exceed 1000 characters." },
      { status: 400 }
    );
  }

  const { data: corrected, error: correctionError } = await actor.supabase.rpc(
    "correct_teacher_attendance_record",
    {
      p_record_id: id,
      p_attendance_status: body.attendance_status,
      p_remarks: remarks || null,
    }
  );

  if (correctionError || corrected !== true) {
    console.error("Teacher attendance correction RPC error:", correctionError);
    return NextResponse.json(
      { error: "Teacher attendance could not be corrected." },
      { status: correctionError?.code === "42501" ? 403 : 500 }
    );
  }

  return NextResponse.json({ success: true });
}
