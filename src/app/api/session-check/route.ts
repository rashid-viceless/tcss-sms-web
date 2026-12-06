import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const cookieStore = await cookies();

    const cookieNames = cookieStore
      .getAll()
      .map((cookie) => cookie.name);

    const supabase = await createClient();

    const { data, error } = await supabase.auth.getUser();

    return NextResponse.json({
      cookieNames,
      userFound: Boolean(data.user),
      user: data.user
        ? {
            id: data.user.id,
            email: data.user.email,
            emailConfirmed: Boolean(data.user.email_confirmed_at),
          }
        : null,
      authError: error
        ? {
            name: error.name,
            status: error.status,
            message: error.message,
          }
        : null,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown server error",
      },
      { status: 500 }
    );
  }
}