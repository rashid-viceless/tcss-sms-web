import "server-only";

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  requireAnyRole,
  requireParentStudentScope,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ParentActor = {
  actor: NonNullable<
    Awaited<ReturnType<typeof resolveAuthorizationActor>>["actor"]
  >;
  parentId: string;
  familyPhotoUrl: string | null;
  parent: {
    father_name: string | null;
    mother_name: string | null;
    primary_phone: string;
    secondary_phone: string | null;
    email: string | null;
    address: string | null;
    occupation: string | null;
  };
};

type Enrollment = {
  academic_session_id: string;
  class_id: string;
  section_id: string | null;
  enrollment_status: string;
  roll_number: string | null;
  enrollment_date: string;
};

type EnrollmentDetail = Enrollment & {
  session_name: string | null;
  session_is_active: boolean;
  class_name: string | null;
  section_name: string | null;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders }
  );
}

function databaseFailure(error: { code?: string }, operation: string) {
  console.error(`Parent portal ${operation} failed:`, error);

  if (
    [
      "42P01",
      "42703",
      "42883",
      "PGRST202",
      "PGRST204",
      "PGRST205",
    ].includes(error.code || "")
  ) {
    return failure(
      "Parent portal data is unavailable because the required database schema or policy is missing.",
      503
    );
  }

  if (error.code === "42501") {
    return failure(
      "The database denied access to this parent portal data.",
      403
    );
  }

  return failure("Unable to load parent portal data.", 500);
}

async function resolveParentActor(): Promise<
  | { parent: ParentActor; response: null }
  | { parent: null; response: NextResponse }
> {
  const authorization = await resolveAuthorizationActor();

  if (!authorization.actor) {
    return {
      parent: null,
      response: authorization.response,
    };
  }

  const roleResponse = requireAnyRole(authorization.actor, ["PARENT"]);

  if (roleResponse) {
    return {
      parent: null,
      response: roleResponse,
    };
  }

  const { data: parents, error } = await authorization.actor.supabase
    .from("parents")
    .select(
      "id, father_name, mother_name, primary_phone, secondary_phone, email, address, occupation"
    )
    .eq("user_id", authorization.actor.userId);

  if (error) {
    return {
      parent: null,
      response: databaseFailure(error, "parent profile lookup"),
    };
  }

  if (
    !parents ||
    parents.length !== 1 ||
    typeof parents[0].id !== "string" ||
    typeof parents[0].primary_phone !== "string"
  ) {
    return {
      parent: null,
      response: failure("A unique parent profile is required.", 403),
    };
  }

  // Fetch the family photo belonging to this authenticated parent.
  // The user_id filter ensures that only this parent's family record is used.
  const admin = createAdminClient();

  const { data: families, error: familyError } = await admin
    .from("families")
    .select("photo_url")
    .eq("user_id", authorization.actor.userId)
    .limit(2);

  if (familyError) {
    return {
      parent: null,
      response: databaseFailure(familyError, "family photo lookup"),
    };
  }

  if (!families || families.length > 1) {
    return {
      parent: null,
      response: failure("A unique family profile is required.", 403),
    };
  }

  const familyPhotoUrl =
    typeof families[0]?.photo_url === "string" &&
    families[0].photo_url.trim().length > 0
      ? families[0].photo_url
      : null;

  return {
    parent: {
      actor: authorization.actor,
      parentId: parents[0].id,
      familyPhotoUrl,
      parent: {
        father_name: parents[0].father_name,
        mother_name: parents[0].mother_name,
        primary_phone: parents[0].primary_phone,
        secondary_phone: parents[0].secondary_phone,
        email: parents[0].email,
        address: parents[0].address,
        occupation: parents[0].occupation,
      },
    },
    response: null,
  };
}

async function loadEnrollments(
  supabase: ParentActor["actor"]["supabase"],
  studentId: string
) {
  const { data, error } = await supabase
    .from("student_enrollments")
    .select(
      "academic_session_id, class_id, section_id, enrollment_status, roll_number, enrollment_date"
    )
    .eq("student_id", studentId)
    .order("enrollment_date", { ascending: false });

  if (error) {
    return { enrollments: null, error };
  }

  return {
    enrollments: (data || []) as Enrollment[],
    error: null,
  };
}

async function loadEnrollmentDetails(
  supabase: ParentActor["actor"]["supabase"],
  enrollments: Enrollment[]
): Promise<{ data: EnrollmentDetail[] | null; error: unknown }> {
  const sessionIds = [
    ...new Set(enrollments.map((item) => item.academic_session_id)),
  ];

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];

  const sectionIds = [
    ...new Set(
      enrollments
        .map((item) => item.section_id)
        .filter((id): id is string => typeof id === "string")
    ),
  ];

  const [sessionsResult, classesResult, sectionsResult] = await Promise.all([
    sessionIds.length
      ? supabase
          .from("academic_sessions")
          .select("id, session_name, is_active")
          .in("id", sessionIds)
      : Promise.resolve({ data: [], error: null }),

    classIds.length
      ? supabase.from("classes").select("id, class_name").in("id", classIds)
      : Promise.resolve({ data: [], error: null }),

    sectionIds.length
      ? supabase
          .from("sections")
          .select("id, section_name")
          .in("id", sectionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const error =
    sessionsResult.error || classesResult.error || sectionsResult.error;

  if (error) {
    return { data: null, error };
  }

  const sessionNames = new Map(
    (sessionsResult.data || []).map((item) => [item.id, item])
  );

  const classNames = new Map(
    (classesResult.data || []).map((item) => [item.id, item.class_name])
  );

  const sectionNames = new Map(
    (sectionsResult.data || []).map((item) => [item.id, item.section_name])
  );

  return {
    data: enrollments.map((enrollment) => {
      const session = sessionNames.get(enrollment.academic_session_id);

      return {
        ...enrollment,
        session_name: session?.session_name || null,
        session_is_active: session?.is_active === true,
        class_name: classNames.get(enrollment.class_id) || null,
        section_name: enrollment.section_id
          ? sectionNames.get(enrollment.section_id) || null
          : null,
      };
    }),
    error: null,
  };
}

export async function getParentPortal() {
  const resolved = await resolveParentActor();

  if (!resolved.parent) return resolved.response;

  const { actor, parentId, familyPhotoUrl } = resolved.parent;

  const { data: links, error: linksError } = await actor.supabase
    .from("student_guardians")
    .select("parent_id, student_id")
    .eq("parent_id", parentId);

  if (linksError) {
    return databaseFailure(linksError, "linked children lookup");
  }

  const studentIds = [...new Set((links || []).map((link) => link.student_id))];

  if (studentIds.some((id) => typeof id !== "string")) {
    console.error("Parent portal guardian relationship metadata is invalid.");

    return failure("Unable to verify linked children.", 500);
  }

  const rawStudentIds = studentIds.filter(
    (id): id is string => typeof id === "string"
  );

  const { data: students, error: studentsError } = rawStudentIds.length
    ? await actor.supabase
        .from("students")
        .select(
          "id, admission_number, first_name, last_name, photo_url, student_status, gender, date_of_birth, religion, blood_group, admission_date, address"
        )
        .in("id", rawStudentIds)
    : { data: [], error: null };

  if (studentsError) {
    return databaseFailure(studentsError, "linked children details");
  }

  if ((students || []).length !== rawStudentIds.length) {
    return failure(
      "Some linked children are unavailable under current access policies.",
      403
    );
  }

  const enrollmentsByStudent = new Map<string, EnrollmentDetail>();

  if (rawStudentIds.length) {
    const { data: enrollmentRows, error: enrollmentsError } =
      await actor.supabase
        .from("student_enrollments")
        .select(
          "student_id, academic_session_id, class_id, section_id, enrollment_status, roll_number, enrollment_date"
        )
        .in("student_id", rawStudentIds)
        .order("enrollment_date", { ascending: false });

    if (enrollmentsError) {
      return databaseFailure(enrollmentsError, "linked children enrollments");
    }

    const list = (enrollmentRows || []) as Array<
      Enrollment & { student_id: string }
    >;

    const sorted = [...list].sort((a, b) => {
      const aActive =
        a.enrollment_status?.toLowerCase() === "active" ? 1 : 0;
      const bActive =
        b.enrollment_status?.toLowerCase() === "active" ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return String(b.enrollment_date).localeCompare(String(a.enrollment_date));
    });

    const detailsResult = await loadEnrollmentDetails(actor.supabase, sorted);

    if (detailsResult.error) {
      return databaseFailure(
        detailsResult.error as { code?: string },
        "enrollment details lookup"
      );
    }

    for (let i = 0; i < sorted.length; i += 1) {
      const sid = String(sorted[i].student_id);
      if (!enrollmentsByStudent.has(sid)) {
        enrollmentsByStudent.set(sid, detailsResult.data![i]);
      }
    }
  }

  const childrenWithEnrollment = (students || []).map((child) => {
    const current = enrollmentsByStudent.get(String(child.id)) || null;
    return {
      ...child,
      class_name: current?.class_name ?? null,
      section_name: current?.section_name ?? null,
      session_name: current?.session_name ?? null,
      enrollment: current,
    };
  });

  return NextResponse.json(
    {
      profile: {
        id: actor.userId,
        full_name: actor.fullName,
        email: actor.email || resolved.parent.parent.email,
        profile_photo_url: familyPhotoUrl || actor.profilePhotoUrl,
      },
      parent_id: parentId,
      parent: resolved.parent.parent,
      children: childrenWithEnrollment,
    },
    { headers: noStoreHeaders }
  );
}

function parseFeeCents(value: unknown): number | null {
  const raw =
    typeof value === "number" && Number.isFinite(value)
      ? value.toFixed(2)
      : typeof value === "string"
        ? value.trim()
        : "";

  const match = raw.match(/^(\d{1,14})(?:\.(\d{1,2}))?$/);

  if (!match) return null;

  const cents =
    Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0") || "0");

  return Number.isSafeInteger(cents) ? cents : null;
}

function formatFeeCents(cents: number) {
  return (cents / 100).toFixed(2);
}

async function loadAttendance(
  supabase: ParentActor["actor"]["supabase"],
  studentId: string,
  enrollments: Enrollment[],
  filters: {
    month: string | null;
    academicSessionId: string | null;
    page: number;
  } = { month: null, academicSessionId: null, page: 1 }
) {
  if (
    filters.academicSessionId &&
    !enrollments.some(
      (enrollment) =>
        enrollment.academic_session_id === filters.academicSessionId
    )
  ) {
    return {
      data: null,
      error: { code: "INVALID_SESSION_SCOPE" },
    };
  }

  const records: Array<{
    id: string;
    attendance_session_id: string;
    attendance_status: string;
    check_in_time: string | null;
    remarks: string | null;
    created_at: string;
  }> = [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("attendance_records")
      .select(
        "id, attendance_session_id, attendance_status, check_in_time, remarks, created_at"
      )
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .range(offset, offset + 999);

    if (error) {
      return { data: null, error };
    }

    records.push(...(data || []));

    if ((data || []).length < 1000) break;

    offset += 1000;
  }

  const allSessionIds = [
    ...new Set(records.map((record) => record.attendance_session_id)),
  ];

  const sessions: Array<{
    id: string;
    academic_session_id: string;
    class_id: string;
    section_id: string | null;
    attendance_date: string;
  }> = [];

  for (let start = 0; start < allSessionIds.length; start += 100) {
    const batch = allSessionIds.slice(start, start + 100);

    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("id, academic_session_id, class_id, section_id, attendance_date")
      .in("id", batch);

    if (error) {
      return { data: null, error };
    }

    sessions.push(...(data || []));
  }

  const allowedSessions = new Map(
    sessions
      .filter((session) =>
        enrollments.some(
          (enrollment) =>
            enrollment.academic_session_id === session.academic_session_id &&
            enrollment.class_id === session.class_id &&
            enrollment.section_id === session.section_id
        )
      )
      .filter(
        (session) =>
          !filters.month ||
          session.attendance_date?.startsWith(`${filters.month}-`)
      )
      .filter(
        (session) =>
          !filters.academicSessionId ||
          session.academic_session_id === filters.academicSessionId
      )
      .map((session) => [session.id, session])
  );

  const attendance = records
    .filter((record) => allowedSessions.has(record.attendance_session_id))
    .map((record) => ({
      ...record,
      attendance_date:
        allowedSessions.get(record.attendance_session_id)?.attendance_date ||
        null,
    }))
    .sort((left, right) =>
      String(right.attendance_date).localeCompare(String(left.attendance_date))
    );

  const summary = new Map<string, number>();

  for (const record of attendance) {
    const status = record.attendance_status;
    summary.set(status, (summary.get(status) || 0) + 1);
  }

  const enrollmentDetails = await loadEnrollmentDetails(supabase, enrollments);

  if (enrollmentDetails.error) {
    return {
      data: null,
      error: enrollmentDetails.error,
    };
  }

  const total = attendance.length;
  const pageSize = filters.month ? Math.max(total, 1) : 50;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, totalPages);

  return {
    data: {
      attendance: attendance.slice((page - 1) * pageSize, page * pageSize),
      summary: Object.fromEntries(summary),
      enrollments: enrollmentDetails.data,
      page,
      page_size: pageSize,
      total,
      total_pages: totalPages,
      attendance_percentage: attendance.length
        ? Math.round(
            (attendance.filter(
              (record) => record.attendance_status.toLowerCase() === "present"
            ).length /
              attendance.length) *
              100
          )
        : 0,
    },
    error: null,
  };
}

async function loadHomework(
  supabase: ParentActor["actor"]["supabase"],
  studentId: string,
  enrollments: Enrollment[]
) {
  const { data: submissions, error: submissionsError } = await supabase
    .from("homework_submissions")
    .select(
      "id, assignment_id, status, submitted_at, marks_obtained, teacher_remarks"
    )
    .eq("student_id", studentId)
    .order("submitted_at", { ascending: false });

  const submissionStatusAvailable = !submissionsError;

  if (submissionsError && submissionsError.code !== "42501") {
    return {
      data: null,
      error: submissionsError,
    };
  }

  const sessionIds = [
    ...new Set(enrollments.map((item) => item.academic_session_id)),
  ];

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];

  const { data: assignmentRows, error: assignmentError } =
    sessionIds.length && classIds.length
      ? await supabase
          .from("homework_assignments")
          .select(
            "id, academic_session_id, class_id, section_id, subject_id, title, instructions, assigned_date, due_date, max_marks, status, created_at"
          )
          .eq("status", "published")
          .in("academic_session_id", sessionIds)
          .in("class_id", classIds)
          .order("due_date", { ascending: true })
      : { data: [], error: null };

  if (assignmentError) {
    return {
      data: null,
      error: assignmentError,
    };
  }

  const eligible = (assignmentRows || []).filter((assignment) =>
    enrollments.some(
      (enrollment) =>
        enrollment.academic_session_id === assignment.academic_session_id &&
        enrollment.class_id === assignment.class_id &&
        (!assignment.section_id ||
          enrollment.section_id === assignment.section_id)
    )
  );

  const submissionByAssignment = new Map(
    (submissions || []).map((submission) => [
      submission.assignment_id,
      submission,
    ])
  );

  const subjectIds = [...new Set(eligible.map((item) => item.subject_id))];

  const subjectsResult = subjectIds.length
    ? await supabase
        .from("subjects")
        .select("id, subject_name, subject_code")
        .in("id", subjectIds)
    : { data: [], error: null };

  if (subjectsResult.error) {
    return {
      data: null,
      error: subjectsResult.error,
    };
  }

  const subjectsById = new Map(
    (subjectsResult.data || []).map((subject) => [subject.id, subject])
  );

  return {
    data: {
      assignments: eligible.map((assignment) => ({
        ...assignment,
        submission: submissionByAssignment.get(assignment.id) || null,
        subject: subjectsById.get(assignment.subject_id) || null,
      })),
      submission_status_available: submissionStatusAvailable,
    },
    error: null,
  };
}

async function loadSubmissions(
  supabase: ParentActor["actor"]["supabase"],
  studentId: string
) {
  const { data: submissions, error: submissionsError } = await supabase
    .from("homework_submissions")
    .select(
      "id, assignment_id, status, submitted_at, marks_obtained, teacher_remarks"
    )
    .eq("student_id", studentId)
    .order("submitted_at", { ascending: false });

  if (submissionsError) {
    return {
      data: null,
      error: submissionsError,
    };
  }

  const assignmentIds = [
    ...new Set((submissions || []).map((item) => item.assignment_id)),
  ];

  const { data: assignments, error } = assignmentIds.length
    ? await supabase
        .from("homework_assignments")
        .select("id, title, due_date")
        .in("id", assignmentIds)
    : { data: [], error: null };

  if (error) {
    return {
      data: null,
      error,
    };
  }

  const titles = new Map((assignments || []).map((item) => [item.id, item]));

  return {
    data: (submissions || []).map((item) => ({
      ...item,
      assignment: titles.get(item.assignment_id) || null,
    })),
    error: null,
  };
}

async function loadDiary(
  supabase: ParentActor["actor"]["supabase"],
  enrollments: Enrollment[],
  filters: {
    month: string | null;
    limit?: number;
  } = { month: null }
) {
  const sessionIds = [
    ...new Set(enrollments.map((item) => item.academic_session_id)),
  ];

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];

  let query =
    sessionIds.length && classIds.length
      ? supabase
          .from("daily_diaries")
          .select(
            "id, academic_session_id, class_id, diary_date, diary_text, updated_at"
          )
          .in("academic_session_id", sessionIds)
          .in("class_id", classIds)
          .order("diary_date", { ascending: false })
      : null;

  if (!query) {
    return {
      data: [],
      error: null,
    };
  }

  if (filters.month) {
    const [year, month] = filters.month.split("-").map(Number);

    const nextMonth = new Date(Date.UTC(year, month, 1))
      .toISOString()
      .slice(0, 10);

    query = query
      .gte("diary_date", `${filters.month}-01`)
      .lt("diary_date", nextMonth);
  }

  if (filters.limit) {
    query = query.limit(filters.limit);
  }

  const { data, error } = await query;

  if (error) {
    return {
      data: null,
      error,
    };
  }

  const classKeys = new Set(
    enrollments.map((item) => `${item.academic_session_id}:${item.class_id}`)
  );

  const enrollmentDetails = await loadEnrollmentDetails(supabase, enrollments);

  if (enrollmentDetails.error) {
    return {
      data: null,
      error: enrollmentDetails.error,
    };
  }

  const enrollmentByKey = new Map(
    (enrollmentDetails.data || []).map((item) => [
      `${item.academic_session_id}:${item.class_id}`,
      item,
    ])
  );

  return {
    data: (data || [])
      .filter((item) =>
        classKeys.has(`${item.academic_session_id}:${item.class_id}`)
      )
      .map((item) => ({
        ...item,
        enrollment:
          enrollmentByKey.get(`${item.academic_session_id}:${item.class_id}`) ||
          null,
      })),
    error: null,
  };
}

async function loadTimetable(
  supabase: ParentActor["actor"]["supabase"],
  enrollments: Enrollment[]
) {
  const sessionIds = [
    ...new Set(enrollments.map((item) => item.academic_session_id)),
  ];

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];

  const { data: entries, error } =
    sessionIds.length && classIds.length
      ? await supabase
          .from("class_timetable")
          .select(
            "id, academic_session_id, class_id, section_id, weekday_id, period_id, subject_id"
          )
          .in("academic_session_id", sessionIds)
          .in("class_id", classIds)
      : { data: [], error: null };

  if (error) {
    return {
      data: null,
      error,
    };
  }

  const linkedEntries = (entries || []).filter((entry) =>
    enrollments.some(
      (enrollment) =>
        enrollment.academic_session_id === entry.academic_session_id &&
        enrollment.class_id === entry.class_id &&
        enrollment.section_id === entry.section_id
    )
  );

  const ids = {
    weekdays: [...new Set(linkedEntries.map((item) => item.weekday_id))],
    periods: [...new Set(linkedEntries.map((item) => item.period_id))],
    subjects: [...new Set(linkedEntries.map((item) => item.subject_id))],
  };

  const [weekdays, periods, subjects] = await Promise.all([
    ids.weekdays.length
      ? supabase
          .from("weekdays")
          .select("id, day_name, day_order")
          .in("id", ids.weekdays)
      : Promise.resolve({ data: [], error: null }),

    ids.periods.length
      ? supabase
          .from("periods")
          .select("id, period_name, period_number, start_time, end_time")
          .in("id", ids.periods)
      : Promise.resolve({ data: [], error: null }),

    ids.subjects.length
      ? supabase
          .from("subjects")
          .select("id, subject_name, subject_code")
          .in("id", ids.subjects)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const detailError = weekdays.error || periods.error || subjects.error;

  if (detailError) {
    return {
      data: null,
      error: detailError,
    };
  }

  const weekdayById = new Map(
    (weekdays.data || []).map((item) => [item.id, item])
  );

  const periodById = new Map(
    (periods.data || []).map((item) => [item.id, item])
  );

  const subjectById = new Map(
    (subjects.data || []).map((item) => [item.id, item])
  );

  const orderedEntries = [...linkedEntries].sort((left, right) => {
    const weekdayOrder =
      Number(weekdayById.get(left.weekday_id)?.day_order || 0) -
      Number(weekdayById.get(right.weekday_id)?.day_order || 0);

    if (weekdayOrder) return weekdayOrder;

    return (
      Number(periodById.get(left.period_id)?.period_number || 0) -
      Number(periodById.get(right.period_id)?.period_number || 0)
    );
  });

  return {
    data: orderedEntries.map((entry) => ({
      ...entry,
      weekday: weekdayById.get(entry.weekday_id) || null,
      period: periodById.get(entry.period_id) || null,
      subject: subjectById.get(entry.subject_id) || null,
    })),
    error: null,
  };
}

async function loadExaminations(
  supabase: ParentActor["actor"]["supabase"],
  enrollments: Enrollment[]
) {
  const sessionIds = [
    ...new Set(enrollments.map((item) => item.academic_session_id)),
  ];

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];

  const { data: examinations, error } =
    sessionIds.length && classIds.length
      ? await supabase
          .from("examinations")
          .select(
            "id, exam_name, academic_session_id, class_id, start_date, end_date, result_date, exam_status"
          )
          .in("academic_session_id", sessionIds)
          .in("class_id", classIds)
          .order("start_date", { ascending: true })
      : { data: [], error: null };

  if (error) {
    return {
      data: null,
      error,
    };
  }

  const eligibleExaminations = (examinations || []).filter(
    (exam) =>
      exam.exam_status !== "cancelled" &&
      enrollments.some(
        (enrollment) =>
          enrollment.academic_session_id === exam.academic_session_id &&
          enrollment.class_id === exam.class_id
      )
  );

  const examIds = eligibleExaminations.map((exam) => exam.id);

  const { data: subjects, error: subjectsError } = examIds.length
    ? await supabase
        .from("exam_subjects")
        .select(
          "id, examination_id, subject_id, exam_date, start_time, end_time"
        )
        .in("examination_id", examIds)
        .order("exam_date", { ascending: true })
    : { data: [], error: null };

  if (subjectsError) {
    return {
      data: null,
      error: subjectsError,
    };
  }

  const subjectIds = [
    ...new Set((subjects || []).map((item) => item.subject_id)),
  ];

  const { data: subjectNames, error: subjectNamesError } = subjectIds.length
    ? await supabase
        .from("subjects")
        .select("id, subject_name, subject_code")
        .in("id", subjectIds)
    : { data: [], error: null };

  if (subjectNamesError) {
    return {
      data: null,
      error: subjectNamesError,
    };
  }

  const subjectById = new Map(
    (subjectNames || []).map((item) => [item.id, item])
  );

  const examById = new Map(
    eligibleExaminations.map((item) => [item.id, item])
  );

  return {
    data: (subjects || []).map((item) => ({
      ...item,
      subject: subjectById.get(item.subject_id) || null,
      examination: examById.get(item.examination_id) || null,
    })),
    error: null,
  };
}

async function loadFees(parent: ParentActor, studentId: string) {
  const { actor } = parent;
  const { data: linkedStudent, error: linkError } = await actor.supabase
    .from("student_guardians")
    .select("student_id")
    .eq("parent_id", parent.parentId)
    .eq("student_id", studentId)
    .maybeSingle();

  if (linkError) return { data: null, error: linkError };
  if (!linkedStudent)
    return { data: null, error: { code: "PARENT_SCOPE_DENIED" } };

  const [invoicesResult, paymentsResult] = await Promise.all([
    actor.supabase
      .from("fee_invoices")
      .select(
        "id, invoice_number, student_id, category_id, issue_date, due_date, billing_month, billing_period, subtotal, discount_amount, total_amount, paid_amount, balance_due, status, created_at"
      )
      .eq("student_id", studentId)
      .order("issue_date", { ascending: false }),
    actor.supabase
      .from("fee_payments")
      .select(
        "id, invoice_id, student_id, category_id, receipt_number, payment_date, amount_paid, payment_method, transaction_reference, remarks"
      )
      .eq("student_id", studentId)
      .order("payment_date", { ascending: false }),
  ]);
  if (invoicesResult.error) return { data: null, error: invoicesResult.error };
  if (paymentsResult.error) return { data: null, error: paymentsResult.error };

  const invoices = invoicesResult.data || [];
  const payments = paymentsResult.data || [];
  const categoryIds = [
    ...new Set([
      ...invoices.map((invoice) => invoice.category_id),
      ...payments.map((payment) => payment.category_id),
    ]),
  ];
  const categoriesResult = categoryIds.length
    ? await actor.supabase
        .from("fee_categories")
        .select("id, name")
        .in("id", categoryIds)
    : { data: [], error: null };
  if (categoriesResult.error)
    return { data: null, error: categoriesResult.error };

  const categoryNames = new Map(
    (categoriesResult.data || []).map((category) => [
      category.id,
      category.name,
    ])
  );
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  let billedCents = 0;
  let paidCents = 0;
  let balanceCents = 0;
  const invoiceHistory = [];

  for (const invoice of invoices) {
    const totalCents = parseFeeCents(invoice.total_amount);
    const invoicePaidCents = parseFeeCents(invoice.paid_amount);
    const outstandingCents = parseFeeCents(invoice.balance_due);
    if (
      totalCents === null ||
      invoicePaidCents === null ||
      outstandingCents === null ||
      invoicePaidCents > totalCents ||
      outstandingCents !== totalCents - invoicePaidCents
    ) {
      console.error("Parent fee invoice has inconsistent totals.", invoice.id);
      return { data: null, error: { code: "FEE_AMOUNT_INVALID" } };
    }

    billedCents += totalCents;
    paidCents += invoicePaidCents;
    balanceCents += outstandingCents;
    if (![billedCents, paidCents, balanceCents].every(Number.isSafeInteger)) {
      return { data: null, error: { code: "FEE_AMOUNT_INVALID" } };
    }
    const categoryName = categoryNames.get(invoice.category_id) || "Fee";
    invoiceHistory.push({
      ...invoice,
      invoice_status: invoice.status,
      billing_month: invoice.billing_month || invoice.billing_period,
      amount_paid: formatFeeCents(invoicePaidCents),
      outstanding_balance: formatFeeCents(outstandingCents),
      items: [
        {
          id: invoice.id,
          invoice_id: invoice.id,
          description: categoryName,
          amount: invoice.subtotal,
          discount_amount: invoice.discount_amount,
        },
      ],
    });
  }

  const paymentHistory = [];
  for (const payment of payments) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (
      !invoice ||
      invoice.student_id !== studentId ||
      payment.student_id !== studentId
    ) {
      console.error(
        "Parent fee payment is not linked to the requested student's invoice."
      );
      return { data: null, error: { code: "FEE_PAYMENT_MISMATCH" } };
    }
    paymentHistory.push({
      ...payment,
      payment_number: payment.receipt_number,
      amount: payment.amount_paid,
      receipt: {
        receipt_number: payment.receipt_number,
        issued_at: payment.payment_date,
      },
      allocations: [
        {
          invoice_number: invoice.invoice_number,
          allocated_amount: payment.amount_paid,
        },
      ],
    });
  }

  return {
    data: {
      invoices: invoiceHistory,
      payments: paymentHistory,
      billed: formatFeeCents(billedCents),
      paid: formatFeeCents(paidCents),
      balance: formatFeeCents(balanceCents),
    },
    error: null,
  };
}

async function loadChildModule(
  parent: ParentActor,
  studentId: string,
  module: string,
  attendanceFilters: {
    month: string | null;
    academicSessionId: string | null;
    page: number;
  },
  diaryMonth: string | null = null
) {
  if (module === "results") {
    return {
      data: null,
      error: {
        code: "RESULTS_PUBLICATION_UNVERIFIED",
      },
    };
  }

  const { actor } = parent;

  const { data: student, error: studentError } = await actor.supabase
    .from("students")
    .select(
      "id, admission_number, first_name, last_name, photo_url, student_status, gender, date_of_birth, religion, blood_group, admission_date, address"
    )
    .eq("id", studentId)
    .maybeSingle();

  if (studentError) {
    return {
      data: null,
      error: studentError,
    };
  }

  if (!student) {
    return {
      data: null,
      error: { code: "PGRST116" },
    };
  }

  if (module === "profile") {
    return {
      data: { student },
      error: null,
    };
  }

  const enrollmentsResult = await loadEnrollments(actor.supabase, studentId);

  if (enrollmentsResult.error) {
    return {
      data: null,
      error: enrollmentsResult.error,
    };
  }

  const enrollments = enrollmentsResult.enrollments || [];

  if (module === "attendance") {
    return loadAttendance(
      actor.supabase,
      studentId,
      enrollments,
      attendanceFilters
    );
  }

  if (module === "homework") {
    return loadHomework(actor.supabase, studentId, enrollments);
  }

  if (module === "submissions") {
    return loadSubmissions(actor.supabase, studentId);
  }

  if (module === "diary") {
    return loadDiary(actor.supabase, enrollments, { month: diaryMonth });
  }

  if (module === "timetable") {
    return loadTimetable(actor.supabase, enrollments);
  }

  if (module === "examinations") {
    return loadExaminations(actor.supabase, enrollments);
  }

  if (module === "fees") {
    return loadFees(parent, studentId);
  }

  if (module === "overview") {
    const [attendance, homework, examinations, fees, diary] =
      await Promise.all([
        loadAttendance(
          actor.supabase,
          studentId,
          enrollments,
          attendanceFilters
        ),
        loadHomework(actor.supabase, studentId, enrollments),
        loadExaminations(actor.supabase, enrollments),
        loadFees(parent, studentId),
        loadDiary(actor.supabase, enrollments, { month: null, limit: 5 }),
      ]);

    const failed = [attendance, homework, examinations, fees, diary].find(
      (item) => item.error
    );

    if (failed?.error) {
      return {
        data: null,
        error: failed.error,
      };
    }

    return {
      data: {
        student,
        attendance: attendance.data,
        homework: homework.data?.assignments || [],
        homework_submission_status_available:
          homework.data?.submission_status_available === true,
        examinations: examinations.data,
        results_available: false,
        results_blocked_reason:
          "Results are withheld until an authoritative publication status or approved release workflow is available.",
        fees: fees.data,
        recent_diary: diary.data,
      },
      error: null,
    };
  }

  if (module === "children") {
    return {
      data: {
        student,
        enrollments,
      },
      error: null,
    };
  }

  return {
    data: null,
    error: { code: "INVALID_MODULE" },
  };
}

export async function getParentData(request: Request) {
  const resolved = await resolveParentActor();

  if (!resolved.parent) {
    return resolved.response;
  }

  const params = new URL(request.url).searchParams;

  const studentId = params.get("student_id") || "";
  const moduleName = params.get("module") || "";
  const month = params.get("month");
  const academicSessionId = params.get("academic_session_id");
  const pageValue = params.get("page") || "1";

  const monthDate = month ? new Date(`${month}-01T00:00:00.000Z`) : null;

  const page = Number(pageValue);

  const validModules = new Set([
    "overview",
    "children",
    "profile",
    "attendance",
    "homework",
    "submissions",
    "diary",
    "timetable",
    "examinations",
    "results",
    "fees",
  ]);

  if (!uuidPattern.test(studentId)) {
    return failure("A valid linked child is required.", 400);
  }

  if (!validModules.has(moduleName)) {
    return failure("Select a valid parent portal module.", 400);
  }

  if (
    month &&
    (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      !monthDate ||
      Number.isNaN(monthDate.getTime()) ||
      monthDate.toISOString().slice(0, 7) !== month)
  ) {
    return failure("Select a valid month.", 400);
  }

  if (academicSessionId && !uuidPattern.test(academicSessionId)) {
    return failure("Select a valid academic session.", 400);
  }

  if (
    !/^[1-9]\d*$/.test(pageValue) ||
    !Number.isSafeInteger(page) ||
    page > 10000
  ) {
    return failure("Select a valid attendance page.", 400);
  }

  const scopeResponse = await requireParentStudentScope(
    resolved.parent.actor,
    studentId
  );

  if (scopeResponse) {
    return scopeResponse;
  }

  const result = await loadChildModule(
    resolved.parent,
    studentId,
    moduleName,
    {
      month,
      academicSessionId,
      page,
    },
    month
  );

  if (result.error) {
    const errCode = (result.error as { code?: string }).code;

    if (errCode === "PARENT_SCOPE_DENIED") {
      return failure(
        "This child is not linked to your parent account.",
        403
      );
    }

    if (errCode === "FEE_ALLOCATION_MISMATCH") {
      return failure(
        "A fee payment allocation does not match this child's invoice history.",
        409
      );
    }

    if (errCode === "FEE_AMOUNT_INVALID") {
      return failure(
        "A fee amount could not be safely reconciled.",
        409
      );
    }

    if (errCode === "RESULTS_PUBLICATION_UNVERIFIED") {
      return failure(
        "Published results are unavailable because the database has no verified result-publication status or approved release workflow.",
        503
      );
    }

    if (errCode === "PGRST116") {
      return failure("Linked child not found.", 404);
    }

    if (errCode === "INVALID_MODULE") {
      return failure("Select a valid parent portal module.", 400);
    }

    if (errCode === "INVALID_SESSION_SCOPE") {
      return failure(
        "The selected academic session is not linked to this child.",
        400
      );
    }

    return databaseFailure(result.error as { code?: string }, `${moduleName} lookup`);
  }

  return NextResponse.json(
    {
      module: moduleName,
      data: result.data,
    },
    { headers: noStoreHeaders }
  );
}

export async function getParentNotifications() {
  const resolved = await resolveParentActor();

  if (!resolved.parent) {
    return resolved.response;
  }

  const { actor } = resolved.parent;

  // RLS enforces recipient ownership; recipient columns are deliberately not client-readable.
  const { data, error } = await actor.supabase
    .from("notifications")
    .select(
      "id, notification_type, title, message, delivery_status, sent_at, read_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return databaseFailure(error, "notification lookup");
  }

  return NextResponse.json(
    { notifications: data || [] },
    { headers: noStoreHeaders }
  );
}

export async function markParentNotificationRead(notificationId: string) {
  const resolved = await resolveParentActor();

  if (!resolved.parent) {
    return resolved.response;
  }

  if (!uuidPattern.test(notificationId)) {
    return failure("Invalid notification ID.", 400);
  }

  const { actor } = resolved.parent;

  const { data: marked, error } = await actor.supabase.rpc(
    "mark_notification_read",
    {
      p_notification_id: notificationId,
    }
  );

  if (error) {
    return databaseFailure(error, "notification read update");
  }

  if (marked !== true) {
    return failure("Notification not found or unavailable.", 404);
  }

  return NextResponse.json({ success: true }, { headers: noStoreHeaders });
}