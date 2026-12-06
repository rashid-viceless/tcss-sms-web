import {
  createResultCardTemplate,
  listResultCardTemplates,
} from "@/lib/result-card-templates-server";

export function GET() {
  return listResultCardTemplates();
}

export function POST(request: Request) {
  return createResultCardTemplate(request);
}
