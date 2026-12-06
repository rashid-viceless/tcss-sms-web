import { getSalaryDetail } from "@/lib/salary-management-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return getSalaryDetail(request, id);
}
