import { saveSalaryPayment } from "@/lib/salary-management-server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return saveSalaryPayment(request, id);
}
