import { redirect } from "next/navigation";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";
import ComplaintWorkspace from "./ComplaintWorkspace";

export const instant = false;

export default async function ComplaintsPage() {
  const authorization = await resolveAuthorizationActor();
  if (!authorization.actor) redirect("/login");

  const roleResponse = requireAnyRole(authorization.actor, [
    "SUPER_ADMIN",
    "ADMIN",
    "PRINCIPAL",
  ]);
  if (roleResponse) redirect("/");

  return <ComplaintWorkspace />;
}
