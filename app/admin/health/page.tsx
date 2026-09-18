import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "System health", robots: { index:false, follow:false } };
export const dynamic = "force-dynamic";

function healthWindow() {
  const now = new Date();
  return { now: now.toISOString(), yesterday: new Date(now.getTime() - 86_400_000).toISOString() };
}

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  if (!config.adminHealthSecret || (await searchParams).key !== config.adminHealthSecret) notFound();
  const db = createAdminClient();
  const window = healthWindow();
  const [scheduled, due, failed, delivered, cron, heartbeat] = await Promise.all([
    db.from("letters").select("id", { count:"exact", head:true }).eq("status","scheduled"),
    db.from("letters").select("id", { count:"exact", head:true }).eq("status","scheduled").lte("deliver_at", window.now),
    db.from("letters").select("id", { count:"exact", head:true }).eq("status","failed"),
    db.from("letters").select("id", { count:"exact", head:true }).eq("status","delivered").gte("delivered_at", window.yesterday),
    db.from("cron_runs").select("started_at,finished_at,claimed_count,delivered_count,failed_count,error").order("started_at", { ascending:false }).limit(1).maybeSingle(),
    db.from("heartbeat_state").select("last_seen_at,beat_count").eq("id",true).maybeSingle()
  ]);
  const stats = [
    ["Scheduled letters", scheduled.count ?? 0], ["Letters due", due.count ?? 0], ["Failed deliveries", failed.count ?? 0], ["Delivered in 24h", delivered.count ?? 0]
  ];
  return <main className="page shell"><div className="eyebrow">Protected operations view</div><h1 className="page-title">System health.</h1><div className="preset-grid" style={{ marginTop:40 }}>{stats.map(([label,value]) => <div className="delivery-card" style={{ margin:0, padding:22 }} key={label}><div className="status">{label}</div><div className="serif" style={{ fontSize:42, marginTop:9 }}>{value}</div></div>)}</div><div className="list"><div className="list-card"><div><h3>Most recent delivery run</h3><pre style={{ whiteSpace:"pre-wrap" }}>{JSON.stringify(cron.data ?? null, null, 2)}</pre></div></div><div className="list-card"><div><h3>External keep-alive</h3><p className="meta">Last database touch: {heartbeat.data?.last_seen_at ?? "Not run yet"} · {heartbeat.data?.beat_count ?? 0} total beats</p></div></div></div></main>;
}
