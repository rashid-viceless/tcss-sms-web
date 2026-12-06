import { markParentNotificationRead } from "@/lib/parent-portal-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  return markParentNotificationRead(id);
}
