import {
  assignClassSubjects,
  getClassSubjects,
} from "@/lib/class-subjects-server";

export function GET(request: Request) {
  return getClassSubjects(request);
}

export function POST(request: Request) {
  return assignClassSubjects(request);
}
