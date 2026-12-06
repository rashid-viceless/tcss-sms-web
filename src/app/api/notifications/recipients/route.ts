
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const MAX_LIMIT = 50;
const MAX_OFFSET = 5000;
const DEFAULT_LIMIT = 20;

type RecipientType = "student" | "parent" | "staff";

type RecipientRow = {
  recipient_id: string;
  recipient_name: string;
  identifier: string | null;
  whatsapp_number: string | null;
};

type DatabaseError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: NO_STORE_HEADERS }
  );
}

function parseInteger(value: string | null, fallback: number) {
  if (value === null) return fallback;

  if (!/^\d+$/.test(value)) return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) ? parsed : null;
}

function normalizeSearch(value: string) {
  return value
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, " ");
}

function databaseFailure(error: DatabaseError) {
  console.error("Notification recipient search failed:", {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });

  if (error.code === "42501") {
    return failure(
      "Current database permissions do not allow this recipient search.",
      403
    );
  }

  if (["42883", "PGRST202"].includes(error.code || "")) {
    return failure(
      "Notification recipient search service is unavailable.",
      503
    );
  }

  if (
    ["42P01", "42703", "PGRST204", "PGRST205"].includes(
      error.code || ""
    )
  ) {
    return failure("Recipient search is unavailable.", 503);
  }

  return failure("Unable to search recipients right now.", 500);
}

async function authorizeSender() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null,
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Notification sender profile lookup failed:", {
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint,
    });

    return {
      supabase: null,
      response: failure("Unable to verify your active profile.", 500),
    };
  }

  if (profile?.is_active !== true) {
    return {
      supabase: null,
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: roles, error: rolesError } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", user.id);

  if (rolesError) {
    console.error("Notification sender role lookup failed:", {
      code: rolesError.code,
      message: rolesError.message,
      details: rolesError.details,
      hint: rolesError.hint,
    });

    return {
      supabase: null,
      response: failure("Unable to verify your role assignment.", 500),
    };
  }

  if (!roles || roles.length !== 1) {
    return {
      supabase: null,
      response: failure("Exactly one assigned role is required.", 403),
    };
  }

  const { data: canSend, error: permissionError } = await supabase.rpc(
    "has_notification_sender_permission",
    { p_permission: "send" }
  );

  if (permissionError) {
    return {
      supabase: null,
      response: databaseFailure(permissionError),
    };
  }

  if (canSend !== true) {
    return {
      supabase: null,
      response: failure(
        "You are not authorized to send notifications.",
        403
      ),
    };
  }

  return { supabase, response: null };
}

export async function GET(request: Request) {
  await connection();

  try {
    const { supabase, response } = await authorizeSender();

    if (response || !supabase) {
      return response;
    }

    const params = new URL(request.url).searchParams;

    const type = params.get("type");

    const rawSearch =
      params.get("search") ?? params.get("q") ?? "";

    const search = normalizeSearch(rawSearch);

    const limit = parseInteger(
      params.get("limit"),
      DEFAULT_LIMIT
    );

    const offset = parseInteger(
      params.get("offset"),
      0
    );

    if (
      type !== "student" &&
      type !== "parent" &&
      type !== "staff"
    ) {
      return failure("Choose a valid recipient type.", 400);
    }

    if (
      rawSearch.length > 100 ||
      /[\u0000-\u001f\u007f]/.test(rawSearch) ||
      (rawSearch.trim().length > 0 && search.length < 2)
    ) {
      return failure(
        "Search must contain 2 to 100 printable characters.",
        400
      );
    }

    if (limit === null || limit < 1 || limit > MAX_LIMIT) {
      return failure(
        `Limit must be between 1 and ${MAX_LIMIT}.`,
        400
      );
    }

    if (offset === null || offset < 0 || offset > MAX_OFFSET) {
      return failure("Invalid recipient offset.", 400);
    }

    // Restricted SECURITY DEFINER RPC.
    // No direct SELECT from students, parents or staff.
    const { data, error } = await supabase.rpc(
      "search_notification_recipients_with_whatsapp",
      {
        p_recipient_type: type as RecipientType,
        p_search: search,
        p_limit: limit,
        p_offset: offset,
      }
    );

    if (error) {
      return databaseFailure(error);
    }

    const rows = (data ?? []) as RecipientRow[];

    const recipients = rows.map((row) => ({
      id: row.recipient_id,
      name: row.recipient_name,
      identifier: row.identifier,
      whatsapp_number: row.whatsapp_number,
    }));

    return NextResponse.json(
      {
        success: true,
        recipients,
        pagination: {
          limit,
          offset,
          has_more: recipients.length === limit,
          next_offset:
            recipients.length === limit
              ? offset + limit
              : null,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("GET /api/notifications/recipients failed:", {
      errorType:
        error instanceof Error ? error.name : "unknown",
      message:
        error instanceof Error ? error.message : "Unknown error",
    });

    return failure(
      "Unable to search recipients right now.",
      500
    );
  }
}
