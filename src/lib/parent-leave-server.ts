import "server-only";

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  requireAnyRole,
  requireParentStudentScope,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";

const BUCKET_NAME = "parent-leave-files";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_CHILDREN = 20;

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ParentContext = {
  actor: NonNullable<
    Awaited<ReturnType<typeof resolveAuthorizationActor>>["actor"]
  >;
  parentId: string;
};

type LeaveStudent = {
  id: string;
  admission_number: string | null;
  first_name: string;
  last_name: string;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders }
  );
}

/**
 * Handles Supabase database and storage errors safely.
 * Accepts unknown so both PostgrestError and StorageError
 * can be passed without TypeScript type conflicts.
 */
function databaseFailure(
  error: unknown,
  operation: string
) {
  console.error(`Parent Leave ${operation} failed:`, error);

  const errorCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "";

  if (
    [
      "42P01",
      "42703",
      "42883",
      "PGRST202",
      "PGRST204",
      "PGRST205",
    ].includes(errorCode)
  ) {
    return failure(
      "Parent Leave is unavailable because a required database object is missing.",
      503
    );
  }

  if (errorCode === "42501") {
    return failure(
      "The database denied access to this Parent Leave operation.",
      403
    );
  }

  return failure(
    "Unable to process the Parent Leave request.",
    500
  );
}

async function resolveParent(): Promise<
  | { parent: ParentContext; response: null }
  | { parent: null; response: NextResponse }
> {
  const authorization = await resolveAuthorizationActor();

  if (!authorization.actor) {
    return {
      parent: null,
      response: authorization.response,
    };
  }

  const roleResponse = requireAnyRole(
    authorization.actor,
    ["PARENT"]
  );

  if (roleResponse) {
    return {
      parent: null,
      response: roleResponse,
    };
  }

  const { data: parents, error } =
    await authorization.actor.supabase
      .from("parents")
      .select("id")
      .eq("user_id", authorization.actor.userId);

  if (error) {
    return {
      parent: null,
      response: databaseFailure(
        error,
        "parent profile lookup"
      ),
    };
  }

  if (
    !parents ||
    parents.length !== 1 ||
    !uuidPattern.test(parents[0].id)
  ) {
    return {
      parent: null,
      response: failure(
        "A unique parent profile is required.",
        403
      ),
    };
  }

  return {
    parent: {
      actor: authorization.actor,
      parentId: parents[0].id,
    },
    response: null,
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function extensionForMimeType(mimeType: string) {
  const extensions: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  return extensions[mimeType] || null;
}

async function createAttachmentUrl(
  supabase: ParentContext["actor"]["supabase"],
  attachmentPath: string | null
) {
  if (!attachmentPath) return null;

  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(attachmentPath, 60 * 60);

  if (error) {
    console.error(
      "Parent Leave attachment URL error:",
      error
    );

    return null;
  }

  return data.signedUrl;
}

async function loadStudentDetails(
  supabase: ParentContext["actor"]["supabase"],
  studentIds: string[]
) {
  if (!studentIds.length) return [];

  const { data, error } = await supabase
    .from("students")
    .select(
      "id, admission_number, first_name, last_name"
    )
    .in("id", studentIds);

  if (error) throw error;

  return (data || []) as LeaveStudent[];
}

export async function getParentLeaveRequests() {
  const resolved = await resolveParent();

  if (!resolved.parent) return resolved.response;

  const { actor } = resolved.parent;

  const { data: requests, error } = await actor.supabase
    .from("parent_leave_requests")
    .select(
      "id, parent_id, submitted_by, leave_type, start_date, end_date, reason, attachment_path, leave_status, admin_remarks, reviewed_by, reviewed_at, created_at, updated_at"
    )
    .eq("submitted_by", actor.userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return databaseFailure(
      error,
      "application history"
    );
  }

  const requestRows = requests || [];
  const requestIds = requestRows.map(
    (item) => item.id
  );

  const { data: links, error: linksError } =
    requestIds.length
      ? await actor.supabase
          .from("parent_leave_request_students")
          .select("leave_request_id, student_id")
          .in("leave_request_id", requestIds)
      : { data: [], error: null };

  if (linksError) {
    return databaseFailure(
      linksError,
      "linked children history"
    );
  }

  const studentIds = [
    ...new Set(
      (links || []).map((item) => item.student_id)
    ),
  ];

  let students: LeaveStudent[];

  try {
    students = await loadStudentDetails(
      actor.supabase,
      studentIds
    );
  } catch (error) {
    return databaseFailure(
      error,
      "student details"
    );
  }

  const studentById = new Map(
    students.map((student) => [
      student.id,
      student,
    ])
  );

  const linksByRequest = new Map<
    string,
    LeaveStudent[]
  >();

  for (const link of links || []) {
    const student = studentById.get(
      link.student_id
    );

    if (!student) continue;

    const existing =
      linksByRequest.get(link.leave_request_id) || [];

    existing.push(student);

    linksByRequest.set(
      link.leave_request_id,
      existing
    );
  }

  const applications = await Promise.all(
    requestRows.map(async (request) => ({
      ...request,

      attachment_url: await createAttachmentUrl(
        actor.supabase,
        request.attachment_path
      ),

      children:
        linksByRequest.get(request.id) || [],
    }))
  );

  return NextResponse.json(
    { applications },
    { headers: noStoreHeaders }
  );
}

export async function getParentLeaveRequest(
  requestId: string
) {
  const resolved = await resolveParent();

  if (!resolved.parent) return resolved.response;

  if (!uuidPattern.test(requestId)) {
    return failure(
      "Invalid leave application ID.",
      400
    );
  }

  const { actor } = resolved.parent;

  const { data: request, error } =
    await actor.supabase
      .from("parent_leave_requests")
      .select(
        "id, parent_id, submitted_by, leave_type, start_date, end_date, reason, attachment_path, leave_status, admin_remarks, reviewed_by, reviewed_at, created_at, updated_at"
      )
      .eq("id", requestId)
      .eq("submitted_by", actor.userId)
      .maybeSingle();

  if (error) {
    return databaseFailure(
      error,
      "application details"
    );
  }

  if (!request) {
    return failure(
      "Leave application not found.",
      404
    );
  }

  const { data: links, error: linksError } =
    await actor.supabase
      .from("parent_leave_request_students")
      .select("student_id")
      .eq("leave_request_id", requestId);

  if (linksError) {
    return databaseFailure(
      linksError,
      "application children"
    );
  }

  let children: LeaveStudent[];

  try {
    children = await loadStudentDetails(
      actor.supabase,
      (links || []).map(
        (item) => item.student_id
      )
    );
  } catch (error) {
    return databaseFailure(
      error,
      "application student details"
    );
  }

  return NextResponse.json(
    {
      application: {
        ...request,

        children,

        attachment_url: await createAttachmentUrl(
          actor.supabase,
          request.attachment_path
        ),
      },
    },
    { headers: noStoreHeaders }
  );
}

async function cleanupFailedSubmission(
  requestId: string,
  attachmentPath: string | null
) {
  const admin = createAdminClient();

  if (attachmentPath) {
    const { error } = await admin.storage
      .from(BUCKET_NAME)
      .remove([attachmentPath]);

    if (error) {
      console.error(
        "Parent Leave attachment cleanup failed:",
        error
      );
    }
  }

  const { error } = await admin
    .from("parent_leave_requests")
    .delete()
    .eq("id", requestId);

  if (error) {
    console.error(
      "Parent Leave request cleanup failed:",
      error
    );
  }
}

export async function submitParentLeaveRequest(
  request: Request
) {
  const resolved = await resolveParent();

  if (!resolved.parent) return resolved.response;

  const { actor, parentId } = resolved.parent;

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    return failure(
      "Invalid application form data.",
      400
    );
  }

  const leaveType = String(
    formData.get("leave_type") || ""
  ).trim();

  const startDate = String(
    formData.get("start_date") || ""
  ).trim();

  const endDate = String(
    formData.get("end_date") || ""
  ).trim();

  const reason = String(
    formData.get("reason") || ""
  ).trim();

  const studentIdsValue = String(
    formData.get("student_ids") || ""
  );

  let studentIds: unknown;

  try {
    studentIds = JSON.parse(studentIdsValue);
  } catch {
    return failure(
      "Select at least one child.",
      400
    );
  }

  if (
    !Array.isArray(studentIds) ||
    studentIds.length < 1 ||
    studentIds.length > MAX_CHILDREN ||
    !studentIds.every(
      (id) =>
        typeof id === "string" &&
        uuidPattern.test(id)
    )
  ) {
    return failure(
      "Invalid child selection.",
      400
    );
  }

  const uniqueStudentIds = [
    ...new Set(studentIds),
  ] as string[];

  if (
    uniqueStudentIds.length !==
    studentIds.length
  ) {
    return failure(
      "A child cannot be selected more than once.",
      400
    );
  }

  if (
    !leaveType ||
    leaveType.length > 100 ||
    !startDate ||
    !endDate ||
    !validDate(startDate) ||
    !validDate(endDate) ||
    endDate < startDate
  ) {
    return failure(
      "Enter a valid leave type and date range.",
      400
    );
  }

  if (!reason || reason.length > 5000) {
    return failure(
      "Reason is required and must not exceed 5,000 characters.",
      400
    );
  }

  // Verify every selected child belongs to this parent.
  for (const studentId of uniqueStudentIds) {
    const scopeResponse =
      await requireParentStudentScope(
        actor,
        studentId
      );

    if (scopeResponse) return scopeResponse;
  }

  const attachmentValue =
    formData.get("attachment");

  const attachment =
    attachmentValue instanceof File &&
    attachmentValue.size > 0
      ? attachmentValue
      : null;

  let extension: string | null = null;

  if (attachment) {
    extension = extensionForMimeType(
      attachment.type
    );

    if (!extension) {
      return failure(
        "Only PDF, JPG, PNG, and WebP attachments are allowed.",
        400
      );
    }

    if (attachment.size > MAX_FILE_SIZE) {
      return failure(
        "Attachment size must not exceed 10 MB.",
        400
      );
    }
  }

  // Create the request using the authenticated user's Supabase client.
  const { data: created, error: createError } =
    await actor.supabase
      .from("parent_leave_requests")
      .insert({
        parent_id: parentId,
        submitted_by: actor.userId,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason,
        leave_status: "pending",
      })
      .select("id")
      .single();

  if (createError || !created?.id) {
    return databaseFailure(
      createError || {
        code: "UNKNOWN",
      },
      "application submission"
    );
  }

  const requestId = created.id;

  let attachmentPath: string | null = null;

  // Link all selected children to this application.
  const { error: linksError } =
    await actor.supabase
      .from("parent_leave_request_students")
      .insert(
        uniqueStudentIds.map(
          (studentId) => ({
            leave_request_id: requestId,
            student_id: studentId,
          })
        )
      );

  if (linksError) {
    await cleanupFailedSubmission(
      requestId,
      null
    );

    return databaseFailure(
      linksError,
      "application child linking"
    );
  }

  if (attachment && extension) {
    attachmentPath =
      `${actor.userId}/${requestId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } =
      await actor.supabase.storage
        .from(BUCKET_NAME)
        .upload(
          attachmentPath,
          attachment,
          {
            contentType: attachment.type,
            upsert: false,
          }
        );

    if (uploadError) {
      await cleanupFailedSubmission(
        requestId,
        null
      );

      return databaseFailure(
        uploadError,
        "attachment upload"
      );
    }

    // The existing request table has no parent UPDATE policy.
    // Update only this newly created request through the server admin client.
    const admin = createAdminClient();

    const { error: updateError } = await admin
      .from("parent_leave_requests")
      .update({
        attachment_path: attachmentPath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("submitted_by", actor.userId)
      .eq("leave_status", "pending");

    if (updateError) {
      await cleanupFailedSubmission(
        requestId,
        attachmentPath
      );

      return databaseFailure(
        updateError,
        "attachment record update"
      );
    }
  }

  return NextResponse.json(
    {
      success: true,
      message:
        "Leave application submitted successfully.",
      application_id: requestId,
      leave_status: "pending",
    },
    {
      status: 201,
      headers: noStoreHeaders,
    }
  );
}