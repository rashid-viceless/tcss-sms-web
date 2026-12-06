import {
  deleteResultCardTemplate,
  updateResultCardTemplate,
} from "@/lib/result-card-templates-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return updateResultCardTemplate(request, id);
}

export async function DELETE(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return deleteResultCardTemplate(request, id);
}
