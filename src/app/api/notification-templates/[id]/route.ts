import {
  deleteNotificationTemplate,
  updateNotificationTemplate,
} from "@/lib/notification-templates-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return updateNotificationTemplate(request, id);
}

export async function DELETE(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return deleteNotificationTemplate(request, id);
}
