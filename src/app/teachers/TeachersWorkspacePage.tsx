import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import TeachersList from "./TeachersList";

export default async function TeachersWorkspacePage() {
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

  const { data: isSuperAdmin, error: adminCheckError } =
    await supabase.rpc("is_super_admin");

  if (adminCheckError || isSuperAdmin !== true) {
    console.error("Teachers page access denied:", adminCheckError);
    redirect("/");
  }

  return <TeachersList />;
}
