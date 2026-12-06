import { getParentNotifications } from "@/lib/parent-portal-server";

export function GET() {
  return getParentNotifications();
}
