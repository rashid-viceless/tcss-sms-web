import { getParentLeaveRequest } from "@/lib/parent-leave-server";

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function GET(
  _request: Request,
  context: RouteContext
) {
  const { id } = await context.params;

  return getParentLeaveRequest(id);
}