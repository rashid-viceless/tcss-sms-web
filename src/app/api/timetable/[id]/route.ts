import {
  removeTimetableEntry,
  updateTimetableEntry,
} from "@/lib/timetable-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return updateTimetableEntry(request, id);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return removeTimetableEntry(request, id);
}
