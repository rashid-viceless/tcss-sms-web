import {
  createAcademicMaster,
  listAcademicMaster,
  updateAcademicMaster,
} from "@/lib/academic-masters-server";

export function GET() {
  return listAcademicMaster("periods");
}

export function POST(request: Request) {
  return createAcademicMaster("periods", request);
}

export function PATCH(request: Request) {
  return updateAcademicMaster("periods", request);
}
