import {
  getStudentHomeworkSubmission,
  submitStudentHomework,
} from "@/lib/student-homework-server";

type RouteContext = {
  params: Promise<{ assignmentId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { assignmentId } = await context.params;
  return getStudentHomeworkSubmission(request, assignmentId);
}

export async function POST(request: Request, context: RouteContext) {
  const { assignmentId } = await context.params;
  return submitStudentHomework(request, assignmentId);
}
