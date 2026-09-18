import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Check, Clock3, X } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashRateLimitKey, hashToken } from "@/lib/security";
import { formatLongDate } from "@/lib/dates";
import { log } from "@/lib/logger";

export const metadata: Metadata = { title: "Confirm your letter", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Result = { result: "verified" | "already_verified" | "expired" | "invalid"; deliver_at?: string };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token;
  let result: Result = { result: "invalid" };
  if (token && token.length <= 200) {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const db = createAdminClient();
    const { data: allowed } = await db.rpc("consume_rate_limit", { p_key_hash: hashRateLimitKey(`verify:${ip}`), p_limit: 30, p_window_seconds: 3600 });
    if (allowed) {
      const { data } = await db.rpc("verify_letter_token", { p_token_hash: hashToken(token) });
      result = (Array.isArray(data) ? data[0] : data) ?? result;
      if (result.result === "verified") log("letter_verified", { deliverAt: result.deliver_at });
    }
  }

  const success = result.result === "verified" || result.result === "already_verified";
  const alreadyVerified = result.result === "already_verified";
  return <main className="page shell"><section className="confirmation" style={{ marginTop: 15 }}>
    <div className="confirmation-icon" style={success ? undefined : { background: "#f3ddd5", color: "#8a3827" }}>
      {success ? <Check size={34} /> : result.result === "expired" ? <Clock3 size={34} /> : <X size={34} />}
    </div>
    <div className="eyebrow">{alreadyVerified ? "Already confirmed" : success ? "The seal is set" : "This link cannot be used"}</div>
    <h1>{alreadyVerified ? "This letter is already on its way." : success ? "Your letter is traveling through time." : result.result === "expired" ? "This confirmation has expired." : "We couldn’t confirm this letter."}</h1>
    <p>{success ? <>It is safely scheduled{result.deliver_at ? <> to arrive on <strong>{formatLongDate(result.deliver_at)}</strong></> : ""}. You can close this page and let time do the rest.</> : result.result === "expired" ? "For your privacy, confirmation links work for 24 hours. Return home to write a replacement letter." : "The link may have already been replaced or copied incorrectly."}</p>
    <Link className="button-link" href={success ? "/dashboard" : "/"}>{success ? "See my letters" : "Write a new letter"}</Link>
  </section></main>;
}
