import { Suspense } from "react";
import TeacherLeaveWorkspace from "./TeacherLeaveWorkspace";

export default function TeacherLeavePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <div className="text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            <p className="mt-4 text-sm text-slate-500">
              Loading Teacher Leave Management...
            </p>
          </div>
        </div>
      }
    >
      <TeacherLeaveWorkspace />
    </Suspense>
  );
}