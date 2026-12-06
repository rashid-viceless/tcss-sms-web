
import { NextResponse } from "next/server";
import {
  authorizeIdDocumentViewer,
  isUuid,
} from "@/lib/id-documents-server";
import { isDocumentCategory } from "@/lib/id-documents-validation";

type StaffRow = {
  id: string;
  user_id: string;
  employee_number: string | null;
  first_name: string;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  photo_url: string | null;
  joining_date: string | null;
  department_id: string | null;
  designation_id: string | null;
};

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function safeSearch(value: string) {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9\s@.+-]/g, "")
    .replace(/\s+/g, "%");
}

export async function GET(request: Request) {
  const authorization = await authorizeIdDocumentViewer();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const url = new URL(request.url);
  const category = url.searchParams.get("category") || "";
  const page = Math.max(
    1,
    Number.parseInt(url.searchParams.get("page") || "1", 10) || 1
  );
  const pageSize = Math.min(
    50,
    Math.max(
      1,
      Number.parseInt(url.searchParams.get("page_size") || "25", 10) || 25
    )
  );

  const search = safeSearch(url.searchParams.get("search") || "");
  const academicSessionId = url.searchParams.get("academic_session_id") || "";
  const departmentId = url.searchParams.get("department_id") || "";
  const designationId = url.searchParams.get("designation_id") || "";
  const rawIds = url.searchParams.get("ids");

  const ids = rawIds
    ? rawIds.split(",").filter(Boolean)
    : null;

  if (!isDocumentCategory(category)) {
    return failure(
      "This record list is not available for the selected category.",
      400
    );
  }

  if (
    ids &&
    (ids.length > 50 ||
      !ids.every(isUuid) ||
      new Set(ids).size !== ids.length)
  ) {
    return failure(
      "Select no more than 50 valid record identifiers.",
      400
    );
  }

  if (
    (academicSessionId && !isUuid(academicSessionId)) ||
    (departmentId && !isUuid(departmentId)) ||
    (designationId && !isUuid(designationId))
  ) {
    return failure("Choose a valid teacher filter.", 400);
  }

  // --------------------------------------------------
  // STUDENT / ADMIT CARD / CERTIFICATE RECORDS
  // --------------------------------------------------

  if (
    category === "student" ||
    category === "admit" ||
    category === "certificate"
  ) {
    if (!ids) {
      return failure(
        "Student selection uses the authenticated student directory.",
        400
      );
    }

    const {
      data: canViewStudents,
      error: studentPermissionError,
    } = await authorization.supabase.rpc("has_permission", {
      p_module_name: "students",
      p_permission_name: "view",
    });

    if (studentPermissionError || canViewStudents !== true) {
      return failure(
        "You do not have permission to view student records.",
        403
      );
    }

    const [
      { data: sessions, error: sessionError },
      studentsResult,
    ] = await Promise.all([
      authorization.supabase
        .from("academic_sessions")
        .select("id, session_name, is_active"),

      authorization.supabase
        .from("students")
        .select(
          "id, admission_number, first_name, last_name, date_of_birth, blood_group, photo_url, family_id, family:families(id, family_id, father_name, mother_name, father_mobile, father_whatsapp, father_address, photo_url)"
        )
        .in("id", ids),
    ]);

    if (sessionError) {
      console.error(
        "ID document active session lookup error:",
        sessionError
      );
      return failure(
        "Unable to load the active academic session.",
        500
      );
    }

    const activeSession = academicSessionId
      ? sessions?.find((session) => session.id === academicSessionId)
      : sessions?.find((session) => session.is_active);

    if (!activeSession) {
      return failure(
        academicSessionId
          ? "The selected academic session is unavailable."
          : "No active academic session is available for this record.",
        academicSessionId ? 404 : 409
      );
    }

    if (studentsResult.error) {
      console.error(
        "ID document student lookup error:",
        studentsResult.error
      );
      return failure(
        "Unable to load student records under the current RLS policies.",
        403
      );
    }

    const students = studentsResult.data || [];

    if (students.length === 0) {
      return NextResponse.json({
        records: [],
        missing_ids: ids,
        total: 0,
      });
    }

    const studentIds = students.map((student) => student.id);

    const enrollmentQuery = authorization.supabase
      .from("student_enrollments")
      .select(
        "student_id, class_id, section_id, academic_session_id, roll_number, enrollment_status"
      )
      .in("student_id", studentIds);

    const {
      data: enrollments,
      error: enrollmentError,
    } = await enrollmentQuery.eq(
      "academic_session_id",
      activeSession.id
    );

    if (enrollmentError) {
      console.error(
        "ID document student enrollment lookup error:",
        enrollmentError
      );
      return failure(
        "Unable to load student enrollment records.",
        500
      );
    }

    const enrollmentRows = enrollments || [];

    const classIds = [
      ...new Set(enrollmentRows.map((item) => item.class_id)),
    ];

    const sectionIds = [
      ...new Set(
        enrollmentRows
          .map((item) => item.section_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const [classesResult, sectionsResult] = await Promise.all([
      classIds.length
        ? authorization.supabase
            .from("classes")
            .select("id, class_name")
            .in("id", classIds)
        : Promise.resolve({ data: [], error: null }),

      sectionIds.length
        ? authorization.supabase
            .from("sections")
            .select("id, section_name")
            .in("id", sectionIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (classesResult.error || sectionsResult.error) {
      console.error(
        "ID document student class lookup error:",
        {
          classes: classesResult.error,
          sections: sectionsResult.error,
        }
      );

      return failure(
        "Unable to load student class and section details.",
        500
      );
    }

    const records = students.map((student) => {
      const familyData = student.family;
      const family = Array.isArray(familyData)
        ? familyData[0]
        : familyData;

      const enrollment = enrollmentRows.find(
        (item) => item.student_id === student.id
      );

      const className =
        classesResult.data?.find(
          (item) => item.id === enrollment?.class_id
        )?.class_name || "";

      const sectionName =
        sectionsResult.data?.find(
          (item) => item.id === enrollment?.section_id
        )?.section_name || "";

      const fullName = [
        student.first_name,
        student.last_name,
      ]
        .filter(Boolean)
        .join(" ");

      const phone =
        family?.father_mobile ||
        family?.father_whatsapp ||
        "";

      return {
        id: student.id,
        label: `${fullName} · ${student.admission_number}`,
        photoUrl: student.photo_url || null,
        issues: enrollmentRows.filter(
          (item) => item.student_id === student.id
        ).length !== 1
          ? ["Student does not have exactly one enrollment in the selected academic session."]
          : [],
        fields: {
          student_id: student.id,
          student_name: fullName,
          admission_number: student.admission_number || "",
          father_name: family?.father_name || "",
          mother_name: family?.mother_name || "",
          class_name: className,
          section_name: sectionName,
          academic_session: activeSession.session_name || "",
          roll_number: enrollment?.roll_number || "",
          enrollment_status: enrollment?.enrollment_status || "",
          date_of_birth: student.date_of_birth || "",
          blood_group: student.blood_group || "",
          phone,
          student_photo: student.photo_url || "",
        },
      };
    });

    const recordMap = new Map(
      records.map((record) => [record.id, record])
    );

    const orderedRecords = ids
      .map((id) => recordMap.get(id))
      .filter((record) => record !== undefined);

    const foundIds = new Set(
      orderedRecords.map((record) => record.id)
    );

    return NextResponse.json(
      {
        records: orderedRecords,
        missing_ids: ids.filter((id) => !foundIds.has(id)),
        total: orderedRecords.length,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  }

  // --------------------------------------------------
  // TEACHER / PARENT RECORDS
  // --------------------------------------------------

  if (!["teacher", "parent"].includes(category)) {
    return failure(
      "This record list is not available for the selected category.",
      400
    );
  }

  const start = (page - 1) * pageSize;
  const end = start + pageSize - 1;

  // --------------------------------------------------
  // TEACHER RECORDS
  // --------------------------------------------------

  if (category === "teacher") {
    const {
      data: isSuperAdmin,
      error: teacherAuthorizationError,
    } = await authorization.supabase.rpc("is_super_admin");

    if (teacherAuthorizationError) {
      console.error(
        "ID document teacher authorization error:",
        teacherAuthorizationError
      );

      return failure(
        "Unable to verify teacher-data authorization.",
        500
      );
    }

    if (isSuperAdmin !== true) {
      return failure(
        "Super Admin permission is required to view teacher records.",
        403
      );
    }

    const { data: roles, error: rolesError } =
      await authorization.supabase
        .from("roles")
        .select("id")
        .eq("role_code", "TEACHER");

    if (rolesError) {
      console.error(
        "ID document teacher roles error:",
        rolesError
      );

      return failure(
        "Unable to load teacher role assignments.",
        500
      );
    }

    const roleIds = (roles || []).map((role) => role.id);

    if (roleIds.length === 0) {
      return NextResponse.json({
        records: [],
        total: 0,
        page,
        page_size: pageSize,
      });
    }

    const {
      data: userRoles,
      error: assignmentsError,
    } = await authorization.supabase
      .from("user_roles")
      .select("user_id")
      .in("role_id", roleIds);

    if (assignmentsError) {
      console.error(
        "ID document teacher assignments error:",
        assignmentsError
      );

      return failure(
        "Unable to load teacher assignments.",
        500
      );
    }

    const userIds = [
      ...new Set(
        (userRoles || []).map((row) => row.user_id)
      ),
    ];

    if (userIds.length === 0) {
      return NextResponse.json({
        records: [],
        total: 0,
        page,
        page_size: pageSize,
      });
    }

    const {
      data: teacherFilterRefs,
      error: teacherFilterRefsError,
    } = await authorization.supabase
      .from("staff")
      .select("department_id, designation_id")
      .in("user_id", userIds);

    if (teacherFilterRefsError) {
      console.error(
        "ID document teacher filter references error:",
        teacherFilterRefsError
      );

      return failure(
        "Unable to load teacher filter references under the current RLS policies.",
        403
      );
    }

    const departmentIds = [
      ...new Set(
        (teacherFilterRefs || [])
          .map((row) => row.department_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const designationIds = [
      ...new Set(
        (teacherFilterRefs || [])
          .map((row) => row.designation_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const [
      departmentOptions,
      designationOptions,
    ] = await Promise.all([
      departmentIds.length
        ? authorization.supabase
            .from("departments")
            .select("id, department_name")
            .in("id", departmentIds)
            .order("department_name", { ascending: true })
        : Promise.resolve({ data: [], error: null }),

      designationIds.length
        ? authorization.supabase
            .from("designations")
            .select("id, designation_name")
            .in("id", designationIds)
            .order("designation_name", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (
      departmentOptions.error ||
      designationOptions.error
    ) {
      console.error(
        "ID document teacher filter option lookup error:",
        {
          departments: departmentOptions.error,
          designations: designationOptions.error,
        }
      );

      return failure(
        "Unable to load assigned teacher filter options under the current RLS policies.",
        403
      );
    }

    let staffQuery = authorization.supabase
      .from("staff")
      .select(
        "id, user_id, employee_number, first_name, last_name, phone, email, photo_url, joining_date, department_id, designation_id",
        { count: "exact" }
      )
      .in("user_id", userIds)
      .order("employee_number", { ascending: true });

    if (ids) {
      staffQuery = staffQuery.in("id", ids);
    } else {
      staffQuery = staffQuery.range(start, end);

      if (departmentId) {
        staffQuery = staffQuery.eq(
          "department_id",
          departmentId
        );
      }

      if (designationId) {
        staffQuery = staffQuery.eq(
          "designation_id",
          designationId
        );
      }

      if (search) {
        staffQuery = staffQuery.or(
          `employee_number.ilike.%${search}%,first_name.ilike.%${search}%,last_name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`
        );
      }
    }

    const {
      data: staff,
      error: staffError,
      count,
    } = await staffQuery;

    if (staffError) {
      console.error(
        "ID document teacher record error:",
        staffError
      );

      return failure(
        "Unable to load teacher records under the current RLS policies.",
        403
      );
    }

    const staffRows = (staff || []) as StaffRow[];

    const userPageIds = [
      ...new Set(
        staffRows.map((row) => row.user_id)
      ),
    ];

    const profilesResult = userPageIds.length
      ? await authorization.supabase
          .from("user_profiles")
          .select("id, full_name, profile_photo_url")
          .in("id", userPageIds)
      : { data: [], error: null };

    if (profilesResult.error) {
      console.error(
        "ID document teacher profile lookup error:",
        profilesResult.error
      );

      return failure(
        "Unable to load teacher profile details.",
        403
      );
    }

    const records = staffRows.map((teacher) => {
      const profile = profilesResult.data?.find(
        (item) => item.id === teacher.user_id
      );

      const department = departmentOptions.data?.find(
        (item) => item.id === teacher.department_id
      );

      const designation = designationOptions.data?.find(
        (item) => item.id === teacher.designation_id
      );

      const name =
        profile?.full_name ||
        [
          teacher.first_name,
          teacher.last_name,
        ]
          .filter(Boolean)
          .join(" ");

      return {
        id: teacher.id,
        label: `${name} · ${teacher.employee_number || "No ID"}`,
        photoUrl:
          teacher.photo_url ||
          profile?.profile_photo_url ||
          null,
        fields: {
          teacher_name: name,
          teacher_id: teacher.employee_number || "",
          designation:
            designation?.designation_name || "",
          department:
            department?.department_name || "",
          joining_date: teacher.joining_date || "",
          phone: teacher.phone || "",
          email: teacher.email || "",
        },
      };
    });

    return NextResponse.json(
      {
        records,
        total: count || 0,
        page,
        page_size: pageSize,
        filters: {
          departments: departmentOptions.data || [],
          designations: designationOptions.data || [],
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  }

  // --------------------------------------------------
  // PARENT / FAMILY RECORDS
  // --------------------------------------------------

  let familyQuery = authorization.supabase
    .from("families")
    .select(
      "id, family_id, photo_url, father_name, father_mobile, father_whatsapp, father_address, mother_name, mother_mobile, mother_whatsapp, mother_address, is_active",
      { count: "exact" }
    )
    .order("family_id", { ascending: true });

  if (ids) {
    familyQuery = familyQuery.in("id", ids);
  } else {
    familyQuery = familyQuery.range(start, end);

    if (search) {
      familyQuery = familyQuery.or(
        `family_id.ilike.%${search}%,father_name.ilike.%${search}%,mother_name.ilike.%${search}%,father_mobile.ilike.%${search}%`
      );
    }
  }

  const {
    data: families,
    error: familyError,
    count,
  } = await familyQuery;

  if (familyError) {
    console.error(
      "ID document family record error:",
      familyError
    );

    return failure(
      "Unable to load family records under the current RLS policies.",
      403
    );
  }

  const familyRows = families || [];

  const familyIds = familyRows.map(
    (family) => family.id
  );

  // Fetch ALL students belonging to the selected families.
  const {
    data: students,
    error: studentsError,
  } = familyIds.length
    ? await authorization.supabase
        .from("students")
        .select(
          "id, family_id, admission_number, first_name, last_name"
        )
        .in("family_id", familyIds)
        .order("first_name", { ascending: true })
    : { data: [], error: null };

  if (studentsError) {
    console.error(
      "ID document linked student lookup error:",
      studentsError
    );

    return failure(
      "Unable to load linked student names under the current RLS policies.",
      403
    );
  }

  const studentRows = students || [];

  const studentIds = [
    ...new Set(
      studentRows.map((student) => student.id)
    ),
  ];

  const {
    data: activeSession,
    error: sessionError,
  } = await authorization.supabase
    .from("academic_sessions")
    .select("id")
    .eq("is_active", true)
    .maybeSingle();

  if (sessionError) {
    console.error(
      "ID document family active session lookup error:",
      sessionError
    );

    return failure(
      "Unable to load the active academic session.",
      500
    );
  }

  let enrollments: {
    student_id: string;
    class_id: string;
    section_id: string | null;
    roll_number: string | null;
  }[] = [];

  if (studentIds.length > 0 && activeSession) {
    const {
      data,
      error,
    } = await authorization.supabase
      .from("student_enrollments")
      .select("student_id, class_id, section_id, roll_number")
      .in("student_id", studentIds)
      .eq("academic_session_id", activeSession.id);

    if (error) {
      console.error(
        "ID document family class lookup error:",
        error
      );

      return failure(
        "Unable to load linked student classes.",
        500
      );
    }

    enrollments = data || [];
  }

  const classIds = [
    ...new Set(
      enrollments.map(
        (enrollment) => enrollment.class_id
      )
    ),
  ];

  const {
    data: classes,
    error: classesError,
  } = classIds.length
    ? await authorization.supabase
        .from("classes")
        .select("id, class_name")
        .in("id", classIds)
    : { data: [], error: null };

  const sectionIds = [
    ...new Set(
      enrollments
        .map((enrollment) => enrollment.section_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const {
    data: sections,
    error: sectionsError,
  } = sectionIds.length
    ? await authorization.supabase
        .from("sections")
        .select("id, section_name")
        .in("id", sectionIds)
    : { data: [], error: null };

  if (classesError || sectionsError) {
    console.error(
      "ID document family class names error:",
      { classes: classesError, sections: sectionsError }
    );

    return failure(
      "Unable to load linked student class and section names.",
      500
    );
  }

  // IMPORTANT:
  // Use filter(), not find(), so EVERY linked child is included.
  const records = familyRows.map((family) => {
    const familyChildren = studentRows.filter(
      (student) => student.family_id === family.id
    );

    const childNames = familyChildren.map((child) =>
      [
        child.first_name,
        child.last_name,
      ]
        .filter(Boolean)
        .join(" ")
    );

    const childClasses = familyChildren.map((child) => {
      const enrollment = enrollments.find(
        (item) => item.student_id === child.id
      );

      const studentClass = classes?.find(
        (item) => item.id === enrollment?.class_id
      );
      const section = sections?.find(
        (item) => item.id === enrollment?.section_id
      );

      const childName = [
        child.first_name,
        child.last_name,
      ]
        .filter(Boolean)
        .join(" ");

      return [
        childName,
        child.admission_number ? `ID ${child.admission_number}` : "",
        studentClass?.class_name || "",
        section?.section_name || "",
        enrollment?.roll_number ? `Roll ${enrollment.roll_number}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    });

    return {
      id: family.id,
      label: `${family.family_id} · ${
        family.father_name ||
        family.mother_name ||
        "Guardian"
      }`,
      photoUrl: family.photo_url || null,
      fields: {
        father_name: family.father_name || "",
        mother_name: family.mother_name || "",
        family_id: family.family_id || "",
        phone:
          family.father_mobile ||
          family.father_whatsapp ||
          family.mother_mobile ||
          family.mother_whatsapp ||
          "",
        father_mobile:
          family.father_mobile || family.father_whatsapp || "",
        mother_mobile:
          family.mother_mobile || family.mother_whatsapp || "",
        address:
          family.father_address ||
          family.mother_address ||
          "",

        // All linked children, not only the first one.
        linked_student: childNames.join(", "),

        // All children with their respective classes.
        student_class: childClasses.join(", "),
        linked_children: childClasses.join("\n"),
      },
    };
  });

  return NextResponse.json(
    {
      records,
      total: count || 0,
      page,
      page_size: pageSize,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Cookie",
      },
    }
  );
}
