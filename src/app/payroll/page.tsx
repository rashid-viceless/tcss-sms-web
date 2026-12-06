import { redirect } from "next/navigation";
import { connection } from "next/server";
import { authorizeSalaryPage } from "@/lib/salary-management-server";
import PayrollWorkspace from "./PayrollWorkspace";

export default async function PayrollPage() {
  await connection();
  const access = await authorizeSalaryPage();

  if (!access.authenticated) redirect("/login");
  if (!access.allowed) redirect("/");

  return <PayrollWorkspace isTeacher={access.isTeacher} />;
}
