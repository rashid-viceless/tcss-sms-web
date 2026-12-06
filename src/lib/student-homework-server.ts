import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxFileSize = 20 * 1024 * 1024;
const signedUrlLifetimeSeconds = 60;
const activeEnrollmentStatuses = ["enrolled", "promoted"];
const allowedTypes = new Map([
  [".pdf", new Set(["application/pdf"])],
  [".jpg", new Set(["image/jpeg"])],
  [".jpeg", new Set(["image/jpeg"])],
  [".png", new Set(["image/png"])],
  [".webp", new Set(["image/webp"])],
  [".doc", new Set(["application/msword"])],
  [
    ".docx",
    new Set([
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]),
  ],
]);
const storagePathPattern =
  /^submissions\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.(pdf|jpe?g|png|webp|docx?)$/i;

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type AuthenticatedActor = {
  supabase: SupabaseClient;
  userId: string;
  roles: string[];
  response: null;
};
type AuthorizationFailure = {
  supabase: null;
  userId: null;
  roles: string[];
  response: NextResponse;
};
type StudentActor = {
  supabase: SupabaseClient;
  userId: string;
  studentId: string;
  response: null;
};

function failure(error: string, status: number, code?: string) {
  return NextResponse.json(
    code ? { error, code } : { error },
    {
      status,
      headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
    }
  );
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function authenticate(
  request: Request,
  requireSameOrigin: boolean
): Promise<AuthenticatedActor | AuthorizationFailure> {
  if (requireSameOrigin && !isSameOrigin(request)) {
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Forbidden request origin.", 403),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Student homework profile lookup error:", profileError);
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Student homework role lookup error:", roleError);
    return {
      supabase: null,
      userId: null,
      roles: [],
      response: failure("Unable to verify homework access.", 500),
    };
  }

  const roles = (roleRows || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });

  return { supabase, userId: user.id, roles, response: null };
}

async function authenticateStudent(
  request: Request,
  requireSameOrigin = false
): Promise<StudentActor | { response: NextResponse }> {
  const actor = await authenticate(request, requireSameOrigin);
  if (actor.response) return { response: actor.response };
  if (!actor.roles.includes("STUDENT")) {
    return {
      response: failure("An active STUDENT role is required.", 403, "STUDENT_ROLE_REQUIRED"),
    };
  }

  const { data: students, error } = await actor.supabase
    .from("students")
    .select("id")
    .eq("user_id", actor.userId)
    .eq("student_status", "active")
    .limit(2);

  if (error) {
    console.error("Student homework account lookup error:", error);
    return {
      response: failure("Unable to resolve the linked student account.", 500),
    };
  }

  if (!students?.length) {
    return {
      response: failure(
        "This Student account is not linked to an active student record. Contact the school administrator.",
        403,
        "STUDENT_ACCOUNT_NOT_LINKED"
      ),
    };
  }

  if (students.length > 1) {
    console.error("Multiple active student records are linked to one user.", {
      userId: actor.userId,
    });
    return {
      response: failure(
        "This account is linked to multiple student records. Contact the school administrator.",
        409,
        "STUDENT_ACCOUNT_LINK_AMBIGUOUS"
      ),
    };
  }

  return {
    supabase: actor.supabase,
    userId: actor.userId,
    studentId: students[0].id,
    response: null,
  };
}

function isAuthFailure(
  value: StudentActor | { response: NextResponse }
): value is { response: NextResponse } {
  return "response" in value && value.response !== null;
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Student homework ${operation} error:`, error);
  if (error.code === "42501") {
    return failure("You do not have permission to access this homework data.", 403);
  }
  if (error.code === "23505") {
    return failure("A submission already exists for this assignment.", 409);
  }
  if (error.code === "23503") {
    return failure("A referenced homework record no longer exists.", 409);
  }
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code || "")) {
    return failure(
      "The homework submission database schema is unavailable or does not match this feature.",
      503
    );
  }
  return failure(`Unable to ${operation} the homework submission.`, 500);
}

async function loadActiveSessionEnrollments(
  supabase: SupabaseClient,
  studentId: string
) {
  const { data: sessions, error: sessionsError } = await supabase
    .from("academic_sessions")
    .select("id, session_name, is_active")
    .eq("is_active", true);
  if (sessionsError) return { data: null, response: databaseFailure(sessionsError, "load") };

  const activeSessionIds = (sessions || []).map((session) => session.id);
  if (!activeSessionIds.length) return { data: [], response: null };

  const { data: enrollments, error: enrollmentError } = await supabase
    .from("student_enrollments")
    .select("academic_session_id, class_id, section_id, enrollment_status")
    .eq("student_id", studentId)
    .in("academic_session_id", activeSessionIds)
    .in("enrollment_status", activeEnrollmentStatuses);
  if (enrollmentError) {
    return {
      data: null,
      response: databaseFailure(enrollmentError, "load student enrollment"),
    };
  }

  return { data: enrollments || [], response: null };
}

function isSafeSubmissionPath(path: string | null, assignmentId: string, studentId: string) {
  if (!path) return false;
  const match = storagePathPattern.exec(path);
  return Boolean(
    match &&
      match[1].toLowerCase() === assignmentId.toLowerCase() &&
      match[2].toLowerCase() === studentId.toLowerCase()
  );
}

function studentSubmissionDetails(submission: {
  id: string;
  assignment_id: string;
  attachment_name: string | null;
  attachment_mime_type: string | null;
  attachment_size_bytes: number | null;
  submitted_at: string | null;
  status: string;
  marks_obtained: number | null;
  teacher_remarks: string | null;
  checked_at: string | null;
}) {
  return {
    id: submission.id,
    assignment_id: submission.assignment_id,
    attachment_name: submission.attachment_name,
    attachment_mime_type: submission.attachment_mime_type,
    attachment_size_bytes: submission.attachment_size_bytes,
    submitted_at: submission.submitted_at,
    status: submission.status,
    marks_obtained: submission.marks_obtained,
    teacher_remarks: submission.teacher_remarks,
    checked_at: submission.checked_at,
  };
}

async function createSignedAttachmentUrl(
  supabase: SupabaseClient,
  path: string
) {
  const { data, error } = await supabase.storage
    .from("homework-files")
    .createSignedUrl(path, signedUrlLifetimeSeconds);
  if (error) {
    console.error("Student homework signed URL error:", error);
    return { signedUrl: null, error };
  }
  return { signedUrl: data.signedUrl, error: null };
}

function validFileSignature(extension: string, bytes: Uint8Array) {
  if (extension === ".pdf") {
    return bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (extension === ".png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (extension === ".webp") {
    return (
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
    );
  }
  if (extension === ".doc") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1
    );
  }
  if (extension === ".docx") {
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
    const zipDirectory = new TextDecoder("latin1").decode(bytes);
    return (
      zipDirectory.includes("[Content_Types].xml") &&
      zipDirectory.includes("word/document.xml")
    );
  }
  return false;
}

export async function listStudentHomework(request: Request) {
  const actor = await authenticateStudent(request);
  if (isAuthFailure(actor)) return actor.response;

  const enrollmentResult = await loadActiveSessionEnrollments(
    actor.supabase,
    actor.studentId
  );
  if (enrollmentResult.response) return enrollmentResult.response;
  const enrollments = enrollmentResult.data || [];
  if (!enrollments.length) return noStoreJson({ assignments: [] });

  const classIds = [...new Set(enrollments.map((item) => item.class_id))];
  const sessionIds = [...new Set(enrollments.map((item) => item.academic_session_id))];
  const { data: assignments, error: assignmentsError } = await actor.supabase
    .from("homework_assignments")
    .select(
      "id, academic_session_id, class_id, section_id, subject_id, title, instructions, assigned_date, due_date, max_marks, status, created_at, updated_at"
    )
    .eq("status", "published")
    .in("academic_session_id", sessionIds)
    .in("class_id", classIds)
    .order("due_date", { ascending: true });

  if (assignmentsError) return databaseFailure(assignmentsError, "load assignments");

  const enrolledKeySet = new Set(
    enrollments.map(
      (item) =>
        `${item.academic_session_id}:${item.class_id}:${item.section_id || ""}`
    )
  );
  const matchingAssignments = (assignments || []).filter(
    (assignment) =>
      enrolledKeySet.has(
        `${assignment.academic_session_id}:${assignment.class_id}:${assignment.section_id || ""}`
      ) ||
      (!assignment.section_id &&
        enrollments.some(
          (item) =>
            item.academic_session_id === assignment.academic_session_id &&
            item.class_id === assignment.class_id
        ))
  );

  if (!matchingAssignments.length) return noStoreJson({ assignments: [] });

  const assignmentIds = matchingAssignments.map((item) => item.id);
  const subjectIds = [...new Set(matchingAssignments.map((item) => item.subject_id))];
  const usedClassIds = [...new Set(matchingAssignments.map((item) => item.class_id))];
  const usedSectionIds = [
    ...new Set(matchingAssignments.map((item) => item.section_id).filter(Boolean)),
  ];
  const [subjectsResult, classesResult, sectionsResult, submissionsResult] =
    await Promise.all([
      actor.supabase
        .from("subjects")
        .select("id, subject_name, subject_code")
        .in("id", subjectIds),
      actor.supabase
        .from("classes")
        .select("id, class_name, academic_session_id")
        .in("id", usedClassIds),
      usedSectionIds.length
        ? actor.supabase
            .from("sections")
            .select("id, section_name, class_id")
            .in("id", usedSectionIds)
        : Promise.resolve({ data: [], error: null }),
      actor.supabase
        .from("homework_submissions")
        .select("id, assignment_id, status, submitted_at, marks_obtained, teacher_remarks")
        .eq("student_id", actor.studentId)
        .in("assignment_id", assignmentIds),
    ]);

  const relatedError =
    subjectsResult.error ||
    classesResult.error ||
    sectionsResult.error ||
    submissionsResult.error;
  if (relatedError) return databaseFailure(relatedError, "load assignment details");

  const subjectMap = new Map((subjectsResult.data || []).map((item) => [item.id, item]));
  const classMap = new Map((classesResult.data || []).map((item) => [item.id, item]));
  const sectionMap = new Map((sectionsResult.data || []).map((item) => [item.id, item]));
  const submissionMap = new Map(
    (submissionsResult.data || []).map((item) => [item.assignment_id, item])
  );

  return noStoreJson({
    assignments: matchingAssignments.map((assignment) => ({
      ...assignment,
      subject: subjectMap.get(assignment.subject_id) || null,
      class: classMap.get(assignment.class_id) || null,
      section: assignment.section_id
        ? sectionMap.get(assignment.section_id) || null
        : null,
      submission: submissionMap.get(assignment.id) || null,
    })),
  });
}

export async function getStudentHomeworkSubmission(
  request: Request,
  assignmentId: unknown
) {
  if (!isUuid(assignmentId)) {
    return failure("A valid homework assignment ID is required.", 400);
  }
  const actor = await authenticateStudent(request);
  if (isAuthFailure(actor)) return actor.response;

  const { data: assignment, error: assignmentError } = await actor.supabase
    .from("homework_assignments")
    .select("id, status")
    .eq("id", assignmentId)
    .eq("status", "published")
    .maybeSingle();
  if (assignmentError) return databaseFailure(assignmentError, "load assignment");
  if (!assignment) return failure("Published homework assignment not found.", 404);

  const { data: accessAllowed, error: accessError } = await actor.supabase.rpc(
    "homework_student_can_access",
    { p_assignment_id: assignmentId }
  );
  if (accessError) return databaseFailure(accessError, "verify assignment access");
  if (accessAllowed !== true) {
    return failure("This assignment is not available to your enrollment.", 403);
  }

  const { data: submission, error } = await actor.supabase
    .from("homework_submissions")
    .select(
      "id, assignment_id, student_id, attachment_path, attachment_name, attachment_mime_type, attachment_size_bytes, submitted_at, status, marks_obtained, teacher_remarks, checked_by, checked_at, created_at, updated_at"
    )
    .eq("assignment_id", assignmentId)
    .eq("student_id", actor.studentId)
    .maybeSingle();
  if (error) return databaseFailure(error, "load submission");
  if (!submission) return noStoreJson({ submission: null });

  let signedUrl: string | null = null;
  if (submission.attachment_path) {
    if (
      !isSafeSubmissionPath(
        submission.attachment_path,
        assignmentId,
        actor.studentId
      )
    ) {
      console.error("Unsafe homework attachment path in submission.", {
        submissionId: submission.id,
      });
      return failure("The submission attachment path is invalid.", 500);
    }
    const signed = await createSignedAttachmentUrl(
      actor.supabase,
      submission.attachment_path
    );
    if (signed.error) return failure("Unable to retrieve the private attachment.", 503);
    signedUrl = signed.signedUrl;
  }

  return noStoreJson({
    submission: studentSubmissionDetails(submission),
    signed_url: signedUrl,
  });
}

export async function submitStudentHomework(
  request: Request,
  assignmentId: unknown
) {
  if (!isUuid(assignmentId)) {
    return failure("A valid homework assignment ID is required.", 400);
  }
  const actor = await authenticateStudent(request, true);
  if (isAuthFailure(actor)) return actor.response;

  const contentLengthHeader = request.headers.get("content-length");
  if (!contentLengthHeader || !/^\d+$/.test(contentLengthHeader)) {
    return failure("A valid Content-Length header is required for file uploads.", 411);
  }
  const contentLength = Number(contentLengthHeader);
  if (contentLength > maxFileSize + 1024 * 1024) {
    return failure("The upload exceeds the 20 MB file size limit.", 413);
  }

  const { data: assignment, error: assignmentError } = await actor.supabase
    .from("homework_assignments")
    .select("id, due_date, status")
    .eq("id", assignmentId)
    .eq("status", "published")
    .maybeSingle();
  if (assignmentError) return databaseFailure(assignmentError, "load assignment");
  if (!assignment) return failure("Published homework assignment not found.", 404);

  const { data: canSubmit, error: permissionError } = await actor.supabase.rpc(
    "homework_student_can_submit",
    { p_assignment_id: assignmentId, p_student_id: actor.studentId }
  );
  if (permissionError) return databaseFailure(permissionError, "verify submission access");
  if (canSubmit !== true) {
    return failure(
      "You are not currently allowed to submit this assignment. Check the assignment deadline or contact your teacher.",
      403
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return failure("Upload must use multipart/form-data with a file field.", 400);
  }
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return failure("Choose a homework file to submit.", 400);
  }
  if (file.size < 1 || file.size > maxFileSize) {
    return failure("The file must be between 1 byte and 20 MB.", 413);
  }

  const filename = file.name.replaceAll("\\", "/").split("/").pop() || "";
  const extension = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  const expectedMimeTypes = allowedTypes.get(extension);
  const mimeType = file.type.toLowerCase();
  if (!expectedMimeTypes || !expectedMimeTypes.has(mimeType)) {
    return failure("File type is not allowed. Submit PDF, JPEG, PNG, WebP, DOC or DOCX.", 415);
  }
  if (
    filename.length > 255 ||
    filename.includes("\0") ||
    filename === "." ||
    filename === ".."
  ) {
    return failure("The uploaded file name is invalid.", 400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validFileSignature(extension, bytes)) {
    return failure("The file contents do not match the selected file type.", 415);
  }

  const safeExtension = extension === ".jpeg" ? ".jpg" : extension;
  const path = `submissions/${assignment.id}/${actor.studentId}/${crypto.randomUUID()}${safeExtension}`;

  const { error: uploadError } = await actor.supabase.storage
    .from("homework-files")
    .upload(path, bytes, {
      contentType: mimeType,
      cacheControl: "60",
      upsert: false,
    });
  if (uploadError) {
    console.error("Student homework upload error:", uploadError);
    return failure("The file could not be uploaded to private homework storage.", 400);
  }

  const { data: current, error: currentError } = await actor.supabase
    .from("homework_submissions")
    .select("id, attachment_path")
    .eq("assignment_id", assignmentId)
    .eq("student_id", actor.studentId)
    .maybeSingle();

  if (currentError) {
    const cleanupSucceeded = await removeUploadedFile(actor.supabase, path);
    if (!cleanupSucceeded) {
      return failure(
        "Unable to check the prior submission, and the uploaded file could not be removed. Contact the school administrator.",
        500
      );
    }
    return databaseFailure(currentError, "check existing submission");
  }

  const submissionPayload = {
    assignment_id: assignmentId,
    student_id: actor.studentId,
    attachment_path: path,
    attachment_name: filename,
    attachment_mime_type: mimeType,
    attachment_size_bytes: file.size,
    status: "submitted",
  };

  const saved = current
    ? await actor.supabase
        .from("homework_submissions")
        .update(submissionPayload)
        .eq("id", current.id)
        .eq("student_id", actor.studentId)
        .select(
          "id, assignment_id, student_id, attachment_path, attachment_name, attachment_mime_type, attachment_size_bytes, submitted_at, status, marks_obtained, teacher_remarks, checked_by, checked_at, created_at, updated_at"
        )
        .maybeSingle()
    : await actor.supabase
        .from("homework_submissions")
        .insert(submissionPayload)
        .select(
          "id, assignment_id, student_id, attachment_path, attachment_name, attachment_mime_type, attachment_size_bytes, submitted_at, status, marks_obtained, teacher_remarks, checked_by, checked_at, created_at, updated_at"
        )
        .maybeSingle();

  if (saved.error || !saved.data) {
    const cleanupSucceeded = await removeUploadedFile(actor.supabase, path);
    if (!cleanupSucceeded) {
      return failure(
        "The submission was not saved and the uploaded file could not be removed. Contact the school administrator.",
        500
      );
    }
    if (saved.error?.code === "23505") {
      return failure(
        "A submission was created at the same time. Refresh the submission and try again.",
        409
      );
    }
    return saved.error
      ? databaseFailure(saved.error, "save")
      : failure("The homework submission was not saved.", 409);
  }

  let cleanupWarning: string | null = null;
  if (
    current?.attachment_path &&
    current.attachment_path !== path &&
    isSafeSubmissionPath(current.attachment_path, assignmentId, actor.studentId)
  ) {
    if (!(await removeUploadedFile(actor.supabase, current.attachment_path))) {
      cleanupWarning =
        "Submission saved, but the previous attachment could not be removed. Contact the school administrator.";
    }
  }

  return noStoreJson(
    {
      submission: studentSubmissionDetails(saved.data),
      message: "Homework submitted successfully.",
      warning: cleanupWarning,
    },
    current ? 200 : 201
  );
}

async function removeUploadedFile(supabase: SupabaseClient, path: string) {
  const { error } = await supabase.storage.from("homework-files").remove([path]);
  if (error) {
    console.error("Homework uploaded file cleanup failed:", { path, error });
    return false;
  }
  return true;
}

export async function listHomeworkSubmissions(
  request: Request,
  assignmentId: unknown
) {
  if (!isUuid(assignmentId)) {
    return failure("A valid homework assignment ID is required.", 400);
  }
  const actor = await authenticate(request, false);
  if (actor.response) return actor.response;

  const isAdmin = actor.roles.some((role) =>
    ["SUPER_ADMIN", "PRINCIPAL", "DIRECTOR"].includes(role)
  );
  if (!isAdmin && !actor.roles.includes("TEACHER")) {
    return failure("Teacher or management access is required.", 403);
  }

  const { data: assignment, error: assignmentError } = await actor.supabase
    .from("homework_assignments")
    .select("id")
    .eq("id", assignmentId)
    .maybeSingle();
  if (assignmentError) return databaseFailure(assignmentError, "load assignment");
  if (!assignment) return failure("Homework assignment not found.", 404);

  if (isAdmin) {
    const { data: adminAllowed, error: adminError } =
      await actor.supabase.rpc("homework_is_admin");
    if (adminError) return databaseFailure(adminError, "verify management access");
    if (adminAllowed !== true) {
      return failure("Management access is not available.", 403);
    }
  } else {
    const { data: canManage, error: manageError } = await actor.supabase.rpc(
      "homework_teacher_can_manage",
      { p_assignment_id: assignmentId }
    );
    if (manageError) return databaseFailure(manageError, "verify assignment access");
    if (canManage !== true) {
      return failure("You are not authorized to view submissions for this assignment.", 403);
    }
  }

  const { data: submissions, error } = await actor.supabase
    .from("homework_submissions")
    .select(
      "id, assignment_id, student_id, attachment_path, attachment_name, attachment_mime_type, attachment_size_bytes, submitted_at, status, marks_obtained, teacher_remarks, checked_by, checked_at, created_at, updated_at"
    )
    .eq("assignment_id", assignmentId)
    .order("submitted_at", { ascending: false });
  if (error) return databaseFailure(error, "load submissions");

  const studentIds = [...new Set((submissions || []).map((item) => item.student_id))];
  const { data: students, error: studentsError } = studentIds.length
    ? await actor.supabase
        .from("students")
        .select("id, admission_number, first_name, last_name")
        .in("id", studentIds)
    : { data: [], error: null };
  if (studentsError) return databaseFailure(studentsError, "load student names");

  const studentMap = new Map((students || []).map((item) => [item.id, item]));
  const result = await Promise.all(
    (submissions || []).map(async (submission) => {
      const student = studentMap.get(submission.student_id);
      let signedUrl: string | null = null;
      if (submission.attachment_path) {
        if (
          !isSafeSubmissionPath(
            submission.attachment_path,
            assignmentId,
            submission.student_id
          )
        ) {
          console.error("Unsafe homework attachment path in submission.", {
            submissionId: submission.id,
          });
        } else {
          const signed = await createSignedAttachmentUrl(
            actor.supabase,
            submission.attachment_path
          );
          if (signed.error) {
            throw new Error("Unable to create private attachment download links.");
          }
          signedUrl = signed.signedUrl;
        }
      }
      return {
        id: submission.id,
        assignment_id: submission.assignment_id,
        student_id: submission.student_id,
        student_name: student
          ? [student.first_name, student.last_name].filter(Boolean).join(" ")
          : "Student record unavailable",
        admission_number: student?.admission_number || null,
        attachment_name: submission.attachment_name,
        attachment_mime_type: submission.attachment_mime_type,
        attachment_size_bytes: submission.attachment_size_bytes,
        signed_url: signedUrl,
        submitted_at: submission.submitted_at,
        status: submission.status,
        marks_obtained: submission.marks_obtained,
        teacher_remarks: submission.teacher_remarks,
        checked_by: submission.checked_by,
        checked_at: submission.checked_at,
      };
    })
  ).catch((listError: unknown) => {
    console.error("Homework submission link generation error:", listError);
    return null;
  });
  if (!result) {
    return failure("Unable to create private attachment download links.", 503);
  }

  return noStoreJson({ submissions: result });
}
