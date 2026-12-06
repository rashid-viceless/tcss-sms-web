import { NextResponse } from "next/server";
import {
  failureResponse,
  getActiveTeacherRoster,
  getOwnTeacherStaffId,
  getTeacherAttendanceActor,
  isValidTeacherAttendanceDate,
  type TeacherAttendanceSupabase,
} from "@/lib/teacher-attendance-server";

type SummaryCounts = {
  present: number;
  absent: number;
  late: number;
  leave: number;
  not_marked: number;
  expected: number;
  marked: number;
  attendance_percentage: number;
};

type RangeSummary = SummaryCounts & {
  date_from: string;
  date_to: string;
  reporting_days: number;
};

type PeriodSummary = SummaryCounts & {
  reporting_days: number;
};

function emptyCounts(): SummaryCounts {
  return {
    present: 0,
    absent: 0,
    late: 0,
    leave: 0,
    not_marked: 0,
    expected: 0,
    marked: 0,
    attendance_percentage: 0,
  };
}

function finishCounts(counts: SummaryCounts) {
  counts.marked = counts.present + counts.absent + counts.late + counts.leave;
  counts.attendance_percentage = counts.expected
    ? ((counts.present + counts.late) / counts.expected) * 100
    : 0;
  return counts;
}

async function loadSessions(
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

async function loadRecords(
  supabase: TeacherAttendanceSupabase,
  sessionIds: string[],
  staffIds?: string[]
) {
  const rows: {
    attendance_session_id: string;
    staff_id: string;
    attendance_status: string;
  }[] = [];
  const pageSize = 500;

  if (!sessionIds.length || staffIds?.length === 0) return rows;

  for (let offset = 0; offset < sessionIds.length; offset += pageSize) {
    const batch = sessionIds.slice(offset, offset + pageSize);
    for (let page = 0; ; page += 1) {
      let query = supabase
        .from("teacher_attendance_records")
        .select("attendance_session_id, staff_id, attendance_status")
        .in("attendance_session_id", batch)
        .order("attendance_session_id", { ascending: true });

      if (staffIds) query = query.in("staff_id", staffIds);

      const { data, error } = await query.range(
        page * pageSize,
        (page + 1) * pageSize - 1
      );

      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
  }

  return rows;
}

function countsForSessions(
  sessions: { id: string; attendance_date: string }[],
  records: {
    attendance_session_id: string;
    staff_id: string;
    attendance_status: string;
  }[],
  staffIds: string[]
) {
  const counts = emptyCounts();
  counts.expected = sessions.length * staffIds.length;
  counts.not_marked = counts.expected;
  const sessionIdSet = new Set(sessions.map((session) => session.id));
  const staffIdSet = new Set(staffIds);

  for (const record of records) {
    if (
      !sessionIdSet.has(record.attendance_session_id) ||
      !["present", "absent", "late", "leave"].includes(record.attendance_status)
    ) {
      continue;
    }
    if (!staffIdSet.has(record.staff_id)) counts.expected += 1;
    counts[record.attendance_status as keyof Pick<
      SummaryCounts,
      "present" | "absent" | "late" | "leave"
    >] += 1;
    if (staffIdSet.has(record.staff_id)) {
      counts.not_marked = Math.max(0, counts.not_marked - 1);
    }
  }

  return finishCounts(counts);
}

export async function GET(request: Request) {
  const { actor, error: authorizationError } =
    await getTeacherAttendanceActor();
  if (authorizationError) return authorizationError;

  const params = new URL(request.url).searchParams;
  const today = params.get("today");
  const dateFrom = params.get("date_from");
  const dateTo = params.get("date_to");
  if (
    !isValidTeacherAttendanceDate(today) ||
    !isValidTeacherAttendanceDate(dateFrom) ||
    !isValidTeacherAttendanceDate(dateTo) ||
    dateFrom > dateTo
  ) {
    return failureResponse("Select a valid date range and today's date.", 400);
  }

  let staffIds: string[];
  if (actor.canManage) {
    const rosterResult = await getActiveTeacherRoster(actor);
    if (rosterResult.error) return rosterResult.error;
    staffIds = rosterResult.roster.map((teacher) => teacher.staff_id);
  } else {
    const ownStaff = await getOwnTeacherStaffId(actor);
    if (ownStaff.error) return ownStaff.error;
    staffIds = [ownStaff.staffId!];
  }

  const monthFrom = `${today.slice(0, 7)}-01`;
  const [
    { data: todaySessions, error: todaySessionError },
    { data: monthSessions, error: monthSessionError },
    { data: rangeSessions, error: rangeSessionError },
  ] = await Promise.all([
    loadSessions(actor.supabase, today, today),
    loadSessions(actor.supabase, monthFrom, today),
    loadSessions(actor.supabase, dateFrom, dateTo),
  ]);

  if (todaySessionError || monthSessionError || rangeSessionError) {
    console.error("Teacher attendance summary session lookup error:", {
      todaySessionError,
      monthSessionError,
      rangeSessionError,
    });
    return failureResponse("Unable to load attendance summary dates.", 500);
  }

  const sessionIds = [
    ...new Set(
      [...(todaySessions || []), ...(monthSessions || []), ...(rangeSessions || [])]
        .map((session) => session.id)
    ),
  ];

  let records: Awaited<ReturnType<typeof loadRecords>>;
  try {
    records = await loadRecords(
      actor.supabase,
      sessionIds,
      actor.canManage ? undefined : staffIds
    );
  } catch (recordsError) {
    console.error("Teacher attendance summary records lookup error:", recordsError);
    return failureResponse("Unable to load attendance summary records.", 500);
  }

  const recordSessionIds = new Set(
    records.map((record) => record.attendance_session_id)
  );
  const todayHasSession = Boolean(todaySessions?.length);
  const todayCounts = todayHasSession
    ? countsForSessions(todaySessions || [], records, staffIds)
    : finishCounts({
        ...emptyCounts(),
        expected: staffIds.length,
        not_marked: staffIds.length,
      });

  return NextResponse.json({
    scope: actor.canManage ? "school" : "self",
    today_session_exists: todayHasSession,
    today: {
      ...todayCounts,
      eligible_teachers: staffIds.length,
    },
    monthly: {
      ...countsForSessions(monthSessions || [], records, staffIds),
      reporting_days: monthSessions?.length || 0,
    } satisfies PeriodSummary,
    selected_range: {
      date_from: dateFrom,
      date_to: dateTo,
      ...countsForSessions(rangeSessions || [], records, staffIds),
      reporting_days: rangeSessions?.length || 0,
    } satisfies RangeSummary,
    trend: (monthSessions || []).map((session) => ({
      date: session.attendance_date,
      ...countsForSessions(
        [session],
        records.filter((record) => record.attendance_session_id === session.id),
        staffIds
      ),
    })),
    total_attendance_sessions: recordSessionIds.size,
  });
}
