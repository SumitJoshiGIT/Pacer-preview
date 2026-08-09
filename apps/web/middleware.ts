import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Edge-safe presence check only — it reads the cookie shape, it does not
// verify a JWT or hit the DB. This is a UX-level redirect so signed-out
// visitors never see the dashboard shell; JwtAuthGuard on apps/api remains
// the actual security boundary for every business route.
export function middleware(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
