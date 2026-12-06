import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type FamilyInput = {
  photo_url?: string | null;
  father_photo_url?: string | null;
  admission_date?: string | null;
  father_name?: string;
  father_cnic?: string;
  father_mobile?: string;
  father_whatsapp?: string;
  father_email?: string;
  father_address?: string;
  father_occupation?: string;
  mother_name?: string;
  mother_cnic?: string;
  mother_mobile?: string;
  mother_whatsapp?: string;
  mother_address?: string;
  mother_occupation?: string;
};

type LinkedStudentRecord = {
  id: string;
  family_id: string;
  admission_number: string;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  student_status: string | null;
};

type LinkedStudentEnrollment = {
  student_id: string;
  class_id: string;
  section_id: string | null;
  enrollment_date: string;
};

function clean(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;

  const result = value.trim();

  if (!result) return null;

  return result.length <= maxLength ? result : null;
}

function normalizeCnic(value: string | null): string | null {
  if (!value) return null;

  const digits = value.replace(/\D/g, "");

  if (digits.length !== 13) return null;

  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

function normalizeMobile(value: string | null): string | null {
  if (!value) return null;

  const digits = value.replace(/\D/g, "");

  if (/^03\d{9}$/.test(digits)) return digits;

  if (/^923\d{9}$/.test(digits)) return `+${digits}`;

  if (/^00923\d{9}$/.test(digits)) {
    return `+${digits.slice(2)}`;
  }

  return null;
}

function validDate(value: string | null): boolean {
  if (!value) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
  );
}

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

async function authorizeRequest() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Unauthorized access.",
      status: 401,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || !profile.is_active) {
    return {
      error: "Your account is inactive or access is denied.",
      status: 403,
    };
  }

  const { data: isSuperAdmin, error: adminError } =
    await supabase.rpc("is_super_admin");

  if (adminError || isSuperAdmin !== true) {
    return {
      error: "Only Super Admin can manage families.",
      status: 403,
    };
  }

  return { user, supabase };
}

/* =========================================
   GET: FAMILY DIRECTORY
========================================= */

export async function GET(request: NextRequest) {
  try {
    const authorization = await authorizeRequest();

    if ("error" in authorization) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    const admin = createAdminClient();
    const studentClient = authorization.supabase;
    const selectedFamilyRecordId =
      request.nextUrl.searchParams.get("family_record_id");

    if (selectedFamilyRecordId) {
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          selectedFamilyRecordId
        )
      ) {
        return NextResponse.json(
          { error: "A valid family record is required." },
          { status: 400 }
        );
      }

      const children: LinkedStudentRecord[] = [];
      let offset = 0;
      let pageHasMore = true;

      while (pageHasMore) {
        const { data: studentPage, error: studentsError } = await studentClient
          .from("students")
          .select(
            "id, family_id, admission_number, first_name, last_name, photo_url, student_status"
          )
          .eq("family_id", selectedFamilyRecordId)
          .order("admission_number", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + 999);

        if (studentsError) {
          console.error("Family linked-student lookup failed:", studentsError);
          return NextResponse.json(
            { error: "Could not load linked students." },
            { status: 500 }
          );
        }

        children.push(...(studentPage ?? []));
        pageHasMore = (studentPage ?? []).length === 1000;
        offset += 1000;
      }

      const activeStudentCount = children.filter(
        (student) => student.student_status === "active"
      ).length;
      const studentIds = children.map((student) => student.id);
      const enrollmentByStudentId = new Map<
        string,
        { class_id: string; section_id: string | null }
      >();

      if (studentIds.length > 0) {
        const { data: activeSession, error: sessionError } = await studentClient
          .from("academic_sessions")
          .select("id")
          .eq("is_active", true)
          .order("start_date", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (sessionError) {
          console.error("Family linked-student session lookup failed:", sessionError);
          return NextResponse.json(
            { error: "Could not load current student enrollment details." },
            { status: 500 }
          );
        }

        if (activeSession) {
          const enrollmentRows: LinkedStudentEnrollment[] = [];

          for (let start = 0; start < studentIds.length; start += 100) {
            const studentIdBatch = studentIds.slice(start, start + 100);
            let enrollmentOffset = 0;
            let enrollmentPageHasMore = true;

            while (enrollmentPageHasMore) {
              const { data: enrollmentPage, error: enrollmentsError } =
                await studentClient
                  .from("student_enrollments")
                  .select("student_id, class_id, section_id, enrollment_date")
                  .eq("academic_session_id", activeSession.id)
                  .in("student_id", studentIdBatch)
                  .in("enrollment_status", ["enrolled", "promoted"])
                  .order("enrollment_date", { ascending: false })
                  .order("id", { ascending: true })
                  .range(enrollmentOffset, enrollmentOffset + 999);

              if (enrollmentsError) {
                console.error(
                  "Family linked-student enrollment lookup failed:",
                  enrollmentsError
                );
                return NextResponse.json(
                  { error: "Could not load current student enrollment details." },
                  { status: 500 }
                );
              }

              enrollmentRows.push(...(enrollmentPage ?? []));
              enrollmentPageHasMore = (enrollmentPage ?? []).length === 1000;
              enrollmentOffset += 1000;
            }
          }

          for (const enrollment of enrollmentRows) {
            if (!enrollmentByStudentId.has(enrollment.student_id)) {
              enrollmentByStudentId.set(enrollment.student_id, {
                class_id: enrollment.class_id,
                section_id: enrollment.section_id,
              });
            }
          }
        }
      }

      const classIds = [
        ...new Set(
          [...enrollmentByStudentId.values()].map((enrollment) => enrollment.class_id)
        ),
      ];
      const sectionIds = [
        ...new Set(
          [...enrollmentByStudentId.values()].flatMap((enrollment) =>
            enrollment.section_id ? [enrollment.section_id] : []
          )
        ),
      ];
      const [{ data: classes, error: classesError }, { data: sections, error: sectionsError }] =
        await Promise.all([
          classIds.length > 0
            ? studentClient.from("classes").select("id, class_name").in("id", classIds)
            : Promise.resolve({ data: [], error: null }),
          sectionIds.length > 0
            ? studentClient.from("sections").select("id, section_name").in("id", sectionIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

      if (classesError || sectionsError) {
        console.error("Family linked-student class/section lookup failed:", {
          classesError,
          sectionsError,
        });
        return NextResponse.json(
          { error: "Could not load current student class and section." },
          { status: 500 }
        );
      }

      const classNames = new Map(
        (classes ?? []).map((item) => [item.id, item.class_name])
      );
      const sectionNames = new Map(
        (sections ?? []).map((item) => [item.id, item.section_name])
      );
      const linkedStudents = children.map((student) => {
        const enrollment = enrollmentByStudentId.get(student.id);

        return {
          id: student.id,
          admission_number: student.admission_number,
          student_name: [student.first_name, student.last_name]
            .filter(Boolean)
            .join(" "),
          photo_url: student.photo_url,
          student_status: student.student_status,
          class_name: enrollment
            ? classNames.get(enrollment.class_id) ?? null
            : null,
          section_name:
            enrollment?.section_id
              ? sectionNames.get(enrollment.section_id) ?? null
              : null,
        };
      });

      return NextResponse.json({
        family_record_id: selectedFamilyRecordId,
        total_children: linkedStudents.length,
        active_linked_students: activeStudentCount,
        students: linkedStudents,
      });
    }

    const { data: families, error, count } = await admin
      .from("families")
      .select(
        `
          id,
          family_id,
          photo_url,
          father_photo_url,
          admission_date,
          father_name,
          father_cnic,
          father_mobile,
          father_whatsapp,
          father_email,
          father_address,
          father_occupation,
          mother_name,
          mother_cnic,
          mother_mobile,
          mother_whatsapp,
          mother_address,
          mother_occupation,
          is_active,
          created_at,
          updated_at
        `,
        { count: "exact" }
      )
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Family directory fetch failed:", error);

      return NextResponse.json(
        { error: "Could not load family records." },
        { status: 500 }
      );
    }

    const familyRecords = families ?? [];
    const childCounts = new Map<string, { total: number; active: number }>();
    const familyRecordIds = familyRecords.map((family) => family.id);

    for (let start = 0; start < familyRecordIds.length; start += 100) {
      const familyIdBatch = familyRecordIds.slice(start, start + 100);
      let offset = 0;
      let pageHasMore = true;

      while (pageHasMore) {
        const { data: students, error: studentsError } = await studentClient
          .from("students")
          .select("family_id, student_status")
          .in("family_id", familyIdBatch)
          .order("family_id", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + 999);

        if (studentsError) {
          console.error("Family directory linked-student counts failed:", studentsError);
          return NextResponse.json(
            { error: "Could not load linked-student counts." },
            { status: 500 }
          );
        }

        for (const student of students ?? []) {
          if (!student.family_id) continue;

          const existing = childCounts.get(student.family_id) ?? {
            total: 0,
            active: 0,
          };
          existing.total += 1;
          if (student.student_status === "active") existing.active += 1;
          childCounts.set(student.family_id, existing);
        }

        pageHasMore = (students ?? []).length === 1000;
        offset += 1000;
      }
    }

    return NextResponse.json({
      families: familyRecords.map((family) => {
        const counts = childCounts.get(family.id);

        return {
          ...family,
          total_children: counts?.total ?? 0,
          active_linked_students: counts?.active ?? 0,
        };
      }),
      count: count ?? 0,
    });
  } catch (error) {
    console.error("Family directory API error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

/* =========================================
   PATCH: UPDATE FAMILY DETAILS OR STATUS
========================================= */

export async function PATCH(request: NextRequest) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const authorization = await authorizeRequest();

    if ("error" in authorization) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    let body: Record<string, unknown>;

    try {
      const requestBody: unknown = await request.json();
      if (!requestBody || typeof requestBody !== "object" || Array.isArray(requestBody)) {
        throw new Error("Invalid request data.");
      }
      body = requestBody as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Invalid request data." },
        { status: 400 }
      );
    }

    const id = body.id;
    if (
      typeof id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      return NextResponse.json(
        { error: "Invalid family record ID." },
        { status: 400 }
      );
    }

    const textLimits = {
      photo_url: 2000,
      father_photo_url: 2000,
      admission_date: 10,
      father_name: 200,
      father_cnic: 20,
      father_mobile: 30,
      father_whatsapp: 30,
      father_email: 254,
      father_address: 1000,
      father_occupation: 150,
      mother_name: 200,
      mother_cnic: 20,
      mother_mobile: 30,
      mother_whatsapp: 30,
      mother_address: 1000,
      mother_occupation: 150,
    } as const;

    const allowedKeys = new Set(["id", "is_active", ...Object.keys(textLimits)]);
    if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
      return NextResponse.json(
        { error: "The request contains unsupported fields." },
        { status: 400 }
      );
    }

    const updates: Record<string, string | null | boolean> = {};
    for (const [field, maxLength] of Object.entries(textLimits)) {
      if (!Object.prototype.hasOwnProperty.call(body, field)) continue;

      const value = body[field];
      if (value !== null && typeof value !== "string") {
        return NextResponse.json(
          { error: `Enter a valid ${field.replaceAll("_", " ")}.` },
          { status: 400 }
        );
      }

      const normalized = clean(value, maxLength);
      if (typeof value === "string" && value.trim().length > maxLength) {
        return NextResponse.json(
          { error: `The ${field.replaceAll("_", " ")} field is too long.` },
          { status: 400 }
        );
      }
      updates[field] = normalized;
    }

    if (Object.prototype.hasOwnProperty.call(body, "is_active")) {
      if (typeof body.is_active !== "boolean") {
        return NextResponse.json(
          { error: "Select a valid account status." },
          { status: 400 }
        );
      }
      updates.is_active = body.is_active;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No family changes were provided." },
        { status: 400 }
      );
    }

    const cnicFields = ["father_cnic", "mother_cnic"] as const;
    for (const field of cnicFields) {
      const rawValue = updates[field];
      if (typeof rawValue !== "string" || !rawValue) continue;

      const normalized = normalizeCnic(rawValue);
      if (!normalized) {
        return NextResponse.json(
          { error: `${field === "father_cnic" ? "Father" : "Mother"} CNIC must contain 13 digits.` },
          { status: 400 }
        );
      }
      updates[field] = normalized;
    }

    const mobileFields = [
      "father_mobile",
      "father_whatsapp",
      "mother_mobile",
      "mother_whatsapp",
    ] as const;
    for (const field of mobileFields) {
      const rawValue = updates[field];
      if (typeof rawValue !== "string" || !rawValue) continue;

      const normalized = normalizeMobile(rawValue);
      if (!normalized) {
        return NextResponse.json(
          { error: "Enter a valid Pakistani mobile number." },
          { status: 400 }
        );
      }
      updates[field] = normalized;
    }

    if (
      typeof updates.admission_date === "string" &&
      !validDate(updates.admission_date)
    ) {
      return NextResponse.json(
        { error: "Enter a valid admission date. Future dates are not allowed." },
        { status: 400 }
      );
    }

    if (
      typeof updates.father_email === "string" &&
      updates.father_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.father_email)
    ) {
      return NextResponse.json(
        { error: "Enter a valid Father Email address." },
        { status: 400 }
      );
    }
    if (typeof updates.father_email === "string") {
      updates.father_email = updates.father_email.toLowerCase() || null;
    }

    const admin = createAdminClient();
    const { data: currentFamily, error: currentFamilyError } = await admin
      .from("families")
      .select("family_id, father_name, mother_name, father_cnic, mother_cnic")
      .eq("id", id)
      .maybeSingle();

    if (currentFamilyError) {
      console.error("Family lookup failed before update:", currentFamilyError);
      return NextResponse.json(
        { error: "Could not verify the family record." },
        { status: 500 }
      );
    }

    if (!currentFamily) {
      return NextResponse.json(
        { error: "Family record not found." },
        { status: 404 }
      );
    }

    if (
      Object.prototype.hasOwnProperty.call(updates, "father_name") ||
      Object.prototype.hasOwnProperty.call(updates, "mother_name")
    ) {
      const fatherName = Object.prototype.hasOwnProperty.call(updates, "father_name")
        ? updates.father_name
        : currentFamily.father_name;
      const motherName = Object.prototype.hasOwnProperty.call(updates, "mother_name")
        ? updates.mother_name
        : currentFamily.mother_name;

      if (!fatherName && !motherName) {
        return NextResponse.json(
          { error: "Enter at least the father or mother name." },
          { status: 400 }
        );
      }
    }

    const cnicChanged =
      Object.prototype.hasOwnProperty.call(updates, "father_cnic") ||
      Object.prototype.hasOwnProperty.call(updates, "mother_cnic");
    const fatherCnic = Object.prototype.hasOwnProperty.call(updates, "father_cnic")
      ? updates.father_cnic
      : currentFamily.father_cnic;
    const motherCnic = Object.prototype.hasOwnProperty.call(updates, "mother_cnic")
      ? updates.mother_cnic
      : currentFamily.mother_cnic;

    if (
      cnicChanged &&
      typeof fatherCnic === "string" &&
      fatherCnic.length > 0 &&
      fatherCnic === motherCnic
    ) {
      return NextResponse.json(
        { error: "Father and Mother CNIC numbers cannot be identical." },
        { status: 400 }
      );
    }

    const cnics = cnicChanged
      ? [fatherCnic, motherCnic].filter(
          (value): value is string => typeof value === "string" && Boolean(value)
        )
      : [];

    if (cnics.length > 0) {
      const { data: existingFamilies, error: duplicateError } = await admin
        .from("families")
        .select("family_id")
        .neq("id", id)
        .or(
          cnics
            .flatMap((cnic) => [
              `father_cnic.eq.${cnic}`,
              `mother_cnic.eq.${cnic}`,
            ])
            .join(",")
        );

      if (duplicateError) {
        console.error("Family CNIC check failed:", duplicateError);
        return NextResponse.json(
          { error: "Could not verify CNIC information." },
          { status: 500 }
        );
      }

      if (existingFamilies?.length) {
        return NextResponse.json(
          { error: `This CNIC is already registered in family ${existingFamilies[0].family_id}.` },
          { status: 409 }
        );
      }
    }

    const { data: family, error: updateError } = await admin
      .from("families")
      .update(updates)
      .eq("id", id)
      .select(
        `id, family_id, photo_url, father_photo_url, admission_date, father_name, father_cnic,
         father_mobile, father_whatsapp, father_email, father_address,
         father_occupation, mother_name, mother_cnic, mother_mobile,
         mother_whatsapp, mother_address, mother_occupation, is_active,
         created_at, updated_at`
      )
      .maybeSingle();

    if (updateError) {
      console.error("Family update failed:", updateError);
      return NextResponse.json(
        { error: "Family update failed. Please try again." },
        { status: 500 }
      );
    }

    if (!family) {
      return NextResponse.json(
        { error: "Family record not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: "Family record updated successfully.",
      family,
    });
  } catch (error) {
    console.error("Family update API error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

/* =========================================
   POST: REGISTER NEW FAMILY
========================================= */

export async function POST(request: NextRequest) {
  try {
    if (!validOrigin(request)) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const authorization = await authorizeRequest();

    if ("error" in authorization) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status }
      );
    }

    let body: FamilyInput;

    try {
      body = (await request.json()) as FamilyInput;
    } catch {
      return NextResponse.json(
        { error: "Invalid request data." },
        { status: 400 }
      );
    }

    const fatherName = clean(body.father_name, 200);
    const fatherCnicInput = clean(body.father_cnic, 20);
    const fatherMobileInput = clean(body.father_mobile, 30);
    const fatherWhatsappInput = clean(body.father_whatsapp, 30);
    const fatherEmail = clean(body.father_email, 254);
    const fatherAddress = clean(body.father_address, 1000);
    const fatherOccupation = clean(body.father_occupation, 150);

    const motherName = clean(body.mother_name, 200);
    const motherCnicInput = clean(body.mother_cnic, 20);
    const motherMobileInput = clean(body.mother_mobile, 30);
    const motherWhatsappInput = clean(body.mother_whatsapp, 30);
    const motherAddress = clean(body.mother_address, 1000);
    const motherOccupation = clean(body.mother_occupation, 150);

    const admissionDate = clean(body.admission_date, 10);
    const photoUrl = clean(body.photo_url, 2000);
    const fatherPhotoUrl = clean(body.father_photo_url, 2000);

    if (!fatherName && !motherName) {
      return NextResponse.json(
        { error: "Enter at least the father or mother name." },
        { status: 400 }
      );
    }

    if (
      (body.father_name && !fatherName) ||
      (body.mother_name && !motherName) ||
      (body.father_address && !fatherAddress) ||
      (body.mother_address && !motherAddress) ||
      (body.father_occupation && !fatherOccupation) ||
      (body.mother_occupation && !motherOccupation) ||
      (body.photo_url && !photoUrl) ||
      (body.father_photo_url && !fatherPhotoUrl)
    ) {
      return NextResponse.json(
        { error: "One or more fields exceed the allowed length." },
        { status: 400 }
      );
    }

    if (!validDate(admissionDate)) {
      return NextResponse.json(
        {
          error: "Enter a valid admission date. Future dates are not allowed.",
        },
        { status: 400 }
      );
    }

    const fatherCnic = normalizeCnic(fatherCnicInput);
    const motherCnic = normalizeCnic(motherCnicInput);

    const fatherMobile = normalizeMobile(fatherMobileInput);
    const fatherWhatsapp = normalizeMobile(fatherWhatsappInput);

    const motherMobile = normalizeMobile(motherMobileInput);
    const motherWhatsapp = normalizeMobile(motherWhatsappInput);

    if (fatherCnicInput && !fatherCnic) {
      return NextResponse.json(
        { error: "Father CNIC must be in 00000-0000000-0 format." },
        { status: 400 }
      );
    }

    if (motherCnicInput && !motherCnic) {
      return NextResponse.json(
        { error: "Mother CNIC must be in 00000-0000000-0 format." },
        { status: 400 }
      );
    }

    if (
      (fatherMobileInput && !fatherMobile) ||
      (fatherWhatsappInput && !fatherWhatsapp) ||
      (motherMobileInput && !motherMobile) ||
      (motherWhatsappInput && !motherWhatsapp)
    ) {
      return NextResponse.json(
        { error: "Enter a valid Pakistani mobile number." },
        { status: 400 }
      );
    }

    if (
      fatherEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fatherEmail)
    ) {
      return NextResponse.json(
        { error: "Enter a valid Father Email address." },
        { status: 400 }
      );
    }

    if (
      body.father_email &&
      body.father_email.trim() &&
      !fatherEmail
    ) {
      return NextResponse.json(
        { error: "Father Email cannot exceed 254 characters." },
        { status: 400 }
      );
    }

    if (fatherCnic && motherCnic && fatherCnic === motherCnic) {
      return NextResponse.json(
        {
          error: "Father and Mother CNIC numbers cannot be identical.",
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const cnics = [fatherCnic, motherCnic].filter(
      (value): value is string => Boolean(value)
    );

    if (cnics.length > 0) {
      const { data: existingFamilies, error: duplicateError } =
        await admin
          .from("families")
          .select("family_id, father_cnic, mother_cnic")
          .or(
            cnics
              .flatMap((cnic) => [
                `father_cnic.eq.${cnic}`,
                `mother_cnic.eq.${cnic}`,
              ])
              .join(",")
          );

      if (duplicateError) {
        console.error("Family CNIC check failed:", duplicateError);

        return NextResponse.json(
          { error: "Could not verify CNIC information." },
          { status: 500 }
        );
      }

      if (existingFamilies && existingFamilies.length > 0) {
        return NextResponse.json(
          {
            error: `This CNIC is already registered in family ${existingFamilies[0].family_id}.`,
          },
          { status: 409 }
        );
      }
    }

    const { data: family, error: insertError } = await admin
      .from("families")
      .insert({
        photo_url: photoUrl,
        father_photo_url: fatherPhotoUrl,
        admission_date: admissionDate,
        father_name: fatherName,
        father_cnic: fatherCnic,
        father_mobile: fatherMobile,
        father_whatsapp: fatherWhatsapp,
        father_email: fatherEmail?.toLowerCase() ?? null,
        father_address: fatherAddress,
        father_occupation: fatherOccupation,
        mother_name: motherName,
        mother_cnic: motherCnic,
        mother_mobile: motherMobile,
        mother_whatsapp: motherWhatsapp,
        mother_address: motherAddress,
        mother_occupation: motherOccupation,
      })
      .select(
        `
          id,
          family_id,
          photo_url,
          father_photo_url,
          admission_date,
          father_name,
          father_email,
          mother_name,
          created_at
        `
      )
      .single();

    if (insertError) {
      console.error("Family registration failed:", insertError);

      return NextResponse.json(
        {
          error: "Family registration failed. Please try again.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        message: "Family registered successfully.",
        family,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Family registration API error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}