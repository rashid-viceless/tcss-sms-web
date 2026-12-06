import { NextResponse } from "next/server";
import {
  failureResponse,
  getActiveTeacherRoster,
  getOwnTeacherStaffId,
  getTeacherAttendanceActor,
  isValidTeacherAttendanceDate,
  type TeacherAttendanceSupabase,
} from "@/lib/teacher-attendance-server";

type StatusCounts = {
  present: number;
  absent: number;
  late: number;
  leave: number;
  not_marked: number;
};

function emptyCounts(): StatusCounts {
  return { present: 0, absent: 0, late: 0, leave: 0, not_marked: 0 };
}

function percentage(counts: StatusCounts) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return total ? ((counts.present + counts.late) / total) * 100 : 0;
}

async function getSessions(
  supabase: TeacherAttendanceSupabase,
  dateFrom: string,
  dateTo: string
) {
  return supabase
    .from("teacher_attendance_sessions")
    .select("id, attendance_date")
    .gte("attendance_date", dateFrom)
    .lte("attendance_date", dateTo)
    .order("attendance_date", { ascending: true });
}

async function getSessionRecords(
  supabase: TeacherAttendanceSupabase,
  sessionIds: string[],
  staffIds?: string[]
) {
  const rows: {
    attendance_session_id: string;
    staff_id: string;
    attendance_status: string;
    employee_number_snapshot: string | null;
    teacher_name_snapshot: string;
  }[] = [];

  if (!sessionIds.length || staffIds?.length === 0) return rows;

  const batchSize = 500;
  for (let offset = 0; offset < sessionIds.length; offset += batchSize) {
    let query = supabase
      .from("teacher_attendance_records")
      .select(
        "attendance_session_id, staff_id, attendance_status, employee_number_snapshot, teacher_name_snapshot"
      )
      .in("attendance_session_id", sessionIds.slice(offset, offset + batchSize));

    if (staffIds) query = query.in("staff_id", staffIds);

    for (let pageOffset = 0; ; pageOffset += batchSize) {
      const { data, error } = await query
        .order("attendance_session_id", { ascending: true })
        .range(pageOffset, pageOffset + batchSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < batchSize) break;
    }
  }

  return rows;
}

export async function GET(request: Request) {
  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  const params = new URL(request.url).searchParams;
  const type = params.get("type");
  if (type !== "daily" && type !== "monthly") {
    return failureResponse("Choose a daily or monthly Teacher attendance report.", 400);
  }

  let dateFrom: string;
  let dateTo: string;
  if (type === "daily") {
    const date = params.get("date");
    if (!isValidTeacherAttendanceDate(date)) {
      return failureResponse("Select a valid attendance date.", 400);
    }
    dateFrom = date;
    dateTo = date;
  } else {
    const month = params.get("month") || "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return failureResponse("Select a valid report month.", 400);
    }
    const [yearText, monthText] = month.split("-");
    const year = Number(yearText);
    if (year < 1900 || year > 9998) {
      return failureResponse("Select a valid report year.", 400);
    }
    dateFrom = `${month}-01`;
    dateTo = new Date(
      Date.UTC(year, Number(monthText), 0)
    ).toISOString().slice(0, 10);
  }

  let staffIds: string[];
  let roster:
    | Awaited<ReturnType<typeof getActiveTeacherRoster>>["roster"]
    | null;
  let scope: "school" | "self";

  if (actor.canManage) {
    const rosterResult = await getActiveTeacherRoster(actor);
    if (rosterResult.error) return rosterResult.error;
    roster = rosterResult.roster;
    staffIds = roster.map((teacher) => teacher.staff_id);
    scope = "school";
  } else {
    const ownStaff = await getOwnTeacherStaffId(actor);
    if (ownStaff.error) return ownStaff.error;
    roster = [{ staff_id: ownStaff.staffId!, employee_number: null, first_name: "", last_name: null }];
    staffIds = [ownStaff.staffId!];
    scope = "self";
  }

  const { data: sessions, error: sessionsError } = await getSessions(
    actor.supabase,
    dateFrom,
    dateTo
  );
  if (sessionsError) {
    console.error("Teacher attendance report session lookup error:", sessionsError);
    return failureResponse("Unable to load attendance reporting dates.", 500);
  }

  let records: Awaited<ReturnType<typeof getSessionRecords>>;
  try {
    records = await getSessionRecords(
      actor.supabase,
      (sessions || []).map((session) => session.id),
      type === "monthly" && actor.canManage ? undefined : staffIds
    );
  } catch (recordsError) {
    console.error("Teacher attendance report records lookup error:", recordsError);
    return failureResponse("Unable to load attendance report records.", 500);
  }

  const rosterByStaff = new Map(
    (roster || []).map((teacher) => [teacher.staff_id, teacher])
  );
  const countsByStaff = new Map<string, StatusCounts>();
  const reportingDates = (sessions || []).map((session) => session.attendance_date);

  for (const staffId of staffIds) {
    const counts = emptyCounts();
    counts.not_marked = type === "daily" ? 1 : reportingDates.length;
    countsByStaff.set(staffId, counts);
  }

  const sessionById = new Map(
    (sessions || []).map((session) => [session.id, session.attendance_date])
  );
  const savedTeacherById = new Map(
    records.map((record) => [
      record.staff_id,
      {
        employee_number: record.employee_number_snapshot,
        teacher_name: record.teacher_name_snapshot,
      },
    ])
  );
  const dailyCounts = emptyCounts();
  if (type === "daily") {
    dailyCounts.not_marked = staffIds.length;
  }

  for (const record of records) {
    if (!sessionById.has(record.attendance_session_id)) continue;
    let staffCounts = countsByStaff.get(record.staff_id);
    if (!staffCounts && type === "monthly" && actor.canManage) {
      staffCounts = emptyCounts();
      countsByStaff.set(record.staff_id, staffCounts);
    }
    if (!staffCounts) continue;

    if (record.attendance_status in staffCounts && record.attendance_status !== "not_marked") {
      const status = record.attendance_status as keyof StatusCounts;
      staffCounts[status] += 1;
      staffCounts.not_marked = Math.max(0, staffCounts.not_marked - 1);

      if (type === "daily") {
        dailyCounts[status] += 1;
        dailyCounts.not_marked = Math.max(0, dailyCounts.not_marked - 1);
      }
    }
  }

  if (type === "daily") {
    const total = staffIds.length;
    return NextResponse.json({
      report_type: "daily",
      scope,
      attendance_date: dateFrom,
      attendance_session_exists: (sessions || []).length > 0,
      total_eligible_teachers: total,
      counts: {
        ...dailyCounts,
        attendance_percentage: percentage(dailyCounts),
      },
      teachers: staffIds.map((staffId) => ({
        ...rosterByStaff.get(staffId),
        staff_id: staffId,
        ...countsByStaff.get(staffId),
      })),
    });
  }

  const teachers = [...countsByStaff.keys()].map((staffId) => {
    const teacher = rosterByStaff.get(staffId);
    const counts = countsByStaff.get(staffId) || emptyCounts();
    const savedTeacher = savedTeacherById.get(staffId);
    return {
      staff_id: staffId,
      employee_number:
        teacher?.employee_number || savedTeacher?.employee_number || null,
      teacher_name:
        [teacher?.first_name, teacher?.last_name].filter(Boolean).join(" ") ||
        savedTeacher?.teacher_name ||
        "",
      ...counts,
      attendance_percentage: percentage(counts),
    };
  });
  const totals = emptyCounts();
  for (const teacher of teachers) {
    totals.present += teacher.present;
    totals.absent += teacher.absent;
    totals.late += teacher.late;
    totals.leave += teacher.leave;
    totals.not_marked += teacher.not_marked;
  }

  return NextResponse.json({
    report_type: "monthly",
    scope,
    month: params.get("month"),
    reporting_days: reportingDates.length,
    total_eligible_teachers: staffIds.length,
    teachers,
    totals: {
      ...totals,
      attendance_percentage: percentage(totals),
    },
  });
}
