import "server-only";

import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type AcademicMasterResource =
  | "subjects"
  | "periods"
  | "rooms"
  | "weekdays";

const resourceTables: Record<AcademicMasterResource, AcademicMasterResource> = {
  subjects: "subjects",
  periods: "periods",
  rooms: "rooms",
  weekdays: "weekdays",
};

type SubjectPayload = { subject_name: string; subject_code: string | null };
type PeriodPayload = {
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  is_break: boolean;
};
type RoomPayload = {
  room_name: string;
  room_type: "classroom" | "lab" | "library" | "hall" | "other";
  capacity: number | null;
  is_active: boolean;
};
type WeekdayPayload = {
  day_name: string;
  day_order: number;
  is_school_day: boolean;
};
type ValidatedPayload =
  | { resource: "subjects"; value: SubjectPayload }
  | { resource: "periods"; value: PeriodPayload }
  | { resource: "rooms"; value: RoomPayload }
  | { resource: "weekdays"; value: WeekdayPayload };

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export async function readJsonObject(request: Request) {
  if (!(request.headers.get("content-type") || "")
    .toLowerCase()
    .includes("application/json")) {
    return { body: null, response: failure("Content-Type must be application/json.", 415) };
  }

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) {
      return { body: null, response: failure("Request body must be a JSON object.", 400) };
    }

    return { body, response: null };
  } catch {
    return { body: null, response: failure("Invalid JSON request body.", 400) };
  }
}

async function getAccess(resource: AcademicMasterResource) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      canManage: false,
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Academic master profile lookup error:", profileError);
    return {
      supabase: null,
      canManage: false,
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      supabase: null,
      canManage: false,
      response: failure("An active user profile is required.", 403),
    };
  }

  if (resource === "subjects") {
    const { data, error } = await supabase.rpc("has_permission", {
      p_module_name: "settings",
      p_permission_name: "manage",
    });

    if (error) {
      console.error("Academic master permission lookup error:", error);
      return {
        supabase: null,
        canManage: false,
        response: failure("Unable to verify subject management permission.", 500),
      };
    }

    return { supabase, canManage: data === true, response: null };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Academic master role lookup error:", roleError);
    return {
      supabase: null,
      canManage: false,
      response: failure("Unable to verify academic master permissions.", 500),
    };
  }

  const canManage = (assignments || []).some((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code === "SUPER_ADMIN" || role?.role_code === "PRINCIPAL";
  });

  return { supabase, canManage, response: null };
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Academic master ${operation} error:`, error);

  if (error.code === "23505") {
    return failure("A record with the same unique value already exists.", 409);
  }
  if (error.code === "23514" || error.code === "22P02" || error.code === "22003") {
    return failure("The supplied values do not satisfy the database requirements.", 400);
  }
  if (error.code === "23503") {
    return failure("This record is referenced by other data and the database prevented the change.", 409);
  }
  if (error.code === "42501") {
    return failure("You do not have permission to manage this record.", 403);
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure("The academic master database schema is unavailable or does not match this feature.", 503);
  }

  return failure(`Unable to ${operation} the record.`, 500);
}

function fieldsFor(resource: AcademicMasterResource) {
  switch (resource) {
    case "subjects":
      return "id, subject_name, subject_code, created_at";
    case "periods":
      return "id, period_name, period_number, start_time, end_time, is_break, created_at";
    case "rooms":
      return "id, room_name, room_type, capacity, is_active, created_at";
    case "weekdays":
      return "id, day_name, day_order, is_school_day";
  }
}

export async function listAcademicMaster(resource: AcademicMasterResource) {
  const access = await getAccess(resource);
  if (access.response) return access.response;

  let query = access.supabase!
    .from(resourceTables[resource])
    .select(fieldsFor(resource));

  if (resource === "periods") {
    query = query.order("period_number", { ascending: true });
  } else if (resource === "weekdays") {
    query = query.order("day_order", { ascending: true });
  } else if (resource === "subjects") {
    query = query.order("subject_name", { ascending: true });
  } else {
    query = query.order("room_name", { ascending: true });
  }

  const { data, error } = await query;
  if (error) return databaseFailure(error, "load");

  return NextResponse.json(
    { items: data || [], can_manage: access.canManage },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

function validatePayload(
  resource: AcademicMasterResource,
  body: Record<string, unknown>
): { error: string | null; result: ValidatedPayload | null } {
  if (resource === "subjects") {
    const name = typeof body.subject_name === "string" ? body.subject_name.trim() : "";
    const code =
      body.subject_code === undefined ||
      body.subject_code === null ||
      body.subject_code === ""
        ? null
        : typeof body.subject_code === "string"
          ? body.subject_code.trim()
          : undefined;

    if (!name || code === undefined) {
      return { error: "Subject name is required and subject code must be text or empty.", result: null };
    }
    return {
      error: null,
      result: {
        resource,
        value: { subject_name: name, subject_code: code || null },
      },
    };
  }

  if (resource === "periods") {
    const startTime = body.start_time;
    const endTime = body.end_time;
    const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (
      typeof body.period_name !== "string" ||
      !body.period_name.trim() ||
      typeof body.period_number !== "number" ||
      !Number.isInteger(body.period_number) ||
      body.period_number <= 0 ||
      body.period_number > 2147483647 ||
      typeof startTime !== "string" ||
      !timePattern.test(startTime) ||
      typeof endTime !== "string" ||
      !timePattern.test(endTime) ||
      endTime <= startTime ||
      typeof body.is_break !== "boolean"
    ) {
      return {
        error: "Enter a period name, positive period number, valid times with end after start, and break status.",
        result: null,
      };
    }
    return {
      error: null,
      result: {
        resource,
        value: {
          period_name: body.period_name.trim(),
          period_number: body.period_number,
          start_time: startTime,
          end_time: endTime,
          is_break: body.is_break,
        },
      },
    };
  }

  if (resource === "rooms") {
    const roomTypes = ["classroom", "lab", "library", "hall", "other"];
    const capacity =
      body.capacity === undefined || body.capacity === "" || body.capacity === null
        ? null
        : body.capacity;
    if (
      typeof body.room_name !== "string" ||
      !body.room_name.trim() ||
      typeof body.room_type !== "string" ||
      !roomTypes.includes(body.room_type) ||
      (capacity !== null &&
        (typeof capacity !== "number" || !Number.isInteger(capacity) || capacity <= 0)) ||
      (typeof capacity === "number" && capacity > 2147483647) ||
      typeof body.is_active !== "boolean"
    ) {
      return {
        error: "Enter a room name, valid room type, positive whole-number capacity (or leave it blank), and active status.",
        result: null,
      };
    }
    return {
      error: null,
      result: {
        resource,
        value: {
          room_name: body.room_name.trim(),
          room_type: body.room_type as RoomPayload["room_type"],
          capacity: capacity as number | null,
          is_active: body.is_active,
        },
      },
    };
  }

  if (
    typeof body.day_name !== "string" ||
    !body.day_name.trim() ||
    typeof body.day_order !== "number" ||
    !Number.isInteger(body.day_order) ||
    body.day_order < 1 ||
    body.day_order > 7 ||
    typeof body.is_school_day !== "boolean"
  ) {
    return {
      error: "Enter a weekday name, an order from 1 to 7, and school-day status.",
      result: null,
    };
  }

  return {
    error: null,
    result: {
      resource,
      value: {
        day_name: body.day_name.trim(),
        day_order: body.day_order,
        is_school_day: body.is_school_day,
      },
    },
  };
}

async function insertValidated(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  payload: ValidatedPayload
): Promise<{ data: unknown; error: PostgrestError | null }> {
  switch (payload.resource) {
    case "subjects":
      return supabase
        .from("subjects")
        .insert(payload.value)
        .select(fieldsFor("subjects"))
        .single();
    case "periods":
      return supabase
        .from("periods")
        .insert(payload.value)
        .select(fieldsFor("periods"))
        .single();
    case "rooms":
      return supabase
        .from("rooms")
        .insert(payload.value)
        .select(fieldsFor("rooms"))
        .single();
    case "weekdays":
      return supabase
        .from("weekdays")
        .insert(payload.value)
        .select(fieldsFor("weekdays"))
        .single();
  }
}

async function updateValidated(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  payload: ValidatedPayload,
  id: string
): Promise<{ data: unknown; error: PostgrestError | null }> {
  switch (payload.resource) {
    case "subjects":
      return supabase
        .from("subjects")
        .update(payload.value)
        .eq("id", id)
        .select(fieldsFor("subjects"))
        .maybeSingle();
    case "periods":
      return supabase
        .from("periods")
        .update(payload.value)
        .eq("id", id)
        .select(fieldsFor("periods"))
        .maybeSingle();
    case "rooms":
      return supabase
        .from("rooms")
        .update(payload.value)
        .eq("id", id)
        .select(fieldsFor("rooms"))
        .maybeSingle();
    case "weekdays":
      return supabase
        .from("weekdays")
        .update(payload.value)
        .eq("id", id)
        .select(fieldsFor("weekdays"))
        .maybeSingle();
  }
}

async function authorizeMutation(
  resource: AcademicMasterResource,
  request: Request
) {
  if (!isSameOrigin(request)) {
    return { access: null, response: failure("Forbidden request origin.", 403) };
  }

  const access = await getAccess(resource);
  if (access.response) return { access: null, response: access.response };
  if (!access.canManage) {
    const message =
      resource === "subjects"
        ? "Settings management permission required."
        : "Super Admin or Principal permission required.";
    return { access: null, response: failure(message, 403) };
  }

  return { access, response: null };
}

export async function createAcademicMaster(
  resource: AcademicMasterResource,
  request: Request
) {
  const authorization = await authorizeMutation(resource, request);
  if (authorization.response) return authorization.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const validated = validatePayload(resource, body);
  if (validated.error || !validated.result) return failure(validated.error!, 400);

  const { data, error } = await insertValidated(
    authorization.access!.supabase!,
    validated.result
  );

  if (error) return databaseFailure(error, "create");
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function updateAcademicMaster(
  resource: AcademicMasterResource,
  request: Request
) {
  const authorization = await authorizeMutation(resource, request);
  if (authorization.response) return authorization.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  if (!isUuid(body.id)) return failure("A valid record ID is required.", 400);

  const validated = validatePayload(resource, body);
  if (validated.error || !validated.result) return failure(validated.error!, 400);

  const { data, error } = await updateValidated(
    authorization.access!.supabase!,
    validated.result,
    body.id
  );

  if (error) return databaseFailure(error, "update");
  if (!data) return failure("Record not found or you do not have permission to update it.", 404);
  return NextResponse.json({ item: data });
}

export async function deleteSubject(request: Request) {
  const authorization = await authorizeMutation("subjects", request);
  if (authorization.response) return authorization.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  if (!isUuid(body.id)) return failure("A valid subject ID is required.", 400);

  const { data, error } = await authorization.access!.supabase!
    .from("subjects")
    .delete()
    .eq("id", body.id)
    .select("id")
    .maybeSingle();

  if (error) return databaseFailure(error, "delete");
  if (!data) return failure("Subject not found or you do not have permission to delete it.", 404);
  return NextResponse.json({ success: true });
}
