import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import EmailPasswordManagement from "./EmailPasswordManagement";

export const instant = false;

export default async function EmailPasswordManagementPage() {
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

  if (profileError || profile?.is_active !== true) redirect("/");

  const { data: isSuperAdmin, error: roleError } =
    await supabase.rpc("is_super_admin");

  if (roleError || isSuperAdmin !== true) redirect("/");

  return <EmailPasswordManagement />;
}
