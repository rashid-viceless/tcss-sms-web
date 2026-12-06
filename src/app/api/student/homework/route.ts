import { listStudentHomework } from "@/lib/student-homework-server";

export function GET(request: Request) {
  return listStudentHomework(request);
}
