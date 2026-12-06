import {
  listExpenseCategories,
  saveExpenseCategory,
} from "@/lib/expense-server";

export function GET(request: Request) {
  return listExpenseCategories(request);
}

export function POST(request: Request) {
  return saveExpenseCategory(request);
}
