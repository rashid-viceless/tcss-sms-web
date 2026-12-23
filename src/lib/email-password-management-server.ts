import "server-only";

import { NextResponse } from "next/server";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";
import { createAdminClient } from "@/lib/supabase/admin";

const noStoreHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const allowedRecords = ["parent", "teacher"] as const;

type RecordType = (typeof allowedRecords)[number];
type AccountStatus = "Not Set" | "Active" | "Error";

type DatabaseError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
  name?: string;
  cause?: unknown;
};

type FamilyRecord = {
  id: string;
  family_id: string | null;
  father_name: string | null;
  mother_name: string | null;
  father_mobile: string | null;
  father_email: string | null;
  user_id: string | null;
};

type TeacherRecord = {
  id: string;
  employee_number: string;
  first_name: string;
  last_name: string | null;
  phone: string;
  email: string | null;
  user_id: string | null;
};

type AccountRecord = FamilyRecord | TeacherRecord;

type UserProfile = {
  id: string;
  full_name: string;
  email: string | null;
  is_active: boolean;
};

type AccountListing = {
  id: string;
  email: string;
  status: AccountStatus;
};

type AccountMetadata = {
  profiles: Map<string, UserProfile>;
  roleCodes: Map<string, string[]>;
  authUsers: Map<string, { email: string | null }>;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders }
  );
}

function markNoStore(response: NextResponse) {
  for (const [name, value] of Object.entries(noStoreHeaders)) {
    response.headers.set(name, value);
  }

  return response;
}

function serializeAuthError(error: unknown) {
  if (!error || typeof error !== "object") {
    return {
      code: "unknown",
      status: null,
      name: "UnknownError",
      message: String(error ?? "No message"),
      cause: null,
    };
  }

  const err = error as DatabaseError & {
    __isAuthError?: boolean;
    cause?: { code?: string; message?: string };
  };

  return {
    code: err.code || "unknown",
    status: err.status ?? null,
    name: err.name || (err.__isAuthError ? "AuthError" : "Error"),
    message: err.message || "No message",
    cause:
      err.cause && typeof err.cause === "object"
        ? {
            code: err.cause.code ?? null,
            message: err.cause.message ?? null,
          }
        : err.cause ?? null,
  };
}

function logDatabaseFailure(operation: string, error: DatabaseError) {
  console.error(`Credential management ${operation} failed.`, {
    code: error.code || "unknown",
    status: error.status ?? null,
    message: error.message || "No message",
    details: error.details || null,
    hint: error.hint || null,
  });
}

async function authorizeManagement() {
  const authorization = await resolveAuthorizationActor();

  if (!authorization.actor) {
    return {
      actor: null,
      response: markNoStore(authorization.response),
    };
  }

  const roleResponse = requireAnyRole(authorization.actor, ["SUPER_ADMIN"]);

  if (roleResponse) {
    return {
      actor: null,
      response: markNoStore(roleResponse),
    };
  }

  return {
    actor: authorization.actor,
    response: null,
  };
}

async function fetchAllRows<T>(
  admin: ReturnType<typeof createAdminClient>,
  table: "families" | "staff",
  columns: string
): Promise<{
  rows: T[] | null;
  error: DatabaseError | null;
}> {
  const rows: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(offset, offset + 999);

    if (error) {
      return { rows: null, error };
    }

    const page = (data || []) as T[];
    rows.push(...page);

    if (page.length < 1000) {
      return { rows, error: null };
    }

    offset += 1000;
  }
}

async function loadAccountMetadata(
  admin: ReturnType<typeof createAdminClient>,
  userIds: string[]
): Promise<{
  metadata: AccountMetadata;
  error: DatabaseError | null;
}> {
  const profiles = new Map<string, UserProfile>();
  const roleCodes = new Map<string, string[]>();
  const authUsers = new Map<string, { email: string | null }>();

  for (let start = 0; start < userIds.length; start += 100) {
    const batch = userIds.slice(start, start + 100);

    const [profileResult, rolesResult] = await Promise.all([
      admin
        .from("user_profiles")
        .select("id, full_name, email, is_active")
        .in("id", batch),

      admin
        .from("user_roles")
        .select("user_id, roles(role_code)")
        .in("user_id", batch),
    ]);

    if (profileResult.error) {
      return {
        metadata: { profiles, roleCodes, authUsers },
        error: profileResult.error,
      };
    }

    if (rolesResult.error) {
      return {
        metadata: { profiles, roleCodes, authUsers },
        error: rolesResult.error,
      };
    }

    for (const profile of (profileResult.data || []) as UserProfile[]) {
      profiles.set(profile.id, profile);
    }

    for (const assignment of rolesResult.data || []) {
      const relatedRoles = Array.isArray(assignment.roles)
        ? assignment.roles
        : [assignment.roles];

      const codes = relatedRoles
        .map((role) => role?.role_code)
        .filter((code): code is string => typeof code === "string");

      roleCodes.set(assignment.user_id, [
        ...(roleCodes.get(assignment.user_id) || []),
        ...codes,
      ]);
    }
  }

  for (let start = 0; start < userIds.length; start += 20) {
    const batch = userIds.slice(start, start + 20);

    const results = await Promise.all(
      batch.map(async (userId) => {
        try {
          const { data, error } = await admin.auth.admin.getUserById(userId);

          if (error || !data.user) {
            return [userId, null] as const;
          }

          return [userId, { email: data.user.email || null }] as const;
        } catch {
          return [userId, null] as const;
        }
      })
    );

    for (const [userId, user] of results) {
      if (user) {
        authUsers.set(userId, user);
      }
    }
  }

  return {
    metadata: { profiles, roleCodes, authUsers },
    error: null,
  };
}

function accountStatus(
  userId: string | null,
  expectedRole: string,
  metadata: AccountMetadata
): AccountStatus {
  if (!userId) {
    return "Not Set";
  }

  const profile = metadata.profiles.get(userId);
  const roles = metadata.roleCodes.get(userId) || [];
  const authUser = metadata.authUsers.get(userId);

  return profile?.is_active === true &&
    roles.length === 1 &&
    roles[0] === expectedRole &&
    Boolean(authUser?.email)
    ? "Active"
    : "Error";
}

function recordEmail(record: AccountRecord): string | null {
  if ("family_id" in record) {
    return record.father_email ?? null;
  }

  return record.email ?? null;
}

function recordPhone(record: AccountRecord): string {
  if ("family_id" in record) {
    return record.father_mobile || "";
  }

  return record.phone || "";
}

function formatAccount(
  record: AccountRecord,
  expectedRole: string,
  metadata: AccountMetadata
): AccountListing {
  const userId = record.user_id;

  const profile = userId ? metadata.profiles.get(userId) : null;
  const authUser = userId ? metadata.authUsers.get(userId) : null;

  return {
    id: record.id,
    email: authUser?.email || profile?.email || recordEmail(record) || "",
    status: accountStatus(userId, expectedRole, metadata),
  };
}

export async function getCredentialDirectory() {
  const authorization = await authorizeManagement();

  if (!authorization.actor) {
    return authorization.response;
  }

  const admin = createAdminClient();

  const [familyResult, teacherResult] = await Promise.all([
    fetchAllRows<FamilyRecord>(
      admin,
      "families",
      "id, family_id, father_name, mother_name, father_mobile, father_email, user_id"
    ),

    fetchAllRows<TeacherRecord>(
      admin,
      "staff",
      "id, employee_number, first_name, last_name, phone, email, user_id"
    ),
  ]);

  if (familyResult.error) {
    logDatabaseFailure("FAMILIES table directory lookup", familyResult.error);
    return failure("Unable to load family records.", 500);
  }

  if (teacherResult.error) {
    logDatabaseFailure("STAFF table directory lookup", teacherResult.error);
    return failure("Unable to load teacher records.", 500);
  }

  const families = familyResult.rows || [];
  const teachers = teacherResult.rows || [];

  const userIds = [
    ...new Set(
      [...families, ...teachers]
        .map((record) => record.user_id)
        .filter((userId): userId is string => typeof userId === "string")
    ),
  ];

  const metadataResult = await loadAccountMetadata(admin, userIds);

  if (metadataResult.error) {
    logDatabaseFailure("account metadata lookup", metadataResult.error);
    return failure("Unable to verify linked account status.", 500);
  }

  const metadata = metadataResult.metadata;

  return NextResponse.json(
    {
      parents: families.map((family) => ({
        ...formatAccount(family, "PARENT", metadata),
        name: family.father_name || family.mother_name || "Unnamed family",
        familyId: family.family_id || family.id,
        identification: [
          `Family ID: ${family.family_id || family.id}`,
          family.father_name ? `Father: ${family.father_name}` : null,
          family.mother_name ? `Mother: ${family.mother_name}` : null,
          recordPhone(family) ? `Mobile: ${recordPhone(family)}` : null,
        ].filter(Boolean),
      })),

      teachers: teachers.map((teacher) => ({
        ...formatAccount(teacher, "TEACHER", metadata),
        name: [teacher.first_name, teacher.last_name].filter(Boolean).join(" "),
        employeeNumber: teacher.employee_number,
      })),
    },
    { headers: noStoreHeaders }
  );
}

function getRoleCode(assignment: { roles: unknown }) {
  const roles = Array.isArray(assignment.roles)
    ? assignment.roles
    : [assignment.roles];

  return roles
    .map((role) =>
      typeof role === "object" && role !== null && "role_code" in role
        ? role.role_code
        : null
    )
    .filter((code): code is string => typeof code === "string");
}

async function findUserByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string
): Promise<
  | { userId: string | null; error: null }
  | { userId: null; error: DatabaseError }
> {
  const normalizedTarget = email.trim().toLowerCase();

  // Fast path: check user_profiles first before paginating auth.users
  const { data: profileMatch, error: profileError } = await admin
    .from("user_profiles")
    .select("id")
    .ilike("email", normalizedTarget)
    .limit(1)
    .maybeSingle();

  if (!profileError && profileMatch?.id) {
    return { userId: profileMatch.id, error: null };
  }

  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) {
      return { userId: null, error };
    }

    const match = data.users.find(
      (user) => user.email?.toLowerCase() === normalizedTarget
    );

    if (match) {
      return { userId: match.id, error: null };
    }

    if (data.users.length < perPage) {
      return { userId: null, error: null };
    }

    page += 1;
  }
}

function isDuplicateEmailError(error: {
  code?: string;
  status?: number;
  message?: string;
}) {
  const code = error.code?.toLowerCase() || "";
  const message = error.message?.toLowerCase() || "";

  return (
    code === "email_exists" ||
    code === "user_already_exists" ||
    message.includes("already been registered") ||
    message.includes("already exists")
  );
}

async function getRecord(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string
) {
  if (recordType === "parent") {
    return admin
      .from("families")
      .select(
        "id, family_id, father_name, mother_name, father_mobile, father_email, user_id"
      )
      .eq("id", recordId)
      .maybeSingle();
  }

  return admin
    .from("staff")
    .select(
      "id, employee_number, first_name, last_name, phone, email, user_id"
    )
    .eq("id", recordId)
    .maybeSingle();
}

function recordDetails(recordType: RecordType, record: AccountRecord) {
  if (recordType === "parent") {
    const family = record as FamilyRecord;

    return {
      name:
        [family.father_name, family.mother_name].filter(Boolean).join(" & ") ||
        "Parent",
      phone: recordPhone(family).trim(),
      role: "PARENT" as const,
    };
  }

  const teacher = record as TeacherRecord;

  return {
    name: [teacher.first_name, teacher.last_name].filter(Boolean).join(" "),
    phone: (teacher.phone || "").trim(),
    role: "TEACHER" as const,
  };
}

async function linkRecord(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string,
  userId: string,
  email: string
) {
  if (recordType === "parent") {
    return admin
      .from("families")
      .update({
        user_id: userId,
        father_email: email,
      })
      .eq("id", recordId)
      .is("user_id", null)
      .select("id")
      .maybeSingle();
  }

  return admin
    .from("staff")
    .update({
      user_id: userId,
      email,
    })
    .eq("id", recordId)
    .is("user_id", null)
    .select("id")
    .maybeSingle();
}

async function updateRecordEmail(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string,
  userId: string,
  email: string
) {
  if (recordType === "parent") {
    return admin
      .from("families")
      .update({ father_email: email })
      .eq("id", recordId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle();
  }

  return admin
    .from("staff")
    .update({ email })
    .eq("id", recordId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
}

async function rollbackRecordEmail(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string,
  userId: string,
  previousEmail: string | null
) {
  if (recordType === "parent") {
    return admin
      .from("families")
      .update({ father_email: previousEmail })
      .eq("id", recordId)
      .eq("user_id", userId);
  }

  return admin
    .from("staff")
    .update({ email: previousEmail })
    .eq("id", recordId)
    .eq("user_id", userId);
}

async function rollbackNewUser(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
) {
  const rolesResult = await admin
    .from("user_roles")
    .delete()
    .eq("user_id", userId);

  if (rolesResult.error) {
    logDatabaseFailure("new account role cleanup", rolesResult.error);
  }

  const profileResult = await admin
    .from("user_profiles")
    .delete()
    .eq("id", userId);

  if (profileResult.error) {
    logDatabaseFailure("new account profile cleanup", profileResult.error);
  }

  try {
    const { error } = await admin.auth.admin.deleteUser(userId);

    if (error) {
      console.error(
        "Credential management could not remove an unlinked Auth user.",
        serializeAuthError(error)
      );
    }
  } catch (err) {
    console.error(
      "Credential management could not remove an unlinked Auth user.",
      serializeAuthError(err)
    );
  }
}

async function createAndLinkUser(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string,
  record: AccountRecord,
  email: string,
  password: string
) {
  const details = recordDetails(recordType, record);

  const { data: role, error: roleLookupError } = await admin
    .from("roles")
    .select("id")
    .eq("role_code", details.role)
    .maybeSingle();

  if (roleLookupError) {
    logDatabaseFailure("role lookup", roleLookupError);
    return failure("Unable to prepare the linked account role.", 500);
  }

  if (!role?.id) {
    return failure("The required account role is not configured.", 503);
  }

  let createdUserId: string | null = null;

  try {
    const userMetadata: Record<string, string> = {
      full_name: details.name,
    };
    if (details.phone) {
      userMetadata.phone = details.phone;
    }

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: userMetadata,
    });

    if (error || !data.user) {
      if (error && isDuplicateEmailError(error)) {
        return failure("This email already belongs to an Auth account.", 409);
      }

      const serialized = serializeAuthError(error);
      console.error(
        "Credential management Auth user creation failed.",
        serialized
      );

      if (serialized.status === 422 || serialized.code === "weak_password") {
        return failure(
          serialized.message || "The email or password was rejected by Auth.",
          422
        );
      }

      return failure("Unable to create the Auth account.", 500);
    }

    createdUserId = data.user.id;

    const [profileResult, rolesResult] = await Promise.all([
      admin
        .from("user_profiles")
        .select("id")
        .eq("id", createdUserId)
        .maybeSingle(),

      admin
        .from("user_roles")
        .select("user_id, roles(role_code)")
        .eq("user_id", createdUserId),
    ]);

    if (profileResult.error || rolesResult.error) {
      const error = profileResult.error || rolesResult.error!;
      logDatabaseFailure("new account relationship verification", error);
      await rollbackNewUser(admin, createdUserId);
      return failure("Unable to safely link the new account.", 500);
    }

    const existingRoleCodes = (rolesResult.data || []).flatMap(getRoleCode);

    if (
      existingRoleCodes.length > 0 &&
      (existingRoleCodes.length !== 1 || existingRoleCodes[0] !== details.role)
    ) {
      await rollbackNewUser(admin, createdUserId);
      return failure("The new account has an unexpected role assignment.", 409);
    }

    const profileWrite = await admin.from("user_profiles").upsert(
      {
        id: createdUserId,
        full_name: details.name,
        email,
        phone: details.phone || null,
        is_active: true,
      },
      { onConflict: "id" }
    );

    if (profileWrite.error) {
      logDatabaseFailure("new account profile save", profileWrite.error);
      await rollbackNewUser(admin, createdUserId);
      return failure("Unable to prepare the new account profile.", 500);
    }

    if (existingRoleCodes.length === 0) {
      const roleWrite = await admin.from("user_roles").insert({
        user_id: createdUserId,
        role_id: role.id,
      });

      if (roleWrite.error) {
        logDatabaseFailure("new account role assignment", roleWrite.error);
        await rollbackNewUser(admin, createdUserId);
        return failure("Unable to assign the required account role.", 500);
      }
    }

    const linkedRecord = await linkRecord(
      admin,
      recordType,
      recordId,
      createdUserId,
      email
    );

    if (linkedRecord.error || !linkedRecord.data) {
      if (linkedRecord.error) {
        logDatabaseFailure("record linking", linkedRecord.error);
      }

      await rollbackNewUser(admin, createdUserId);

      return failure(
        "The record changed before linking; no account was attached.",
        linkedRecord.error ? 500 : 409
      );
    }

    return NextResponse.json(
      {
        status: "Active",
        message: "Credentials saved successfully.",
      },
      { headers: noStoreHeaders }
    );
  } catch (err) {
    if (createdUserId) {
      await rollbackNewUser(admin, createdUserId);
    }

    console.error(
      "Credential management could not complete account linking.",
      serializeAuthError(err)
    );

    return failure(
      createdUserId
        ? "The account could not be linked and requires administrator attention."
        : "Unable to create the Auth account.",
      500
    );
  }
}

async function updateLinkedUser(
  admin: ReturnType<typeof createAdminClient>,
  recordType: RecordType,
  recordId: string,
  record: AccountRecord,
  userId: string,
  email: string,
  password: string
) {
  const details = recordDetails(recordType, record);

  const [profileResult, rolesResult, authResult] = await Promise.all([
    admin
      .from("user_profiles")
      .select("id, full_name, email, is_active")
      .eq("id", userId)
      .maybeSingle(),

    admin
      .from("user_roles")
      .select("user_id, roles(role_code)")
      .eq("user_id", userId),

    admin.auth.admin.getUserById(userId),
  ]);

  if (profileResult.error || rolesResult.error) {
    const error = profileResult.error || rolesResult.error!;
    logDatabaseFailure("linked account verification", error);
    return failure("Unable to verify the linked account.", 500);
  }

  const profile = profileResult.data as UserProfile | null;
  const roleCodes = (rolesResult.data || []).flatMap(getRoleCode);

  if (
    !profile ||
    profile.is_active !== true ||
    roleCodes.length !== 1 ||
    roleCodes[0] !== details.role ||
    authResult.error ||
    !authResult.data.user ||
    authResult.data.user.id !== userId
  ) {
    return failure("The linked account is inconsistent or inactive.", 409);
  }

  const duplicate = await findUserByEmail(admin, email);

  if (duplicate.error) {
    console.error(
      "Credential management could not verify email uniqueness.",
      serializeAuthError(duplicate.error)
    );

    return failure(
      "Unable to verify whether the email is already in use.",
      503
    );
  }

  if (duplicate.userId && duplicate.userId !== userId) {
    return failure(
      "This email already belongs to another Auth account.",
      409
    );
  }

  const previousProfileEmail = profile.email;
  const previousRecordEmail = recordEmail(record);

  const profileWrite = await admin
    .from("user_profiles")
    .update({ email })
    .eq("id", userId);

  if (profileWrite.error) {
    logDatabaseFailure("linked profile email update", profileWrite.error);
    return failure("Unable to update the linked account profile.", 500);
  }

  const recordWrite = await updateRecordEmail(
    admin,
    recordType,
    recordId,
    userId,
    email
  );

  if (recordWrite.error || !recordWrite.data) {
    if (recordWrite.error) {
      logDatabaseFailure("record email update", recordWrite.error);
    }

    const rollback = await admin
      .from("user_profiles")
      .update({ email: previousProfileEmail })
      .eq("id", userId);

    if (rollback.error) {
      logDatabaseFailure("profile email rollback", rollback.error);
    }

    return failure(
      recordWrite.error
        ? "Unable to update the record email; changes were rolled back."
        : "The record link changed before saving; no credentials were changed.",
      recordWrite.error ? 500 : 409
    );
  }

  try {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email,
      password,
      email_confirm: true,
    });

    if (error) {
      const [profileRollback, recordRollback] = await Promise.all([
        admin
          .from("user_profiles")
          .update({ email: previousProfileEmail })
          .eq("id", userId),

        rollbackRecordEmail(
          admin,
          recordType,
          recordId,
          userId,
          previousRecordEmail
        ),
      ]);

      if (profileRollback.error) {
        logDatabaseFailure("profile email rollback", profileRollback.error);
      }

      if (recordRollback.error) {
        logDatabaseFailure("record email rollback", recordRollback.error);
      }

      if (isDuplicateEmailError(error)) {
        return failure(
          "This email already belongs to another Auth account.",
          409
        );
      }

      console.error(
        "Credential management Auth user update failed.",
        serializeAuthError(error)
      );

      return failure("Unable to update the linked Auth credentials.", 500);
    }
  } catch (err) {
    const [profileRollback, recordRollback] = await Promise.all([
      admin
        .from("user_profiles")
        .update({ email: previousProfileEmail })
        .eq("id", userId),

      rollbackRecordEmail(
        admin,
        recordType,
        recordId,
        userId,
        previousRecordEmail
      ),
    ]);

    if (profileRollback.error) {
      logDatabaseFailure("profile email rollback", profileRollback.error);
    }

    if (recordRollback.error) {
      logDatabaseFailure("record email rollback", recordRollback.error);
    }

    console.error(
      "Credential management Auth user update threw.",
      serializeAuthError(err)
    );

    return failure("Unable to update the linked Auth credentials.", 500);
  }

  return NextResponse.json(
    {
      status: "Active",
      message: "Credentials saved successfully.",
    },
    { headers: noStoreHeaders }
  );
}

export async function saveCredentials(request: Request) {
  const authorization = await authorizeManagement();

  if (!authorization.actor) {
    return authorization.response;
  }

  const origin = request.headers.get("origin");
  let validOrigin = false;

  try {
    validOrigin =
      origin !== null &&
      new URL(origin).origin === new URL(request.url).origin;
  } catch {
    validOrigin = false;
  }

  if (!validOrigin) {
    return failure("Forbidden request origin.", 403);
  }

  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return failure("Content-Type must be application/json.", 415);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return failure("Invalid JSON request body.", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return failure("Invalid credential data.", 400);
  }

  const input = body as Record<string, unknown>;

  if (
    typeof input.recordType !== "string" ||
    !allowedRecords.includes(input.recordType as RecordType) ||
    typeof input.recordId !== "string" ||
    !uuidPattern.test(input.recordId)
  ) {
    return failure("A valid parent or teacher record is required.", 400);
  }

  if (
    typeof input.email !== "string" ||
    input.email.length > 254 ||
    !emailPattern.test(input.email.trim())
  ) {
    return failure("Enter a valid email address.", 400);
  }

  if (
    typeof input.password !== "string" ||
    input.password.length < 8 ||
    input.password.length > 128
  ) {
    return failure("Password must be between 8 and 128 characters.", 400);
  }

  const recordType = input.recordType as RecordType;
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  const admin = createAdminClient();

  const { data: record, error: recordError } = await getRecord(
    admin,
    recordType,
    input.recordId
  );

  if (recordError) {
    logDatabaseFailure("record verification", recordError);
    return failure("Unable to verify the selected record.", 500);
  }

  if (!record) {
    return failure("The selected record was not found.", 404);
  }

  const typedRecord = record as AccountRecord;

  if (typedRecord.user_id) {
    return updateLinkedUser(
      admin,
      recordType,
      input.recordId,
      typedRecord,
      typedRecord.user_id,
      email,
      password
    );
  }

  const duplicate = await findUserByEmail(admin, email);

  if (duplicate.error) {
    console.error(
      "Credential management could not verify email uniqueness.",
      serializeAuthError(duplicate.error)
    );

    return failure(
      "Unable to verify whether the email is already in use.",
      503
    );
  }

  if (duplicate.userId) {
    return failure(
      "This email already belongs to an Auth account and cannot be linked automatically.",
      409
    );
  }

  return createAndLinkUser(
    admin,
    recordType,
    input.recordId,
    typedRecord,
    email,
    password
  );
}