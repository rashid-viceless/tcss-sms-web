import {
  addSalaryItem,
  deleteSalaryItem,
  updateSalaryItem,
} from "@/lib/salary-management-server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return addSalaryItem(request, id);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const itemId = new URL(request.url).searchParams.get("item_id");
  return updateSalaryItem(request, id, itemId);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const itemId = new URL(request.url).searchParams.get("item_id");
  return deleteSalaryItem(request, id, itemId);
}
