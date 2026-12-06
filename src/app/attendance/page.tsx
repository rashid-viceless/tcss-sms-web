import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import AttendanceWorkspace from "./AttendanceWorkspace";

export default async function AttendancePage() {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.is_active) redirect("/login");

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Attendance page role lookup error:", roleError);
    redirect("/");
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });

  return (
    <AttendanceWorkspace
      canManageAttendance={roles.some(
        (role) => role === "SUPER_ADMIN" || role === "PRINCIPAL"
      )}
    />
  );
}
