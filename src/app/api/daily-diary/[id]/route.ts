import { updateDailyDiary } from "@/lib/daily-diary-server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  return updateDailyDiary(request, id);
}
