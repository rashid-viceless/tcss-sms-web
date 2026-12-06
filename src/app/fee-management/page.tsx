import { connection } from "next/server";
import { redirect } from "next/navigation";
import FeeManagementWorkspace from "./FeeManagementWorkspace";
import { resolveAuthorizationActor } from "@/lib/auth/authorization-server";

const viewRoles = new Set(["SUPER_ADMIN", "ACCOUNTANT", "DIRECTOR", "PRINCIPAL"]);
const managerRoles = new Set(["SUPER_ADMIN", "ACCOUNTANT"]);
const tabs = new Set([
  "setup",
  "generate",
  "collect",
  "defaulters",
  "paid",
  "reports",
  "deleted",
]);

export default async function FeeManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const authorization = await resolveAuthorizationActor();
  if (authorization.response) redirect("/login");
  if (!authorization.actor.roles.some((role) => viewRoles.has(role))) redirect("/");

  const params = await searchParams;
  const initialTab = tabs.has(params.tab || "") ? params.tab as
    | "setup"
    | "generate"
    | "collect"
    | "defaulters"
    | "paid"
    | "reports"
    | "deleted" : "setup";

  return (
    <FeeManagementWorkspace
      initialTab={initialTab}
      canManage={authorization.actor.roles.some((role) => managerRoles.has(role))}
    />
  );
}
