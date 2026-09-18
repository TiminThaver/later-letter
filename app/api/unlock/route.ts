import { NextResponse } from "next/server";
import { createSiteAccessToken, getSiteAccessConfig, siteAccess, verifySitePassword } from "@/lib/site-access";

export async function POST(request: Request) {
  const { password: expectedPassword, secret } = getSiteAccessConfig();
  if (!expectedPassword || !secret) {
    return NextResponse.json({ error: "Private access is not configured yet." }, { status: 503 });
  }

  const body = await request.json().catch(() => null) as { password?: unknown } | null;
  const candidate = typeof body?.password === "string" ? body.password : "";
  const matches = await verifySitePassword(candidate, expectedPassword);
  if (!matches) {
    await new Promise((resolve) => setTimeout(resolve, 650));
    return NextResponse.json({ error: "That password did not work." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(siteAccess.cookieName, await createSiteAccessToken(secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: siteAccess.maxAge
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(siteAccess.cookieName, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
