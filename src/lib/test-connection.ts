
import { supabase } from "./supabase";

export async function testSupabaseConnection() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    console.error("Supabase Error:", error.message);
    return;
  }

  console.log("Supabase Connected Successfully!");
  console.log("Current Session:", data.session);
}
