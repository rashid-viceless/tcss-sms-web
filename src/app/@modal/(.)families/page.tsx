import ModalFrame from "@/components/ModalFrame";
import FamilyWorkspacePage from "@/app/families/FamilyWorkspacePage";

export const instant = false;

export default function InterceptedFamiliesPage() {
  return (
    <ModalFrame title="Family Management workspace" keepDashboardShell>
      <FamilyWorkspacePage />
    </ModalFrame>
  );
}
