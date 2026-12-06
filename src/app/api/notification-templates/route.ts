import {
  createNotificationTemplate,
  listNotificationTemplates,
} from "@/lib/notification-templates-server";

export function GET(request: Request) {
  return listNotificationTemplates(request);
}

export function POST(request: Request) {
  return createNotificationTemplate(request);
}
