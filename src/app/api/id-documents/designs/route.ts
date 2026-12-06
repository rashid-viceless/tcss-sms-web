import { NextResponse } from "next/server";
import {
  authorizeIdDocumentManager,
  authorizeIdDocumentDesignReader,
  isObject,
  isSameOrigin,
  isUuid,
} from "@/lib/id-documents-server";
import { isDocumentCategory, normalizeDesign } from "@/lib/id-documents-validation";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function readJson(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > 1_000_000) {
    return null;
  }

  try {
    const value: unknown = await request.json();
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const authorization = await authorizeIdDocumentDesignReader();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const url = new URL(request.url);
  const category = url.searchParams.get("category");

  if (category && !isDocumentCategory(category)) {
    return failure("Choose a valid document category.", 400);
  }

  let query = authorization.supabase
    .from("id_document_designs")
    .select("id, category, name, design, is_default, created_at, updated_at")
    .order("updated_at", { ascending: false });

  if (category) query = query.eq("category", category);

  const { data, error } = await query;

  if (error) {
    console.error("ID document designs fetch error:", error);
    return failure("Unable to load saved designs. Apply the ID document migration first.", 503);
  }

  const [managePermission, viewPermission] = await Promise.all([
    authorization.supabase.rpc("has_permission", {
      p_module_name: "settings",
      p_permission_name: "manage",
    }),
    authorization.supabase.rpc("has_permission", {
      p_module_name: "settings",
      p_permission_name: "view",
    }),
  ]);

  if (managePermission.error || viewPermission.error) {
    console.error("ID document permission lookup error:", {
      manage: managePermission.error,
      view: viewPermission.error,
    });
    return failure("Unable to verify ID Document permissions.", 500);
  }

  return NextResponse.json(
    {
      designs: data || [],
      can_manage: managePermission.data === true,
      can_view: viewPermission.data === true,
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);

  const authorization = await authorizeIdDocumentManager();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const body = await readJson(request);

  if (!body) return failure("Invalid or oversized design request.", 400);

  const category = body.category;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const design =
    isDocumentCategory(category) ? normalizeDesign(category, body.design) : null;

  if (!isDocumentCategory(category) || !design) {
    return failure("The category or design is invalid.", 400);
  }

  if (!name || name.length > 100) {
    return failure("Design name must be between 1 and 100 characters.", 400);
  }

  if (JSON.stringify(design).length > 900_000) {
    return failure("Design images are too large to save.", 413);
  }

  const { data, error } = await authorization.supabase
    .from("id_document_designs")
    .insert({
      category,
      name,
      design,
    })
    .select("id, category, name, design, is_default, created_at, updated_at")
    .single();

  if (error) {
    console.error("ID document design save error:", error);
    return failure("Unable to save the design.", 500);
  }

  return NextResponse.json({ design: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);

  const authorization = await authorizeIdDocumentManager();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const body = await readJson(request);

  if (!body || !isUuid(body.id)) {
    return failure("Select a valid saved design.", 400);
  }

  const { data: existingDesign, error: existingError } = await authorization.supabase
    .from("id_document_designs")
    .select("category")
    .eq("id", body.id)
    .maybeSingle();

  if (existingError) {
    console.error("ID document design lookup error:", existingError);
    return failure("Unable to verify the saved design.", 500);
  }
  if (!existingDesign) return failure("Design not found.", 404);

  const updates: {
    name?: string;
    design?: ReturnType<typeof normalizeDesign>;
    is_default?: boolean;
  } = {};
  const setAsDefault = body.is_default === true;

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
      return failure("Design name must be between 1 and 100 characters.", 400);
    }
    updates.name = body.name.trim();
  }

  if (body.design !== undefined) {
    if (
      !isDocumentCategory(body.category) ||
      body.category !== existingDesign.category
    ) {
      return failure("The category cannot be changed for a saved design.", 400);
    }

    const design = normalizeDesign(body.category, body.design);
    if (!design || JSON.stringify(design).length > 900_000) {
      return failure("The design is invalid or its images are too large.", 400);
    }
    updates.design = design;
  }

  if (body.is_default !== undefined) {
    if (typeof body.is_default !== "boolean") {
      return failure("Default design selection is invalid.", 400);
    }
    if (!setAsDefault) updates.is_default = false;
  }

  if (Object.keys(updates).length === 0 && !setAsDefault) {
    return failure("No design changes were supplied.", 400);
  }

  if (Object.keys(updates).length > 0) {
    const { data: updated, error: updateError } = await authorization.supabase
      .from("id_document_designs")
      .update(updates)
      .eq("id", body.id)
      .select("id")
      .maybeSingle();

    if (updateError) {
      console.error("ID document design update error:", updateError);
      return failure("Unable to update the design.", 500);
    }

    if (!updated) return failure("Design not found.", 404);
  }

  if (setAsDefault) {
    const { error: defaultError } = await authorization.supabase.rpc(
      "set_id_document_default",
      { p_design_id: body.id }
    );

    if (defaultError) {
      console.error("ID document default design error:", defaultError);
      return failure("Unable to set the default design.", 500);
    }
  }

  const { data, error } = await authorization.supabase
    .from("id_document_designs")
    .select("id, category, name, design, is_default, created_at, updated_at")
    .eq("id", body.id)
    .maybeSingle();

  if (error) {
    console.error("ID document design updated-row lookup error:", error);
    return failure("Unable to load the updated design.", 500);
  }

  if (!data) return failure("Design not found.", 404);

  return NextResponse.json({ design: data });
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);

  const authorization = await authorizeIdDocumentManager();

  if (authorization.error) {
    return failure(authorization.error, authorization.status);
  }

  const body = await readJson(request);

  if (!body || !isUuid(body.id)) {
    return failure("Select a valid saved design.", 400);
  }

  const { data, error } = await authorization.supabase
    .from("id_document_designs")
    .delete()
    .eq("id", body.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("ID document design delete error:", error);
    return failure("Unable to delete the design.", 500);
  }

  if (!data) return failure("Design not found.", 404);

  return NextResponse.json({ success: true });
}
