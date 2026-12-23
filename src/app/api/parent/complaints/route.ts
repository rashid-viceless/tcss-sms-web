import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

const COMPLAINTS_TABLE = "complaints";

function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function getAuthClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Route handlers can ignore cookie write failures on read-only contexts
        }
      },
    },
  });
}

async function resolveParentContext(
  supabaseAuth: Awaited<ReturnType<typeof getAuthClient>>,
  db: SupabaseClient
) {
  const {
    data: { user },
    error: authError,
  } = await supabaseAuth.auth.getUser();

  if (authError || !user) {
    return { error: "Unauthorized", status: 401 as const };
  }

  let parentId: string | null = null;

  const { data: byUserId } = await db
    .from("parents")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (byUserId?.id) {
    parentId = String(byUserId.id);
  } else if (user.email) {
    const { data: byEmail } = await db
      .from("parents")
      .select("id")
      .ilike("email", user.email)
      .maybeSingle();
    if (byEmail?.id) parentId = String(byEmail.id);
  }

  const studentIds = new Set<string>();
  const studentMap = new Map<string, string>();

  if (parentId) {
    const { data: links } = await db
      .from("student_guardians")
      .select("student_id")
      .eq("parent_id", parentId);

    for (const row of links ?? []) {
      if (row.student_id) studentIds.add(String(row.student_id));
    }
  }

  if (studentIds.size > 0) {
    const ids = Array.from(studentIds);
    const { data: students } = await db
      .from("students")
      .select("id, first_name, last_name")
      .in("id", ids);

    for (const s of students ?? []) {
      const fullName = [s.first_name, s.last_name]
        .filter(Boolean)
        .join(" ")
        .trim();
      studentMap.set(String(s.id), fullName || "Student");
    }
  }

  return {
    userId: user.id,
    parentId,
    studentIds: Array.from(studentIds),
    studentMap,
  };
}

export async function GET() {
  try {
    const supabaseAuth = await getAuthClient();
    const db: SupabaseClient =
      getServiceClient() ?? (supabaseAuth as unknown as SupabaseClient);
    const ctx = await resolveParentContext(supabaseAuth, db);

    if ("error" in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const filters: string[] = [`created_by.eq.${ctx.userId}`];
    if (ctx.parentId) filters.push(`parent_id.eq.${ctx.parentId}`);
    if (ctx.studentIds.length > 0) {
      filters.push(`student_id.in.(${ctx.studentIds.join(",")})`);
    }

    const query = db
      .from(COMPLAINTS_TABLE)
      .select("*")
      .order("created_at", { ascending: false });

    const { data, error } = await query.or(filters.join(","));

    if (error) {
      if (ctx.parentId) {
        const fallback = await db
          .from(COMPLAINTS_TABLE)
          .select("*")
          .eq("parent_id", ctx.parentId)
          .order("created_at", { ascending: false });

        if (fallback.error) {
          return NextResponse.json(
            { error: fallback.error.message },
            { status: 400 }
          );
        }

        const rows = (fallback.data ?? []).map((row) => ({
          ...row,
          student_name: row.student_id
            ? ctx.studentMap.get(String(row.student_id)) ?? null
            : null,
        }));
        return NextResponse.json({ complaints: rows });
      }

      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const complaints = (data ?? []).map((row) => ({
      ...row,
      student_name: row.student_id
        ? ctx.studentMap.get(String(row.student_id)) ?? null
        : null,
    }));

    return NextResponse.json({ complaints });
  } catch (err) {
    console.error("GET /api/parent/complaints error:", err);
    return NextResponse.json(
      { error: "Unable to load complaints." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabaseAuth = await getAuthClient();
    const db: SupabaseClient =
      getServiceClient() ?? (supabaseAuth as unknown as SupabaseClient);
    const ctx = await resolveParentContext(supabaseAuth, db);

    if ("error" in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const body = await request.json().catch(() => null);
    const subject =
      typeof body?.subject === "string" ? body.subject.trim() : "";
    const description =
      typeof body?.description === "string" ? body.description.trim() : "";
    const category =
      typeof body?.category === "string" && body.category.trim()
        ? body.category.trim()
        : "General";
    const requestedStudentId =
      typeof body?.student_id === "string" && body.student_id.trim()
        ? body.student_id.trim()
        : null;

    if (!subject || !description) {
      return NextResponse.json(
        { error: "Subject and details are required." },
        { status: 400 }
      );
    }

    const studentId =
      requestedStudentId && ctx.studentIds.includes(requestedStudentId)
        ? requestedStudentId
        : null;

    const payload: Record<string, unknown> = {
      subject,
      description,
      category,
      status: "pending",
      student_id: studentId,
      created_by: ctx.userId,
    };

    if (ctx.parentId) {
      payload.parent_id = ctx.parentId;
    }

    const { data, error } = await db
      .from(COMPLAINTS_TABLE)
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(
      {
        complaint: {
          ...data,
          student_name: data?.student_id
            ? ctx.studentMap.get(String(data.student_id)) ?? null
            : null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/parent/complaints error:", err);
    return NextResponse.json(
      { error: "Unable to submit complaint." },
      { status: 500 }
    );
  }
}