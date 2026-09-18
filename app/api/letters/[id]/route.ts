import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { manageLetterSchema } from "@/lib/validation";
import { createOpaqueToken, hashToken, redactError } from "@/lib/security";
import { sendVerificationEmail } from "@/lib/email";
import { log, logError } from "@/lib/logger";
import { hasSiteAccess } from "@/lib/site-access-server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!await hasSiteAccess()) return NextResponse.json({ error: "Site password required." }, { status: 401 });
    const input = manageLetterSchema.safeParse(await request.json());
    if (!input.success) return NextResponse.json({ error: input.error.issues[0]?.message ?? "Invalid change." }, { status: 400 });
    const { id } = await params;
    const userClient = await createUserClient();
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const db = createAdminClient();
    const { data: letter } = await db.from("letters").select("id,status,deliver_at").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (!letter) return NextResponse.json({ error: "Letter not found." }, { status: 404 });

    if (input.data.action === "cancel") {
      if (["delivered", "cancelled", "processing"].includes(letter.status)) return NextResponse.json({ error: "This letter can no longer be cancelled." }, { status: 409 });
    } else if (input.data.action === "reschedule") {
      if (["delivered", "cancelled", "processing"].includes(letter.status)) return NextResponse.json({ error: "This letter cannot be rescheduled now." }, { status: 409 });
      const date = new Date(input.data.deliverAt);
      if (date.getTime() <= Date.now() + 60_000) return NextResponse.json({ error: "Choose a future date." }, { status: 400 });
    } else if (input.data.action === "recipient") {
      if (["delivered", "cancelled", "processing"].includes(letter.status)) return NextResponse.json({ error: "The recipient can no longer be changed." }, { status: 409 });
    }

    if (input.data.action === "recipient") {
      const token = createOpaqueToken();
      const { data: deliveryDate, error: changeError } = await db.rpc("prepare_recipient_change", {
        p_letter_id: id,
        p_user_id: user.id,
        p_recipient_email: input.data.recipientEmail,
        p_token_hash: hashToken(token),
        p_expires_at: new Date(Date.now() + 86_400_000).toISOString()
      });
      if (changeError) throw changeError;
      if (!deliveryDate) return NextResponse.json({ error: "The recipient can no longer be changed." }, { status: 409 });
      await sendVerificationEmail({ recipient: input.data.recipientEmail, token, deliverAt: new Date(deliveryDate), letterId: id });
      log("verification_sent", { letterId: id, reason: "recipient_changed" });
    } else {
      const { data: changed, error: changeError } = await db.rpc("manage_owned_letter", {
        p_letter_id: id,
        p_user_id: user.id,
        p_action: input.data.action,
        p_deliver_at: input.data.action === "reschedule" ? input.data.deliverAt : null,
        p_visibility: null
      });
      if (changeError) throw changeError;
      if (!changed) return NextResponse.json({ error: "This letter can no longer be changed." }, { status: 409 });
    }

    const { data: updated, error } = await db.from("letters").select("id,recipient_email,visibility,deliver_at,status,delivered_at,last_error").eq("id", id).eq("user_id", user.id).single();
    if (error) throw error;
    const events = { cancel: "letter_cancelled", reschedule: "letter_rescheduled", recipient: "letter_recipient_changed" } as const;
    log(events[input.data.action], { letterId: id, userId: user.id });
    return NextResponse.json({ letter: updated });
  } catch (error) {
    logError("letter_mutation_failed", { error: redactError(error) });
    return NextResponse.json({ error: "We couldn’t save that change." }, { status: 500 });
  }
}
