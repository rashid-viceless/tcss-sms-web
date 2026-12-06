import {
  generateSalaryMonth,
  listSalaryDashboard,
} from "@/lib/salary-management-server";

export function GET(request: Request) {
  return listSalaryDashboard(request);
}

export function POST(request: Request) {
  return generateSalaryMonth(request);
}
