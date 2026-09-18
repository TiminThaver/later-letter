import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { config } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title:"Development mail", robots:{ index:false, follow:false } };
export const dynamic = "force-dynamic";
type DevEvent = { id:string; kind:string; recipient:string; payload:{ url?:string; deliverAt?:string; letterId?:string }; created_at:string };
export default async function DevMailPage() {
  if (process.env.NODE_ENV === "production" || !config.testMode) notFound();
  const { data } = await createAdminClient().from("dev_email_events").select("id,kind,recipient,payload,created_at").order("created_at", { ascending:false }).limit(100);
  const events = (data ?? []) as DevEvent[];
  return <main className="page shell"><div className="eyebrow">Local development only</div><h1 className="page-title">Generated mail.</h1><p className="page-lede">When Resend is not configured, safe event metadata and verification links appear here. Letter contents are never recorded.</p><div className="list">{!events.length && <div className="empty">No development emails yet.</div>}{events.map((event) => <div className="list-card" key={event.id}><div><div className="status">{event.kind}</div><h3>{event.recipient}</h3><div className="meta"><span>{new Date(event.created_at).toLocaleString()}</span><span>{event.payload.deliverAt}</span></div>{event.payload.url && <p><Link className="button-link" href={event.payload.url}>Open confirmation link</Link></p>}</div></div>)}</div></main>;
}
