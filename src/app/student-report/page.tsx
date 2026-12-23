import { connection } from "next/server";
import { redirect } from "next/navigation";
import { authorizeReportsAccess } from "@/lib/reports-server";
import StudentReportWorkspace from "./StudentReportWorkspace";

export default async function StudentReportPage() {
  await connection();

  const authorization = await authorizeReportsAccess();
  if (authorization.response) redirect("/login");

  return <StudentReportWorkspace />;
}
