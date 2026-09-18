import { NextRequest, NextResponse } from "next/server";
import { getSiteAccessConfig, siteAccess, verifySiteAccessToken } from "@/lib/site-access";

const PUBLIC_PATHS = new Set(["/unlock", "/api/unlock", "/api/cron/heartbeat"]);

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const { password, secret } = getSiteAccessConfig();
  if (!password || !secret) {
    return new NextResponse("Private access is not configured.", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const unlocked = await verifySiteAccessToken(request.cookies.get(siteAccess.cookieName)?.value, secret);
  if (unlocked) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Site password required." }, { status: 401 });
  }

  const destination = request.nextUrl.clone();
  destination.pathname = "/unlock";
  destination.search = "";
  return NextResponse.redirect(destination);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)"]
};
