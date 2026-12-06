
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import StudentsList from "./StudentsList";

export default async function StudentsWorkspacePage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || !profile.is_active) {
    redirect("/login");
  }

  const { data: canViewStudents, error: permissionError } =
    await supabase.rpc("has_permission", {
      p_module_name: "students",
      p_permission_name: "view",
    });

  if (permissionError || canViewStudents !== true) {
    console.error("Students page access denied:", permissionError);
    redirect("/");
  }

  return <StudentsList />;
}
