
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  await connection();

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      console.error("Teachers list authentication failed:", authError);

      return NextResponse.json(
        { error: "Unauthorized. Please log in again." },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile?.is_active) {
      console.error("Teachers list profile verification failed:", profileError);

      return NextResponse.json(
        { error: "Active user profile required." },
        { status: 403 }
      );
    }

    const { data: isSuperAdmin, error: roleError } =
      await supabase.rpc("is_super_admin");

    if (roleError || isSuperAdmin !== true) {
      console.error("Teachers list Super Admin verification failed:", roleError);

      return NextResponse.json(
        { error: "Super Admin permission required." },
        { status: 403 }
      );
    }

    const admin = createAdminClient();

    const { data: roles, error: rolesError } = await admin
      .from("roles")
      .select("id")
      .eq("role_code", "TEACHER");

    if (rolesError) {
      console.error("Teacher roles error:", rolesError);
      return NextResponse.json(
        { error: "Unable to load Teacher role." },
        { status: 500 }
      );
    }

    const teacherRoleIds = (roles || []).map((role) => role.id);

    if (!teacherRoleIds.length) {
      return NextResponse.json({
        teachers: [],
        total: 0,
        statistics: {
          total: 0,
          active: 0,
          inactive: 0,
          permanent: 0,
          contract: 0,
          new: 0,
        },
      });
    }

    const { data: userRoles, error: userRolesError } = await admin
      .from("user_roles")
      .select("user_id")
      .in("role_id", teacherRoleIds);

    if (userRolesError) {
      console.error("Teacher assignments error:", userRolesError);
      return NextResponse.json(
        { error: "Unable to load Teacher assignments." },
        { status: 500 }
      );
    }

    const teacherUserIds = [
      ...new Set((userRoles || []).map((item) => item.user_id)),
    ];

    if (!teacherUserIds.length) {
      return NextResponse.json({
        teachers: [],
        total: 0,
        statistics: {
          total: 0,
          active: 0,
          inactive: 0,
          permanent: 0,
          contract: 0,
          new: 0,
        },
      });
    }

    const { data: staff, error: staffError } = await admin
      .from("staff")
      .select(
        "id, user_id, employee_number, first_name, last_name, gender, date_of_birth, phone, email, address, photo_url, department_id, designation_id, joining_date, employment_type, employment_status, base_salary, father_husband_name, whatsapp_number, cnic_number, education"
      )
      .in("user_id", teacherUserIds)
      .order("created_at", { ascending: false });

    if (staffError) {
      console.error("Staff records error:", staffError);
      return NextResponse.json(
        { error: "Unable to load Teacher records." },
        { status: 500 }
      );
    }

    const staffRecords = staff || [];

    const departmentIds = [
      ...new Set(staffRecords.map((item) => item.department_id).filter(Boolean)),
    ];

    const designationIds = [
      ...new Set(staffRecords.map((item) => item.designation_id).filter(Boolean)),
    ];

    const recordUserIds = [
      ...new Set(staffRecords.map((item) => item.user_id).filter(Boolean)),
    ];

    const [departmentsResult, designationsResult, profilesResult] =
      await Promise.all([
        departmentIds.length
          ? admin
              .from("departments")
              .select("id, department_name")
              .in("id", departmentIds)
          : Promise.resolve({ data: [], error: null }),

        designationIds.length
          ? admin
              .from("designations")
              .select("id, designation_name")
              .in("id", designationIds)
          : Promise.resolve({ data: [], error: null }),

        recordUserIds.length
          ? admin
              .from("user_profiles")
              .select("id, full_name, email, profile_photo_url, is_active")
              .in("id", recordUserIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

    if (
      departmentsResult.error ||
      designationsResult.error ||
      profilesResult.error
    ) {
      console.error("Teacher related data error:", {
        departments: departmentsResult.error,
        designations: designationsResult.error,
        profiles: profilesResult.error,
      });

      return NextResponse.json(
        { error: "Unable to load Teacher related information." },
        { status: 500 }
      );
    }

    const departments = departmentsResult.data || [];
    const designations = designationsResult.data || [];
    const profiles = profilesResult.data || [];

    let teachers = staffRecords.map((teacher) => {
      const teacherProfile = profiles.find(
        (item) => item.id === teacher.user_id
      );

      const department = departments.find(
        (item) => item.id === teacher.department_id
      );

      const designation = designations.find(
        (item) => item.id === teacher.designation_id
      );

      return {
        ...teacher,
        full_name:
          teacherProfile?.full_name ||
          [teacher.first_name, teacher.last_name].filter(Boolean).join(" "),
        email: teacher.email || teacherProfile?.email || null,
        photo_url:
          teacher.photo_url || teacherProfile?.profile_photo_url || null,
        account_is_active: teacherProfile?.is_active ?? false,
        department_name: department?.department_name || "Not Assigned",
        designation_name: designation?.designation_name || "Not Assigned",
      };
    });

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);

    const cutoffDate = cutoff.toISOString().slice(0, 10);
    const todayDate = new Date().toISOString().slice(0, 10);

    const statistics = {
      total: teachers.length,
      active: teachers.filter(
        (teacher) => String(teacher.employment_status).toLowerCase() === "active"
      ).length,
      inactive: teachers.filter(
        (teacher) => String(teacher.employment_status).toLowerCase() !== "active"
      ).length,
      permanent: teachers.filter(
        (teacher) => String(teacher.employment_type).toLowerCase() === "permanent"
      ).length,
      contract: teachers.filter(
        (teacher) => String(teacher.employment_type).toLowerCase() === "contract"
      ).length,
      new: teachers.filter(
        (teacher) =>
          typeof teacher.joining_date === "string" &&
          teacher.joining_date >= cutoffDate &&
          teacher.joining_date <= todayDate
      ).length,
    };

    const search = (request.nextUrl.searchParams.get("search") || "")
      .trim()
      .toLowerCase();

    if (search) {
      teachers = teachers.filter((teacher) => {
        const searchableText = [
          teacher.employee_number,
          teacher.first_name,
          teacher.last_name,
          teacher.full_name,
          teacher.email,
          teacher.phone,
          teacher.department_name,
          teacher.designation_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(search);
      });
    }

    return NextResponse.json(
      {
        teachers,
        total: teachers.length,
        statistics,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  } catch (error) {
    console.error("Teachers list API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
