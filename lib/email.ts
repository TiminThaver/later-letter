import "server-only";
import { Resend } from "resend";
import { config } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatLongDate, timeTravelled } from "@/lib/dates";
import { log } from "@/lib/logger";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]!);
}

function shell(content: string) {
  return `<!doctype html><html><body style="margin:0;background:#f3efe6;color:#292722;font-family:Georgia,serif"><div style="display:none;max-height:0;overflow:hidden">A private note is waiting for you.</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:36px 18px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#fffdf8;border:1px solid #d9d1c2"><tr><td style="padding:48px 42px">${content}<p style="margin:42px 0 0;padding-top:18px;border-top:1px solid #e1dacd;color:#777065;font:12px/1.6 Arial,sans-serif">Later Letter · A quiet message across time</p></td></tr></table></td></tr></table></body></html>`;
}

async function recordDevEvent(kind: string, recipient: string, payload: Record<string, unknown>) {
  if (process.env.NODE_ENV === "production") return;
  const db = createAdminClient();
  await db.from("dev_email_events").insert({ kind, recipient, payload });
}

export async function sendVerificationEmail(input: {
  recipient: string;
  token: string;
  deliverAt: Date;
  letterId: string;
}) {
  const url = `${config.appUrl}/verify?token=${encodeURIComponent(input.token)}`;
  if (!config.resendApiKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY is required in production.");
    }
    log("verification_email_development", { letterId: input.letterId, recipientDomain: input.recipient.split("@")[1] });
    await recordDevEvent("verification", input.recipient, { url, deliverAt: input.deliverAt.toISOString(), letterId: input.letterId });
    return { id: "development-email" };
  }

  const resend = new Resend(config.resendApiKey);
  const result = await resend.emails.send({
    from: config.resendFromEmail,
    to: input.recipient,
    subject: "Confirm your letter to the future",
    html: shell(`<p style="margin:0 0 12px;color:#9a4d37;font:700 11px/1.4 Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase">One small step</p><h1 style="margin:0 0 22px;font-size:34px;font-weight:400">Confirm your letter to the future</h1><p style="font-size:17px;line-height:1.7">Your letter is set to arrive on <strong>${formatLongDate(input.deliverAt)}</strong>. Confirm this address to send it on its way.</p><p style="margin:32px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#282720;color:#fff;padding:14px 22px;text-decoration:none;font:700 14px Arial,sans-serif">Confirm my letter</a></p><p style="color:#777065;font:13px/1.6 Arial,sans-serif">This link expires in 24 hours. The contents of your private letter are not included in this email.</p>`),
    text: `Confirm your letter to the future\n\nYour letter is set to arrive on ${formatLongDate(input.deliverAt)}. Confirm it within 24 hours:\n${url}\n\nThe contents of your private letter are not included in this email.`
  });
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function renderDeliveryEmail(letter: { subject: string | null; body: string; created_at: string; deliver_at: string }) {
  const created = new Date(letter.created_at);
  const delivered = new Date(letter.deliver_at);
  const safeBody = escapeHtml(letter.body).replace(/\n/g, "<br>");
  const subjectBlock = letter.subject ? `<p style="margin:0 0 28px;color:#6e675d;font-style:italic">Re: ${escapeHtml(letter.subject)}</p>` : "";
  const html = shell(`<p style="margin:0 0 12px;color:#9a4d37;font:700 11px/1.4 Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase">Written ${formatLongDate(created)}</p><h1 style="margin:0 0 8px;font-size:36px;font-weight:400">A letter from your past</h1><p style="margin:0 0 32px;color:#777065;font:14px Arial,sans-serif">It travelled ${timeTravelled(created, delivered)} to reach you.</p>${subjectBlock}<div style="font-size:18px;line-height:1.8;white-space:normal">${safeBody}</div>`);
  const text = `A letter from your past\nWritten ${formatLongDate(created)}\nTravelled ${timeTravelled(created, delivered)}\n\n${letter.subject ? `Re: ${letter.subject}\n\n` : ""}${letter.body}\n\n— This letter was written by your past self.`;
  return { html, text };
}
