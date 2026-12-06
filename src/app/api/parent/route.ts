import { getParentPortal } from "@/lib/parent-portal-server";

export function GET() {
  return getParentPortal();
}
