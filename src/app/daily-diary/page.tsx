import { Suspense } from "react";
import DailyDiaryWorkspace from "./DailyDiaryWorkspace";

export default function DailyDiaryPage() {
  return (
    <Suspense
      fallback={
        <main
          className="min-h-screen bg-[#F4F6FA] px-4 py-6 sm:px-7 lg:px-10"
          aria-label="Loading Daily Diary"
        >
          <div className="mx-auto max-w-[1500px] animate-pulse space-y-6">
            <div className="h-10 w-72 rounded-xl bg-slate-200" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-28 rounded-2xl bg-white" />
              ))}
            </div>
            <div className="h-96 rounded-2xl bg-white" />
          </div>
        </main>
      }
    >
      <DailyDiaryWorkspace />
    </Suspense>
  );
}
