import { NextResponse, type NextRequest } from "next/server";

const protectedPrefixes = ["/dashboard", "/documents", "/chat", "/settings"];

export function middleware(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get("vl_session")?.value);
  const { pathname } = request.nextUrl;
  const isProtected = protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isAuthPage = pathname === "/login" || pathname === "/register";

  if (isProtected && !hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (isAuthPage && hasSession) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/documents/:path*", "/chat/:path*", "/settings/:path*", "/login", "/register"],
};
