import {
  createTeacherSubject,
  listTeacherSubjects,
} from "@/lib/teacher-subjects-server";

export function GET(request: Request) {
  return listTeacherSubjects(request);
}

export function POST(request: Request) {
  return createTeacherSubject(request);
}
