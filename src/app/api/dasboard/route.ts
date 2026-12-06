import { NextRequest, NextResponse } from "next/server";


function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : fallback;
}

function shiftDateIso(dateIso: string, deltaDays: number): string {
  const m = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateIso;
  const d = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const now = new Date();
    const todayDefault = `${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get("date") || "")
      ? String(searchParams.get("date"))
      : todayDefault;
    const yesterdayDate = shiftDateIso(selectedDate, -1);

    const origin = req.nextUrl.origin;
    const cookieHeader = req.headers.get("cookie") || "";
    const authHeader = req.headers.get("authorization") || "";

    const headers: HeadersInit = {};
    if (cookieHeader) headers["cookie"] = cookieHeader;
    if (authHeader) headers["authorization"] = authHeader;

    const safeFetchJson = async (url: string) => {
      try {
        const res = await fetch(url, { headers, cache: "no-store" });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };

    const [feeReport, generalReport, stuAttSummary, teaAttSummary] =
      await Promise.all([
        safeFetchJson(
          `${origin}/api/fees/summary?date=${encodeURIComponent(selectedDate)}`
        ),
        safeFetchJson(
          `${origin}/api/reports?date=${encodeURIComponent(selectedDate)}`
        ),
        safeFetchJson(
          `${origin}/api/attendance/summary?date=${encodeURIComponent(selectedDate)}`
        ),
        safeFetchJson(
          `${origin}/api/teacher-attendance/summary?date=${encodeURIComponent(selectedDate)}`
        ),
      ]);

    const feeSrc = feeReport || generalReport || {};
    const totalCollected = toNum(
      feeSrc.total_collected ?? feeSrc.totalCollected ?? feeSrc.collected_total,
      0
    );
    const todayCollection = toNum(
      feeSrc.today_collection ?? feeSrc.date_collection ?? feeSrc.todayCollected,
      0
    );
    const yesterdayCollection = toNum(
      feeSrc.yesterday_collection ??
        feeSrc.yesterdayCollection ??
        feeSrc.by_date?.[yesterdayDate],
      0
    );
    const currentMonthCollection = toNum(
      feeSrc.current_month_collection ??
        feeSrc.month_collection ??
        feeSrc.monthlyCollected,
      0
    );
    const pendingDues = toNum(
      feeSrc.pending_dues ?? feeSrc.total_dues ?? feeSrc.pendingAmount,
      0
    );

    const stuSrc = stuAttSummary?.summary || stuAttSummary || {};
    const teaSrc = teaAttSummary?.summary || teaAttSummary || {};

    const rawClasses = Array.isArray(stuAttSummary?.classes)
      ? stuAttSummary.classes
      : Array.isArray(generalReport?.class_breakdown)
        ? generalReport.class_breakdown
        : Array.isArray(feeReport?.class_breakdown)
          ? feeReport.class_breakdown
          : [];

    const classBreakdown = rawClasses.map(
      (c: Record<string, unknown>, idx: number) => ({
        class_id: String(c.class_id ?? c.id ?? idx),
        class_name: String(c.class_name ?? c.name ?? `Class ${idx + 1}`),
        total_students: toNum(c.total_students ?? c.total ?? c.student_count, 0),
        male_count: toNum(c.male_count ?? c.male ?? 0),
        female_count: toNum(c.female_count ?? c.female ?? 0),
        present_count: toNum(c.present_count ?? c.present ?? 0),
        leave_count: toNum(c.leave_count ?? c.leave ?? 0),
        absent_count: toNum(c.absent_count ?? c.absent ?? 0),
        yesterday_collection: toNum(
          c.yesterday_collection ?? c.yesterday_amount ?? 0
        ),
      })
    );

    return NextResponse.json({
      date: selectedDate,
      yesterday: yesterdayDate,
      collection: {
        total_collected: totalCollected,
        today_collection: todayCollection,
        yesterday_collection: yesterdayCollection,
        current_month_collection: currentMonthCollection,
        pending_dues: pendingDues,
      },
      student_attendance: {
        total: toNum(stuSrc.total ?? stuSrc.total_students, 0),
        male: toNum(stuSrc.male ?? stuSrc.male_count, 0),
        female: toNum(stuSrc.female ?? stuSrc.female_count, 0),
        present: toNum(stuSrc.present ?? stuSrc.present_count, 0),
        leave: toNum(stuSrc.leave ?? stuSrc.leave_count, 0),
        absent: toNum(stuSrc.absent ?? stuSrc.absent_count, 0),
      },
      teacher_attendance: {
        total: toNum(teaSrc.total ?? teaSrc.total_teachers, 0),
        male: toNum(teaSrc.male ?? teaSrc.male_count, 0),
        female: toNum(teaSrc.female ?? teaSrc.female_count, 0),
        present: toNum(teaSrc.present ?? teaSrc.present_count, 0),
        leave: toNum(teaSrc.leave ?? teaSrc.leave_count, 0),
        absent: toNum(teaSrc.absent ?? teaSrc.absent_count, 0),
      },
      class_breakdown: classBreakdown,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Dashboard summary load nahi ho saki.",
      },
      { status: 500 }
    );
  }
}