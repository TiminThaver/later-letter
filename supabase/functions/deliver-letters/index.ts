import { createClient } from "https://esm.sh/@supabase/supabase-js@2.116.0";

type Letter = {
  id: string;
  recipient_email: string;
  subject: string | null;
  body: string;
  created_at: string;
  deliver_at: string;
  email_verified_at: string;
  attempt_count: number;
};

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
})[char]!);

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(value));
}

function duration(from: string, to: string) {
  const days = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000));
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  if (years) return `${years} ${years === 1 ? "year" : "years"}${months ? ` and ${months} ${months === 1 ? "month" : "months"}` : ""}`;
  if (months) return `${months} ${months === 1 ? "month" : "months"}`;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function render(letter: Letter) {
  const subject = letter.subject ? `<p style="color:#6e675d;font-style:italic">Re: ${escapeHtml(letter.subject)}</p>` : "";
  const content = escapeHtml(letter.body).replace(/\n/g, "<br>");
  const html = `<!doctype html><html><body style="margin:0;background:#f3efe6;color:#292722;font-family:Georgia,serif"><div style="display:none;max-height:0;overflow:hidden">A private note from your past is here.</div><table role="presentation" width="100%"><tr><td style="padding:36px 18px"><table role="presentation" width="100%" style="max-width:620px;margin:auto;background:#fffdf8;border:1px solid #d9d1c2"><tr><td style="padding:48px 42px"><p style="color:#9a4d37;font:700 11px Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase">Written ${formatDate(letter.created_at)}</p><h1 style="font-size:36px;font-weight:400;margin:12px 0 8px">A letter from your past</h1><p style="color:#777065;font:14px Arial,sans-serif;margin:0 0 32px">It travelled ${duration(letter.created_at, letter.deliver_at)} to reach you.</p>${subject}<div style="font-size:18px;line-height:1.8">${content}</div><p style="margin-top:42px;padding-top:18px;border-top:1px solid #e1dacd;color:#777065;font:12px/1.6 Arial,sans-serif">Later Letter · Written by your past self</p></td></tr></table></td></tr></table></body></html>`;
  const text = `A letter from your past\nWritten ${formatDate(letter.created_at)}\nIt travelled ${duration(letter.created_at, letter.deliver_at)} to reach you.\n\n${letter.subject ? `Re: ${letter.subject}\n\n` : ""}${letter.body}\n\n— Written by your past self.`;
  return { html, text };
}

async function equalSecrets(left: string, right: string) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right))
  ]);
  const av = new Uint8Array(a), bv = new Uint8Array(b);
  let difference = av.length ^ bv.length;
  for (let i = 0; i < Math.max(av.length, bv.length); i++) difference |= (av[i] ?? 0) ^ (bv[i] ?? 0);
  return difference === 0;
}

Deno.serve(async (request) => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const expectedCronSecret = Deno.env.get("DELIVERY_CRON_SECRET");
  const suppliedCronSecret = request.headers.get("x-cron-secret") ?? "";
  if (!expectedCronSecret || !(await equalSecrets(suppliedCronSecret, expectedCronSecret))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
  const serviceKey = secretKeys.default;
  if (!serviceKey) return Response.json({ error: "SUPABASE_SECRET_KEYS.default is not configured" }, { status: 500 });
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM_EMAIL") ?? "Later Letter <letters@example.com>";
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: run, error: runError } = await db.from("cron_runs").insert({}).select("id").single();
  if (runError) return Response.json({ error: "Could not start delivery run" }, { status: 500 });

  let claimed = 0, delivered = 0, failed = 0;
  try {
    const { data, error } = await db.rpc("claim_due_letters", { p_limit: 25 });
    if (error) throw error;
    const letters = (data ?? []) as Letter[];
    claimed = letters.length;

    for (const letter of letters) {
      console.log(JSON.stringify({ event: "letter_claimed", letterId: letter.id, attempt: letter.attempt_count + 1 }));
      let providerAccepted = false;
      try {
        if (!resendKey) throw new Error("RESEND_API_KEY is not configured in Edge Function secrets");
        const email = render(letter);
        console.log(JSON.stringify({ event: "delivery_attempted", letterId: letter.id, attempt: letter.attempt_count + 1 }));
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${resendKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `later-letter/${letter.id}/${Date.parse(letter.deliver_at)}/${Date.parse(letter.email_verified_at)}`
          },
          body: JSON.stringify({ from, to: [letter.recipient_email], subject: "A letter from your past", html: email.html, text: email.text })
        });
        const result = await response.json();
        if (!response.ok || !result.id) throw new Error(`Resend ${response.status}: ${result.message ?? "unknown provider error"}`);
        providerAccepted = true;
        const { data: completed, error: completeError } = await db.rpc("complete_letter_delivery", { p_letter_id: letter.id, p_provider_message_id: result.id });
        if (completeError || !completed) throw completeError ?? new Error("Delivery completion was not recorded");
        delivered++;
        console.log(JSON.stringify({ event: "delivery_succeeded", letterId: letter.id, providerMessageId: result.id }));
      } catch (cause) {
        failed++;
        const message = cause instanceof Error ? cause.message.slice(0, 1000) : "Unknown delivery error";
        if (providerAccepted) {
          // Keep the row leased. Stale-claim recovery retries with the same Resend idempotency key,
          // preventing a second message when email succeeded but the completion write failed.
          console.error(JSON.stringify({ event: "delivery_finalization_failed", letterId: letter.id, error: message }));
        } else {
          await db.rpc("fail_letter_delivery", { p_letter_id: letter.id, p_error: message });
          console.error(JSON.stringify({ event: "delivery_failed", letterId: letter.id, error: message }));
        }
      }
    }
    await db.from("cron_runs").update({ finished_at: new Date().toISOString(), claimed_count: claimed, delivered_count: delivered, failed_count: failed }).eq("id", run.id);
    return Response.json({ ok: true, claimed, delivered, failed });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message.slice(0, 1000) : "Unknown worker error";
    await db.from("cron_runs").update({ finished_at: new Date().toISOString(), claimed_count: claimed, delivered_count: delivered, failed_count: failed, error: message }).eq("id", run.id);
    console.error(JSON.stringify({ event: "delivery_worker_failed", runId: run.id, error: message }));
    return Response.json({ error: "Delivery run failed" }, { status: 500 });
  }
});
