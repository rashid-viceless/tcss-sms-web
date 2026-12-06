
import { Suspense } from "react";
import ModalFrame from "@/components/ModalFrame";
import StudentsWorkspacePage from "@/app/students/StudentsWorkspacePage";

export const instant = false;

export default function InterceptedStudentsPage() {
  return (
    <ModalFrame
      title="Student Management workspace"
      keepDashboardShell
    >
      <Suspense
        fallback={
          <div className="flex min-h-[400px] items-center justify-center">
            <div className="text-center">
              <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-700" />
              <p className="text-sm font-medium text-slate-600">
                Loading Student Management...
              </p>
            </div>
          </div>
        }
      >
        <StudentsWorkspacePage />
      </Suspense>
    </ModalFrame>
  );
}
