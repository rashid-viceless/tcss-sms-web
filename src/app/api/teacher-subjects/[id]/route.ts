import {
  removeTeacherSubject,
  updateTeacherSubject,
} from "@/lib/teacher-subjects-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return updateTeacherSubject(request, id);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return removeTeacherSubject(request, id);
}
