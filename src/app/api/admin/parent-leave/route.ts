import { connection, NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin"; // agar aapki file ka export naam aur hai to woh use karein

const ALLOWED_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "PRINCIPAL", "DIRECTOR"]);

export async function GET(req: NextRequest) {
  await connection();

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { data: roleRows, error: roleError } = await supabase
      .from("user_roles")
      .select("roles(role_code)")
      .eq("user_id", user.id);

    if (roleError) {
      return NextResponse.json(
        { success: false, error: "Unable to verify permissions." },
        { status: 500 }
      );
    }

    const roles = (roleRows ?? [])
      .flatMap((row: { roles?: { role_code?: string | null } | { role_code?: string | null }[] | null }) =>
        Array.isArray(row.roles) ? row.roles : row.roles ? [row.roles] : []
      )
      .map((r) => (r?.role_code ?? "").toUpperCase());

    if (!roles.some((code) => ALLOWED_ROLES.has(code))) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 }
      );
    }

    const statusParam = (req.nextUrl.searchParams.get("status") ?? "all").toLowerCase();
    const db = createAdminClient();

    let query = db
      .from("parent_leave_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (statusParam !== "all") {
      query = query.eq("leave_status", statusParam);
    }

    const { data: requests, error: reqError } = await query;
    if (reqError) {
      throw reqError;
    }

    const list = requests ?? [];
    const requestIds = list.map((r) => String(r.id));
    const parentIds = [...new Set(list.map((r) => r.parent_id).filter(Boolean))];

    const linksByRequest = new Map<string, string[]>();
    if (requestIds.length > 0) {
      const { data: links } = await db
        .from("parent_leave_request_students")
        .select("leave_request_id, student_id")
        .in("leave_request_id", requestIds);

      for (const link of links ?? []) {
        const key = String(link.leave_request_id);
        const arr = linksByRequest.get(key) ?? [];
        arr.push(String(link.student_id));
        linksByRequest.set(key, arr);
      }
    }

    const allStudentIds = [...new Set([...linksByRequest.values()].flat())];

    const studentsMap = new Map<string, Record<string, unknown>>();
    if (allStudentIds.length > 0) {
      const { data: students } = await db
        .from("students")
        .select("id, admission_number, first_name, last_name, full_name")
        .in("id", allStudentIds);

      for (const s of students ?? []) {
        studentsMap.set(String(s.id), s);
      }
    }

    const parentsMap = new Map<string, Record<string, unknown>>();
    if (parentIds.length > 0) {
      const { data: parents } = await db
        .from("parents")
        .select("*")
        .in("id", parentIds);

      for (const p of parents ?? []) {
        parentsMap.set(String(p.id), p);
      }
    }

    const applications = await Promise.all(
      list.map(async (row) => {
        const studentIds = linksByRequest.get(String(row.id)) ?? [];
        const children = studentIds
          .map((id) => studentsMap.get(id))
          .filter(Boolean);

        let attachment_url: string | null = null;
        if (row.attachment_path) {
          const { data: signed } = await db.storage
            .from("parent-leave-files")
            .createSignedUrl(String(row.attachment_path), 3600);
          attachment_url = signed?.signedUrl ?? null;
        }

        return {
          ...row,
          parent: row.parent_id ? parentsMap.get(String(row.parent_id)) ?? null : null,
          children,
          attachment_url,
        };
      })
    );

    const summary = {
      total: applications.length,
      pending: applications.filter((a) => String(a.leave_status).toLowerCase() === "pending").length,
      approved: applications.filter((a) => String(a.leave_status).toLowerCase() === "approved").length,
      rejected: applications.filter((a) => String(a.leave_status).toLowerCase() === "rejected").length,
      cancelled: applications.filter((a) => String(a.leave_status).toLowerCase() === "cancelled").length,
    };

    return NextResponse.json({
      success: true,
      status: statusParam,
      applications,
      summary,
    });
  } catch (err: unknown) {
    console.error("Admin parent-leave GET error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load parent leave requests." },
      { status: 500 }
    );
  }
}