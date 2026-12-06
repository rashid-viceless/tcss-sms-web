import { editDraftBasicSalary } from "@/lib/salary-management-server";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return editDraftBasicSalary(request, id);
}
