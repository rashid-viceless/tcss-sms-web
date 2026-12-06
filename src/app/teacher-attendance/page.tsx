import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  getOwnTeacherStaffId,
  getTeacherAttendanceActor,
} from "@/lib/teacher-attendance-server";
import TeacherAttendanceWorkspace from "./TeacherAttendanceWorkspace";

export default async function TeacherAttendancePage() {
  await connection();

  const { actor, error } = await getTeacherAttendanceActor();
  if (error || !actor) {
    redirect(error?.status === 401 ? "/login" : "/");
  }

  if (!actor.canManage) {
    const ownStaff = await getOwnTeacherStaffId(actor);
    if (ownStaff.error) redirect("/");
  }

  return (
    <TeacherAttendanceWorkspace canManageAttendance={actor.canManage} />
  );
}
