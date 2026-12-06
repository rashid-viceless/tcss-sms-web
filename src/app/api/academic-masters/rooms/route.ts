import {
  createAcademicMaster,
  listAcademicMaster,
  updateAcademicMaster,
} from "@/lib/academic-masters-server";

export function GET() {
  return listAcademicMaster("rooms");
}

export function POST(request: Request) {
  return createAcademicMaster("rooms", request);
}

export function PATCH(request: Request) {
  return updateAcademicMaster("rooms", request);
}
