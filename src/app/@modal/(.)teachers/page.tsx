import ModalFrame from "@/components/ModalFrame";
import TeachersWorkspacePage from "@/app/teachers/TeachersWorkspacePage";

export const instant = false;

export default function InterceptedTeachersPage() {
  return (
    <ModalFrame>
      <TeachersWorkspacePage />
    </ModalFrame>
  );
}
