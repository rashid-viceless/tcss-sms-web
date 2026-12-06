
"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

export default function TestConnection() {
  useEffect(() => {
    async function checkConnection() {
      const { data, error } = await supabase.auth.getSession();

      if (error) {
        console.error("Supabase Error:", error.message);
        return;
      }

      console.log("Supabase Connected Successfully!");
      console.log("Session:", data.session);
    }

    checkConnection();
  }, []);

  return (
    <div className="p-10">
      <h1 className="text-xl font-bold">
        Supabase Connection Test
      </h1>
      <p>Browser Console میں نتیجہ دیکھیں۔</p>
    </div>
  );
}
