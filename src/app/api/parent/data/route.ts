import { getParentData } from "@/lib/parent-portal-server";

export function GET(request: Request) {
  return getParentData(request);
}
