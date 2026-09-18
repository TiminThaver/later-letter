import { cookies } from "next/headers";
import { getSiteAccessConfig, siteAccess, verifySiteAccessToken } from "@/lib/site-access";

export async function hasSiteAccess() {
  const { secret } = getSiteAccessConfig();
  if (!secret) return false;
  const cookieStore = await cookies();
  return verifySiteAccessToken(cookieStore.get(siteAccess.cookieName)?.value, secret);
}
