import { removeClassSubject } from "@/lib/class-subjects-server";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return removeClassSubject(request, id);
}
