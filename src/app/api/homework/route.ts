
import {
  createHomework,
  listHomework,
} from "@/lib/homework-server";

export function GET(request: Request) {
  return listHomework(request);
}

export function POST(request: Request) {
  return createHomework(request);
}
