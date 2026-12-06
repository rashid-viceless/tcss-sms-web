
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { authorizeReportsAccess } from "@/lib/reports-server";
import ReportsWorkspace from "./ReportsWorkspace";

export default async function ReportsPage() {
  await connection();

  const access = await authorizeReportsAccess();

  if (access.response) {
    redirect("/login");
  }

  return (
    <ReportsWorkspace
      userProfile={{
        fullName: access.actor.fullName || "Administrator",
        email: access.actor.email || "",
        roleCode: access.actor.roleCode,
        isSuperAdmin: access.actor.isSuperAdmin,
      }}
    />
  );
}
