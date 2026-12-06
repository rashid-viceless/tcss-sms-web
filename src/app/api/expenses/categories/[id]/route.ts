import { saveExpenseCategory } from "@/lib/expense-server";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return saveExpenseCategory(request, id);
}
