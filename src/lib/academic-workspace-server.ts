import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AcademicSupabase = Awaited<ReturnType<typeof createClient>>;
type AuthorizedActor = {
  supabase: AcademicSupabase;
  userId: string;
  response: null;
};
type RejectedActor = {
  supabase: null;
  userId: null;
  response: NextResponse;
};

export function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export async function readJsonObject(request: Request) {
  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return {
      body: null,
      response: failure("Content-Type must be application/json.", 415),
    };
  }

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) {
      return {
        body: null,
        response: failure("Request body must be a JSON object.", 400),
      };
    }
    return { body, response: null };
  } catch {
    return {
      body: null,
      response: failure("Invalid JSON request body.", 400),
    };
  }
}

export async function getAcademicManager(
  request?: Request
): Promise<AuthorizedActor | RejectedActor> {
  if (request && !isSameOrigin(request)) {
    return {
      supabase: null,
      userId: null,
      response: failure("Forbidden request origin.", 403),
    };
  }

  const authorization = await resolveAuthorizationActor();
  if (authorization.response) {
    return {
      supabase: null,
      userId: null,
      response: authorization.response,
    };
  }

  const roleResponse = requireAnyRole(authorization.actor, [
    "SUPER_ADMIN",
    "PRINCIPAL",
  ]);
  if (roleResponse) {
    return {
      supabase: null,
      userId: null,
      response: roleResponse,
    };
  }

  return {
    supabase: authorization.actor.supabase,
    userId: authorization.actor.userId,
    response: null,
  };
}

export function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Academic workspace ${operation} error:`, error);

  if (error.code === "42501") {
    return failure("You do not have permission to access this academic data.", 403);
  }
  if (error.code === "23505") {
    return failure("A record with the same unique value already exists.", 409);
  }
  if (error.code === "23503") {
    return failure("A referenced academic record no longer exists.", 409);
  }
  if (
    error.code === "23514" ||
    error.code === "22P02" ||
    error.code === "22003" ||
    error.code === "22007"
  ) {
    return failure("The supplied values do not satisfy the database requirements.", 400);
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure(
      "The academic database schema is unavailable or does not match the verified schema.",
      503
    );
  }

  return failure(`Unable to ${operation}.`, 500);
}

export function noStoreHeaders() {
  return { "Cache-Control": "private, no-store", Vary: "Cookie" };
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)
  );
}

export function isNonEmptyText(
  value: unknown,
  maxLength: number
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength
  );
}
