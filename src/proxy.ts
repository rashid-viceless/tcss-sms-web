import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  // API routes handle their own authentication.
  if (pathname.startsWith("/api/")) {
    return supabaseResponse;
  }

  // Public authentication pages.
  const publicAuthPages = [
    "/login",
    "/forgot-password",
    "/set-password",
  ];

  const isPublicAuthPage = publicAuthPages.includes(pathname);

  const isLoginPage = pathname === "/login";
  const isTeacherRegistrationPage = pathname === "/teachers";

  // Allow unauthenticated users to access public authentication pages.
  if (!user && !isPublicAuthPage) {
    const redirectUrl = request.nextUrl.clone();

    redirectUrl.pathname = "/login";
    redirectUrl.search = "";

    return NextResponse.redirect(redirectUrl);
  }

  // Redirect authenticated users away from login.
  if (user && isLoginPage) {
    const redirectUrl = request.nextUrl.clone();

    redirectUrl.pathname = "/";
    redirectUrl.search = "";

    return NextResponse.redirect(redirectUrl);
  }

  // Restrict Teacher Registration to Super Admin.
  if (user && isTeacherRegistrationPage) {
    const {
      data: isSuperAdmin,
      error: roleError,
    } = await supabase.rpc("is_super_admin");

    if (roleError || isSuperAdmin !== true) {
      const redirectUrl = request.nextUrl.clone();

      redirectUrl.pathname = "/";
      redirectUrl.search = "";

      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ttf)$).*)",
  ],
};