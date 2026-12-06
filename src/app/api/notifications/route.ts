
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

const NOTIFICATION_FIELDS = [
  "id",
  "notification_type",
  "title",
  "message",
  "related_announcement_id",
  "delivery_status",
  "sent_at",
  "read_at",
  "created_at",
].join(", ");

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_OFFSET = 10000;

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
};

const RECIPIENT_TYPES = ["student", "parent", "staff"] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_REQUEST_BYTES = 30_000;
const MAX_TITLE_LENGTH = 160;
const MAX_MESSAGE_LENGTH = 5000;

function failure(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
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

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function characterLength(value: string) {
  return Array.from(value).length;
}

async function readCreateBody(request: Request) {
  const contentType =
    request.headers.get("content-type") || "";

  if (
    contentType
      .split(";", 1)[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return {
      body: null,
      error: failure(
        "Content-Type must be application/json.",
        415
      ),
    };
  }

  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return {
        body: null,
        error: failure(
          "Invalid request size.",
          400
        ),
      };
    }

    if (Number(contentLength) > MAX_REQUEST_BYTES) {
      return {
        body: null,
        error: failure(
          "Notification request is too large.",
          413
        ),
      };
    }
  }

  const reader = request.body?.getReader();

  if (!reader) {
    return {
      body: null,
      error: failure(
        "A JSON request body is required.",
        400
      ),
    };
  }

  try {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);

        return {
          body: null,
          error: failure(
            "Notification request is too large.",
            413
          ),
        };
      }

      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const body: unknown = JSON.parse(
      new TextDecoder("utf-8", {
        fatal: true,
      }).decode(bytes)
    );

    if (!isObject(body)) {
      return {
        body: null,
        error: failure(
          "A JSON object is required.",
          400
        ),
      };
    }

    const allowedKeys = new Set([
      "recipient_type",
      "recipient_id",
      "notification_type",
      "title",
      "message",
    ]);

    if (
      Object.keys(body).some(
        (key) => !allowedKeys.has(key)
      )
    ) {
      return {
        body: null,
        error: failure(
          "Unexpected notification fields.",
          400
        ),
      };
    }

    return {
      body,
      error: null,
    };
  } catch {
    return {
      body: null,
      error: failure(
        "Invalid JSON request body.",
        400
      ),
    };
  } finally {
    reader.releaseLock();
  }
}

function isRecipientType(
  value: unknown
): value is (typeof RECIPIENT_TYPES)[number] {
  return (
    typeof value === "string" &&
    RECIPIENT_TYPES.includes(
      value as (typeof RECIPIENT_TYPES)[number]
    )
  );
}

function rpcFailure(error: { code?: string }) {
  if (error.code === "42501") {
    return failure(
      "You are not authorized to send this notification or the recipient is unavailable.",
      403
    );
  }

  if (
    error.code === "22023" ||
    error.code === "22P02"
  ) {
    return failure(
      "Notification input is invalid.",
      400
    );
  }

  if (
    ["42883", "PGRST202"].includes(
      error.code || ""
    )
  ) {
    return failure(
      "Notification creation is unavailable until the approved database function is installed.",
      503
    );
  }

  console.error(
    "Notification creation RPC failed:",
    {
      code: error.code,
    }
  );

  return failure(
    "Unable to create the notification right now.",
    500
  );
}

// ======================================================
// POST: CREATE NOTIFICATION
// ======================================================

export async function POST(request: Request) {
  await connection();

  try {
    if (!isSameOrigin(request)) {
      return failure(
        "Invalid request origin.",
        403
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return failure(
        "Unauthorized. Please log in.",
        401
      );
    }

    // Verify active profile.
    const {
      data: profile,
      error: profileError,
    } = await supabase
      .from("user_profiles")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error(
        "Notification sender profile lookup failed:",
        {
          code: profileError.code,
        }
      );

      return failure(
        "Unable to verify your active profile.",
        500
      );
    }

    if (
      !profile ||
      profile.is_active !== true
    ) {
      return failure(
        "An active user profile is required.",
        403
      );
    }

    // Verify role assignment.
    const {
      data: roles,
      error: rolesError,
    } = await supabase
      .from("user_roles")
      .select("role_id")
      .eq("user_id", user.id);

    if (rolesError) {
      console.error(
        "Notification sender role lookup failed:",
        {
          code: rolesError.code,
        }
      );

      return failure(
        "Unable to verify your role assignment.",
        500
      );
    }

    if (!roles || roles.length !== 1) {
      return failure(
        "Exactly one assigned role is required.",
        403
      );
    }

    // Verify notification sender permission.
    const {
      data: canSend,
      error: permissionError,
    } = await supabase.rpc(
      "has_notification_sender_permission",
      {
        p_permission: "send",
      }
    );

    if (permissionError) {
      console.error(
        "Notification sender permission lookup failed:",
        {
          code: permissionError.code,
        }
      );

      if (
        ["42883", "PGRST202"].includes(
          permissionError.code || ""
        )
      ) {
        return failure(
          "Notification sender authorization is unavailable.",
          503
        );
      }

      return failure(
        "Unable to verify notification sender permission.",
        500
      );
    }

    if (canSend !== true) {
      return failure(
        "You are not authorized to send notifications.",
        403
      );
    }

    // Read and validate request body.
    const {
      body,
      error: bodyError,
    } = await readCreateBody(request);

    if (bodyError) return bodyError;

    if (!body) {
      return failure(
        "Invalid notification request body.",
        400
      );
    }

    const recipientType = body.recipient_type;
    const recipientId = body.recipient_id;
    const notificationType = body.notification_type;
    const title = body.title;
    const message = body.message;

    if (
      !isRecipientType(recipientType) ||
      typeof recipientId !== "string" ||
      !UUID_PATTERN.test(recipientId) ||
      notificationType !== "in_app" ||
      typeof title !== "string" ||
      characterLength(title.trim()) < 1 ||
      characterLength(title.trim()) > MAX_TITLE_LENGTH ||
      typeof message !== "string" ||
      characterLength(message.trim()) < 1 ||
      characterLength(message.trim()) > MAX_MESSAGE_LENGTH
    ) {
      return failure(
        "Notification input is invalid.",
        400
      );
    }

    // Create notification through approved database RPC.
    const {
      data: notificationId,
      error: creationError,
    } = await supabase.rpc(
      "create_notification_for_recipient",
      {
        p_recipient_type: recipientType,
        p_recipient_id: recipientId,
        p_notification_type: "in_app",
        p_title: title.trim(),
        p_message: message.trim(),
      }
    );

    if (creationError) {
      return rpcFailure(creationError);
    }

    if (
      typeof notificationId !== "string" ||
      !UUID_PATTERN.test(notificationId)
    ) {
      console.error(
        "Notification creation RPC returned an invalid identifier."
      );

      return failure(
        "Unable to confirm notification creation.",
        500
      );
    }

    return NextResponse.json(
      {
        success: true,
        notification_id: notificationId,
      },
      {
        status: 201,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    console.error(
      "POST /api/notifications failed unexpectedly:",
      {
        errorType:
          error instanceof Error
            ? error.name
            : "unknown",
      }
    );

    return failure(
      "Internal server error while creating notification.",
      500
    );
  }
}

// ======================================================
// PAGINATION HELPER
// ======================================================

function parseInteger(
  value: string | null,
  fallback: number
): number | null {
  if (value === null) return fallback;

  if (!/^\d+$/.test(value)) {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed)) {
    return null;
  }

  return parsed;
}

// ======================================================
// DATABASE ERROR HANDLER
// ======================================================

function databaseFailure(error: {
  code?: string;
  message?: string;
}) {
  console.error(
    "Notification inbox database error:",
    error
  );

  if (error.code === "42501") {
    return failure(
      "Database permission denied while loading notifications.",
      403
    );
  }

  if (
    [
      "42P01",
      "42703",
      "PGRST204",
      "PGRST205",
    ].includes(error.code || "")
  ) {
    return failure(
      "Notification storage is unavailable. Please verify the Phase 2A database migration.",
      503
    );
  }

  return failure(
    "Unable to load notifications right now.",
    500
  );
}

// ======================================================
// GET: LOAD NOTIFICATION INBOX
// ======================================================

export async function GET(request: Request) {
  await connection();

  try {
    const supabase = await createClient();

    // 1. Authenticate current user.
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return failure(
        "Unauthorized. Please log in.",
        401
      );
    }

    // 2. Verify active user profile.
    const {
      data: profile,
      error: profileError,
    } = await supabase
      .from("user_profiles")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error(
        "Notification inbox profile error:",
        profileError
      );

      return failure(
        "Unable to verify your user profile.",
        500
      );
    }

    if (
      !profile ||
      profile.is_active !== true
    ) {
      return failure(
        "An active user profile is required.",
        403
      );
    }

    // 3. Validate pagination parameters.
    const searchParams = new URL(
      request.url
    ).searchParams;

    const limit = parseInteger(
      searchParams.get("limit"),
      DEFAULT_LIMIT
    );

    const offset = parseInteger(
      searchParams.get("offset"),
      0
    );

    if (
      limit === null ||
      limit < 1 ||
      limit > MAX_LIMIT
    ) {
      return failure(
        `Limit must be between 1 and ${MAX_LIMIT}.`,
        400
      );
    }

    if (
      offset === null ||
      offset < 0 ||
      offset > MAX_OFFSET
    ) {
      return failure(
        `Offset must be between 0 and ${MAX_OFFSET}.`,
        400
      );
    }

    // 4. Fetch notifications and unread count.
    // RLS restricts notification rows to the authenticated recipient.
    const [
      notificationsResult,
      unreadResult,
    ] = await Promise.all([
      supabase
        .from("notifications")
        .select(NOTIFICATION_FIELDS, {
          count: "exact",
        })
        .order("created_at", {
          ascending: false,
        })
        .order("id", {
          ascending: false,
        })
        .range(
          offset,
          offset + limit - 1
        ),

      supabase
        .from("notifications")
        .select("id", {
          count: "exact",
          head: true,
        })
        .is("read_at", null),
    ]);

    if (notificationsResult.error) {
      return databaseFailure(
        notificationsResult.error
      );
    }

    if (unreadResult.error) {
      return databaseFailure(
        unreadResult.error
      );
    }

    const notifications =
      notificationsResult.data ?? [];

    const total =
      notificationsResult.count ?? 0;

    const unreadCount =
      unreadResult.count ?? 0;

    const nextOffset =
      offset + notifications.length;

    // 5. Return private, non-cacheable inbox data.
    return NextResponse.json(
      {
        success: true,

        notifications,

        pagination: {
          limit,
          offset,
          total,
          has_more: nextOffset < total,
          next_offset:
            nextOffset < total
              ? nextOffset
              : null,
        },

        unread_count: unreadCount,
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    console.error(
      "GET /api/notifications error:",
      error
    );

    return failure(
      "Internal server error while loading notifications.",
      500
    );
  }
}
