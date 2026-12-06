import {
  createTimetableEntry,
  listTimetable,
} from "@/lib/timetable-server";

export function GET(request: Request) {
  return listTimetable(request);
}

export function POST(request: Request) {
  return createTimetableEntry(request);
}
