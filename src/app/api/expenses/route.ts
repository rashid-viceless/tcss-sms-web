import {
  createExpense,
  getExpenseDashboard,
  listExpenses,
} from "@/lib/expense-server";

export function GET(request: Request) {
  if (new URL(request.url).searchParams.get("dashboard") === "1") {
    return getExpenseDashboard(request);
  }
  return listExpenses(request);
}

export function POST(request: Request) {
  return createExpense(request);
}
