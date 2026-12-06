import { redirect } from "next/navigation";
import {
  requireAnyRole,
  resolveAuthorizationActor,
} from "@/lib/auth/authorization-server";
import ParentPortal from "./ParentPortal";

export const instant = false;

export default async function ParentPage() {
  const authorization = await resolveAuthorizationActor();
  if (!authorization.actor) redirect("/login");
  if (requireAnyRole(authorization.actor, ["PARENT"])) redirect("/");

  return <ParentPortal />;
}
