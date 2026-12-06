import { connection, NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const status = req.nextUrl.searchParams.get("status");

    return NextResponse.json({
      success: true,
      status: status ?? "all",
      leaves: [],
    });
  } catch (err: unknown) {
    console.error("Admin parent-leave GET error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load parent leave requests." },
      { status: 500 }
    );
  }
}