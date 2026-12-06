import { listHomeworkSubmissions } from "@/lib/student-homework-server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return listHomeworkSubmissions(request, id);
}
