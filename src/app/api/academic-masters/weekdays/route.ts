import {
  createAcademicMaster,
  listAcademicMaster,
  updateAcademicMaster,
} from "@/lib/academic-masters-server";

export function GET() {
  return listAcademicMaster("weekdays");
}

export function POST(request: Request) {
  return createAcademicMaster("weekdays", request);
}

export function PATCH(request: Request) {
  return updateAcademicMaster("weekdays", request);
}
