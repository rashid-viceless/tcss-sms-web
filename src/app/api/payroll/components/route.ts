import {
  listRecurringSalaryComponents,
  saveRecurringSalaryComponent,
} from "@/lib/salary-management-server";

export function GET(request: Request) {
  return listRecurringSalaryComponents(request);
}

export function POST(request: Request) {
  return saveRecurringSalaryComponent(request);
}
