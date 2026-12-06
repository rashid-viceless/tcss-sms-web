import {
  createAcademicMaster,
  deleteSubject,
  listAcademicMaster,
  updateAcademicMaster,
} from "@/lib/academic-masters-server";

export function GET() {
  return listAcademicMaster("subjects");
}

export function POST(request: Request) {
  return createAcademicMaster("subjects", request);
}

export function PATCH(request: Request) {
  return updateAcademicMaster("subjects", request);
}

export function DELETE(request: Request) {
  return deleteSubject(request);
}
