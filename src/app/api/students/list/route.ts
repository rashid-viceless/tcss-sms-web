
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveAuthorizationActor } from "@/lib/auth/authorization-server";

export async function GET(request: Request) {
  await connection();

  try {
    const supabase = await createClient();

    // Authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const authorization = await resolveAuthorizationActor();
    if (authorization.response) return authorization.response;

    const { data: canView, error: permissionError } =
      await supabase.rpc("has_permission", {
        p_module_name: "students",
        p_permission_name: "view",
      });

    if (permissionError || canView !== true) {
      return NextResponse.json(
        { error: "You do not have permission to view students." },
        { status: 403 }
      );
    }

    const url = new URL(request.url);

    const search = (url.searchParams.get("search") || "")
      .trim()
      .toLowerCase();

    const classId = url.searchParams.get("class_id") || "";
    const sectionId = url.searchParams.get("section_id") || "";
    const gender = url.searchParams.get("gender") || "";
    const religion = url.searchParams.get("religion") || "";
    const status = url.searchParams.get("status") || "";
    const requestedSessionId =
      url.searchParams.get("academic_session_id") || "";
    const newAdmissionsOnly =
      url.searchParams.get("new_admissions") === "true";
    const sortBy = url.searchParams.get("sort_by") || "admission_number";
    const sortDirection =
      url.searchParams.get("sort_direction") === "desc" ? -1 : 1;
    const sortableFields = [
      "admission_number",
      "roll_number",
      "full_name",
      "gender",
      "admission_date",
      "class_name",
      "section_name",
      "family_id",
      "student_status",
    ] as const;
    const safeSortBy = sortableFields.includes(
      sortBy as (typeof sortableFields)[number]
    )
      ? sortBy
      : "admission_number";

    const page = Math.max(
      1,
      Number.parseInt(url.searchParams.get("page") || "1", 10) || 1
    );

    const pageSize = Math.min(
      100,
      Math.max(
        1,
        Number.parseInt(url.searchParams.get("page_size") || "20", 10) || 20
      )
    );

    if (
      requestedSessionId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        requestedSessionId
      )
    ) {
      return NextResponse.json(
        { error: "Select a valid academic session." },
        { status: 400 }
      );
    }

    const { data: academicSessions, error: sessionError } = await supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false });

    if (sessionError) {
      console.error("Student directory session error:", sessionError);

      return NextResponse.json(
        { error: "Unable to load the active academic session." },
        { status: 500 }
      );
    }

    const sessionOptions = academicSessions || [];
    const activeSession =
      sessionOptions.find((session) => session.is_active === true) || null;
    const academicSession = requestedSessionId
      ? sessionOptions.find((session) => session.id === requestedSessionId)
      : activeSession;

    if (!academicSession) {
      return NextResponse.json(
        {
          error: requestedSessionId
            ? "The selected academic session is unavailable."
            : "No active academic session found.",
        },
        { status: requestedSessionId ? 404 : 409 }
      );
    }

    const [classesResult, enrollmentsResult] = await Promise.all([
      supabase
        .from("classes")
        .select("id, class_name, class_order")
        .eq("academic_session_id", academicSession.id)
        .order("class_order", { ascending: true }),
      supabase
        .from("student_enrollments")
        .select(
          "id, student_id, academic_session_id, class_id, section_id, enrollment_date, enrollment_status, roll_number"
        )
        .eq("academic_session_id", academicSession.id),
    ]);

    const { data: classes, error: classesError } = classesResult;

    if (classesError) {
      console.error("Student directory classes error:", classesError);

      return NextResponse.json(
        { error: "Unable to load classes." },
        { status: 500 }
      );
    }

    const { data: enrollments, error: enrollmentError } = enrollmentsResult;

    if (enrollmentError) {
      console.error("Student directory enrollment error:", enrollmentError);

      return NextResponse.json(
        { error: "Unable to load student enrollments." },
        { status: 500 }
      );
    }

    const classIds = (classes || []).map((item) => item.id);
    const enrollmentRows = enrollments || [];
    const studentIds = [
      ...new Set(enrollmentRows.map((item) => item.student_id)),
    ];
    const familySearchRequired = Boolean(search);
    const familySortRequired = safeSortBy === "family_id";

    const [sectionsResult, studentsResult] = await Promise.all([
      classIds.length > 0
        ? supabase
            .from("sections")
            .select("id, class_id, section_name, capacity")
            .in("class_id", classIds)
            .order("section_name", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      studentIds.length > 0
        ? familySearchRequired
          ? supabase
              .from("students")
              .select(`
                id,
                admission_number,
                first_name,
                last_name,
                gender,
                religion,
                admission_date,
                student_status,
                family_id,
                family:families(id, family_id, father_name, mother_name)
              `)
              .in("id", studentIds)
              .order("admission_number", { ascending: true })
          : familySortRequired
            ? supabase
                .from("students")
                .select(`
                  id,
                  admission_number,
                  first_name,
                  last_name,
                  gender,
                  religion,
                  admission_date,
                  student_status,
                  family_id,
                  family:families(id, family_id)
                `)
                .in("id", studentIds)
                .order("admission_number", { ascending: true })
            : supabase
                .from("students")
                .select(
                  "id, admission_number, first_name, last_name, gender, religion, admission_date, student_status, family_id"
                )
                .in("id", studentIds)
                .order("admission_number", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (sectionsResult.error) {
      console.error("Student directory sections error:", sectionsResult.error);

      return NextResponse.json(
        { error: "Unable to load sections." },
        { status: 500 }
      );
    }

    const sections = sectionsResult.data || [];

    // No enrolled students
    if (studentIds.length === 0) {
      return NextResponse.json({
        success: true,
        academic_session: academicSession,
        students: [],
        statistics: {
          total: 0,
          active: 0,
          inactive: 0,
          male: 0,
          female: 0,
          new_admissions: 0,
          graduated: 0,
          withdrawn: 0,
        },
        pagination: {
          page,
          page_size: pageSize,
          total_records: 0,
          total_pages: 0,
        },
        filters: {
          academic_sessions: sessionOptions,
          classes: classes || [],
          sections,
          genders: [],
          religions: [],
          statuses: ["active", "inactive", "graduated", "withdrawn"],
        },
      });
    }

    const { data: students, error: studentsError } = studentsResult;

    if (studentsError) {
      console.error("Student directory students error:", studentsError);

      return NextResponse.json(
        { error: "Unable to load student records." },
        { status: 500 }
      );
    }

    // Keep only fields needed to calculate statistics, filters and page ordering.
    const studentRows = (students || []).map((student) => {
      const familyData = "family" in student ? student.family : null;
      const familyRow = Array.isArray(familyData)
        ? familyData[0]
        : familyData;

      return {
        ...student,
        family: familyRow
          ? {
              id: familyRow.id,
              family_id: familyRow.family_id,
              father_name:
                "father_name" in familyRow ? familyRow.father_name : null,
              mother_name:
                "mother_name" in familyRow ? familyRow.mother_name : null,
            }
          : null,
      };
    });

    const classMap = new Map(
      (classes || []).map((item) => [item.id, item])
    );

    const sectionMap = new Map(
      sections.map((item) => [item.id, item])
    );

    const enrollmentMap = new Map<
      string,
      (typeof enrollmentRows)[number]
    >();

    for (const enrollment of enrollmentRows) {
      if (!enrollmentMap.has(enrollment.student_id)) {
        enrollmentMap.set(enrollment.student_id, enrollment);
      }
    }

    // Combine student, enrollment, class, section and family
    const combinedStudents = studentRows
      .map((student) => {
        const enrollment = enrollmentMap.get(student.id);

        if (!enrollment) return null;

        const studentClass = classMap.get(enrollment.class_id);
        const studentSection = enrollment.section_id
          ? sectionMap.get(enrollment.section_id)
          : null;

        return {
          ...student,
          full_name: [student.first_name, student.last_name]
            .filter(Boolean)
            .join(" "),
          enrollment,
          academic_session: academicSession,
          class: studentClass || null,
          section: studentSection || null,
        };
      })
      .filter(
        (student): student is NonNullable<typeof student> => student !== null
      );

    const statistics = {
      total: combinedStudents.length,
      active: combinedStudents.filter(
        (student) => student.student_status === "active"
      ).length,
      inactive: combinedStudents.filter(
        (student) => student.student_status === "inactive"
      ).length,
      male: combinedStudents.filter(
        (student) => student.gender === "male"
      ).length,
      female: combinedStudents.filter(
        (student) => student.gender === "female"
      ).length,
      new_admissions: combinedStudents.filter(
        (student) =>
          student.admission_date >= academicSession.start_date &&
          student.admission_date <= academicSession.end_date
      ).length,
      graduated: combinedStudents.filter(
        (student) => student.student_status === "graduated"
      ).length,
      withdrawn: combinedStudents.filter(
        (student) => student.student_status === "withdrawn"
      ).length,
    };

    const genders = [
      ...new Set(combinedStudents.map((student) => student.gender)),
    ].sort();

    const religions = [
      ...new Set(
        combinedStudents
          .map((student) => student.religion)
          .filter((value): value is string => Boolean(value))
      ),
    ].sort();

    const filteredStudents = combinedStudents.filter((student) => {
      const matchesSearch =
        !search ||
        [
          student.admission_number,
          student.enrollment.roll_number,
          student.first_name,
          student.last_name,
          student.full_name,
          student.family?.family_id,
          student.family?.father_name,
          student.family?.mother_name,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLowerCase().includes(search)
          );

      const matchesClass = !classId || student.enrollment.class_id === classId;

      const matchesSection =
        !sectionId || student.enrollment.section_id === sectionId;

      const matchesGender = !gender || student.gender === gender;

      const matchesReligion = !religion || student.religion === religion;

      const matchesStatus = !status || student.student_status === status;

      const matchesNewAdmissions =
        !newAdmissionsOnly ||
        (student.admission_date >= academicSession.start_date &&
          student.admission_date <= academicSession.end_date);

      return (
        matchesSearch &&
        matchesClass &&
        matchesSection &&
        matchesGender &&
        matchesReligion &&
        matchesStatus &&
        matchesNewAdmissions
      );
    });

    const sortedStudents = [...filteredStudents].sort((first, second) => {
      const getSortValue = (student: (typeof combinedStudents)[number]) => {
        switch (safeSortBy) {
          case "roll_number":
            return student.enrollment.roll_number || "";
          case "full_name":
            return student.full_name;
          case "gender":
            return student.gender;
          case "admission_date":
            return student.admission_date;
          case "class_name":
            return student.class?.class_name || "";
          case "section_name":
            return student.section?.section_name || "";
          case "family_id":
            return student.family?.family_id || "";
          case "student_status":
            return student.student_status;
          default:
            return student.admission_number;
        }
      };

      return (
        String(getSortValue(first)).localeCompare(
          String(getSortValue(second)),
          undefined,
          { numeric: true, sensitivity: "base" }
        ) * sortDirection
      );
    });

    const totalRecords = sortedStudents.length;
    const totalPages = Math.ceil(totalRecords / pageSize);
    const startIndex = (page - 1) * pageSize;

    const pageStudents = sortedStudents.slice(
      startIndex,
      startIndex + pageSize
    );

    const pageStudentIds = pageStudents.map((student) => student.id);
    let paginatedStudents: (typeof combinedStudents)[number][] = [];

    if (pageStudentIds.length > 0) {
      const pageStudentsResult = await supabase
        .from("students")
        .select(
          `
            id,
            admission_number,
            first_name,
            last_name,
            gender,
            date_of_birth,
            blood_group,
            religion,
            admission_date,
            student_status,
            photo_url,
            address,
            family_id,
            created_at,
            updated_at,
            family:families(
              id,
              family_id,
              photo_url,
              admission_date,
              father_name,
              father_cnic,
              father_mobile,
              father_whatsapp,
              father_address,
              father_occupation,
              father_email,
              mother_name,
              mother_cnic,
              mother_mobile,
              mother_whatsapp,
              mother_address,
              mother_occupation,
              is_active
            )
          `
        )
        .in("id", pageStudentIds);

      if (pageStudentsResult.error) {
        console.error(
          "Student directory page records error:",
          pageStudentsResult.error
        );

        return NextResponse.json(
          { error: "Unable to load student records." },
          { status: 500 }
        );
      }

      const pageStudentMap = new Map(
        (pageStudentsResult.data || []).map((student) => [student.id, student])
      );

      const completedPage: (typeof combinedStudents)[number][] = [];

      for (const student of pageStudents) {
        const studentDetails = pageStudentMap.get(student.id);

        if (!studentDetails) {
          console.error(
            "Student directory page records changed during loading."
          );

          return NextResponse.json(
            { error: "Unable to load student records. Please try again." },
            { status: 500 }
          );
        }

        completedPage.push({
          ...studentDetails,
          full_name: student.full_name,
          enrollment: student.enrollment,
          academic_session: academicSession,
          class: student.class,
          section: student.section,
          family: Array.isArray(studentDetails.family)
            ? studentDetails.family[0] || null
            : studentDetails.family || null,
        });
      }

      paginatedStudents = completedPage;
    }

    return NextResponse.json({
      success: true,
      academic_session: academicSession,
      students: paginatedStudents,
      statistics,
      pagination: {
        page,
        page_size: pageSize,
        total_records: totalRecords,
        total_pages: totalPages,
      },
      filters: {
        academic_sessions: sessionOptions,
        classes: classes || [],
        sections,
        genders,
        religions,
        statuses: ["active", "inactive", "graduated", "withdrawn"],
      },
    });
  } catch (error) {
    console.error("Student directory API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
