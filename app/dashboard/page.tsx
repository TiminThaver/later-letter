import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createUserClient } from "@/lib/supabase/server";
import { DashboardLetters, type DashboardLetter } from "@/components/dashboard-letters";

export const metadata: Metadata = { title: "My letters", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createUserClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.from("letters").select("id,subject,body,recipient_email,created_at,deliver_at,status,delivered_at,last_error").order("deliver_at", { ascending: true });
  const letters = ((data ?? []) as DashboardLetter[]).map((letter) => ({
    ...letter,
    body: letter.status === "delivered" ? letter.body : ""
  }));
  return <main className="page shell">
    <div className="eyebrow">Your private archive</div><h1 className="page-title">Letters in time.</h1><p className="page-lede">Future letters stay sealed by default. Delivered letters open fully, just as your past self intended.</p>
    {error ? <div className="form-error">We couldn’t load your letters. Please refresh and try again.</div> : <DashboardLetters initialLetters={letters} />}
    <p style={{ marginTop: 35 }}><Link className="button-link" href="/#write">Write another letter</Link></p>
  </main>;
}
