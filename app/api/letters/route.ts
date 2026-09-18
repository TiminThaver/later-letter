import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { createLetterSchema } from "@/lib/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { createOpaqueToken, hashRateLimitKey, hashToken, redactError } from "@/lib/security";
import { sendVerificationEmail } from "@/lib/email";
import { log, logError } from "@/lib/logger";
import { config } from "@/lib/config";
import { hasSiteAccess } from "@/lib/site-access-server";

export async function POST(request: Request) {
  let letterId: string | null = null;
  try {
    if (!await hasSiteAccess()) return NextResponse.json({ error: "Site password required." }, { status: 401 });
    const parsed = createLetterSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check your letter details." }, { status: 400 });

    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const db = createAdminClient();
    const { data: allowed, error: rateError } = await db.rpc("consume_rate_limit", {
      p_key_hash: hashRateLimitKey(`create:${ip}`), p_limit: 8, p_window_seconds: 3600
    });
    if (rateError) throw rateError;
    if (!allowed) return NextResponse.json({ error: "Too many letters were submitted from this connection. Please try again later." }, { status: 429 });

    const userClient = await createUserClient();
    const { data: { user } } = await userClient.auth.getUser();
    const input = parsed.data;
    const deliverAt = new Date(input.deliverAt);
    if (process.env.NODE_ENV === "production" && deliverAt.getTime() < Date.now() + 24 * 60 * 60_000) {
      return NextResponse.json({ error: "Production letters must be scheduled at least one day ahead." }, { status: 400 });
    }
    if (!config.testMode && process.env.NODE_ENV !== "production" && deliverAt.getTime() < Date.now() + 60_000) {
      return NextResponse.json({ error: "Delivery must be at least one minute ahead." }, { status: 400 });
    }

    const token = createOpaqueToken();
    const tokenHash = hashToken(token);
    const userOwnsEmail = user?.email?.toLowerCase() === input.recipientEmail;
    const { data: letter, error: letterError } = await db.from("letters").insert({
      user_id: userOwnsEmail ? user!.id : null,
      recipient_email: input.recipientEmail,
      subject: input.subject || null,
      body: input.body,
      visibility: "private",
      timezone: input.timezone,
      deliver_at: deliverAt.toISOString(),
      status: "pending_verification"
    }).select("id").single();
    if (letterError) throw letterError;
    letterId = letter.id;

    const { error: verificationError } = await db.from("letter_verifications").insert({
      letter_id: letter.id,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString()
    });
    if (verificationError) throw verificationError;

    await sendVerificationEmail({ recipient: input.recipientEmail, token, deliverAt, letterId: letter.id });
    await db.from("letter_audit_log").insert({ letter_id: letter.id, actor_user_id: userOwnsEmail ? user!.id : null, action: "created", metadata: { visibility: "private" } });
    log("letter_created", { letterId: letter.id, visibility: "private", hasOwner: userOwnsEmail });
    log("verification_sent", { letterId: letter.id });
    return NextResponse.json({ ok: true, letterId: letter.id }, { status: 201 });
  } catch (error) {
    if (letterId) await createAdminClient().from("letters").delete().eq("id", letterId);
    logError("letter_creation_failed", { letterId, error: redactError(error) });
    return NextResponse.json({ error: "We could not seal this letter just now. Your draft is still safe on this device." }, { status: 500 });
  }
}
