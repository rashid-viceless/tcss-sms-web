
import { NextRequest, NextResponse } from "next/server";
import {
  getTeacherAttendanceActor,
  isAllowedTeacherAttendanceOrigin,
} from "@/lib/teacher-attendance-server";

export async function POST(request: NextRequest) {
  try {
    // 1. Same-origin protection
    if (!isAllowedTeacherAttendanceOrigin(request)) {
      return NextResponse.json(
        { success: false, error: "Invalid request origin." },
        { status: 403 }
      );
    }

    // 2. Authenticate user
    const { actor, error } = await getTeacherAttendanceActor();

    if (error || !actor) {
      return (
        error ??
        NextResponse.json(
          { success: false, error: "Authentication required." },
          { status: 401 }
        )
      );
    }

    // 3. Only authorized attendance managers can scan
    if (!actor.canManage) {
      return NextResponse.json(
        {
          success: false,
          error: "Only Super Admin and Principal can mark teacher attendance.",
        },
        { status: 403 }
      );
    }

    // 4. Read and validate request
    const body: unknown = await request.json();

    if (
      !body ||
      typeof body !== "object" ||
      !("employee_number" in body) ||
      typeof body.employee_number !== "string"
    ) {
      return NextResponse.json(
        { success: false, error: "Employee number is required." },
        { status: 400 }
      );
    }

    const employeeNumber = body.employee_number.trim();

    if (!employeeNumber || employeeNumber.length > 100) {
      return NextResponse.json(
        { success: false, error: "Invalid employee number." },
        { status: 400 }
      );
    }

    // 5. Call secure database function
    const { data, error: rpcError } = await actor.supabase.rpc(
      "scan_teacher_attendance",
      {
        p_employee_number: employeeNumber,
      }
    );

    if (rpcError) {
      console.error("Teacher QR attendance RPC error:", rpcError);

      const status =
        rpcError.code === "42501"
          ? 403
          : rpcError.code === "22023"
            ? 400
            : 500;

      return NextResponse.json(
        {
          success: false,
          error:
            status === 403
              ? "You do not have permission to mark teacher attendance."
              : status === 400
                ? rpcError.message
                : "Unable to save teacher attendance. Please try again.",
        },
        { status }
      );
    }

    if (!data || typeof data !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid attendance response." },
        { status: 500 }
      );
    }

    // 6. Return teacher card details and scan result
    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (error) {
    console.error("Teacher QR attendance API error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "An unexpected error occurred while scanning the teacher.",
      },
      { status: 500 }
    );
  }
}
