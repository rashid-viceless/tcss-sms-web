import {
  createDailyDiary,
  listDailyDiary,
} from "@/lib/daily-diary-server";

export function GET(request: Request) {
  return listDailyDiary(request);
}

export function POST(request: Request) {
  return createDailyDiary(request);
}
