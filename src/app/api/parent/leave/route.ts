import {
  getParentLeaveRequests,
  submitParentLeaveRequest,
} from "@/lib/parent-leave-server";

export function GET() {
  return getParentLeaveRequests();
}

export function POST(request: Request) {
  return submitParentLeaveRequest(request);
}