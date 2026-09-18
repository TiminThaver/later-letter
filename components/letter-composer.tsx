"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, LockKeyhole, Sparkles } from "lucide-react";
import { dateForPreset, formatLongDate, parseLocalDateAtNoon, type DeliveryPreset } from "@/lib/dates";
import { createBrowserSupabase } from "@/lib/supabase/browser";

const DRAFT_KEY = "later-letter:draft:v1";
const MIN_CUSTOM_DATE = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const prompts = [
  "What does your life look like right now?",
  "What are you worried about—and what might feel smaller with time?",
  "What are you quietly working toward?",
  "What do you hope you have accomplished?",
  "What should your future self remember about today?",
  "What are you grateful for in this exact season of life?"
];

type Draft = { body: string; subject: string; email: string; preset: DeliveryPreset | "custom"; customDate: string; terms: boolean };
const initial: Draft = { body: "", subject: "", email: "", preset: "1y", customDate: "", terms: false };

export function LetterComposer({ testMode }: { testMode: boolean }) {
  const [draft, setDraft] = useState(initial);
  const [restored, setRestored] = useState(false);
  const [promptIndex, setPromptIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState<{ deliverAt: string; email: string } | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved) {
      try {
        const restoredDraft = { ...initial, ...JSON.parse(saved) };
        queueMicrotask(() => { setDraft(restoredDraft); setRestored(true); });
      } catch { localStorage.removeItem(DRAFT_KEY); }
    }
  }, []);
  useEffect(() => {
    if (draft.body || draft.subject || draft.email) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);
  useEffect(() => {
    let active = true;
    try {
      createBrowserSupabase().auth.getUser().then(({ data }) => {
        if (active && data.user?.email) {
          setDraft((current) => current.email ? current : { ...current, email: data.user!.email! });
        }
      });
    } catch {
      // The writing surface still works before local Supabase credentials are configured.
    }
    return () => { active = false; };
  }, []);

  const deliverAt = useMemo(() => {
    try {
      return draft.preset === "custom" ? (draft.customDate ? parseLocalDateAtNoon(draft.customDate) : null) : dateForPreset(new Date(), draft.preset);
    } catch { return null; }
  }, [draft.preset, draft.customDate]);
  const wordCount = draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const presets: { value: DeliveryPreset; label: string }[] = [
    ...(testMode ? [{ value: "2m" as const, label: "2 min" }, { value: "5m" as const, label: "5 min" }] : []),
    { value: "6mo", label: "6 months" }, { value: "1y", label: "1 year" }, { value: "3y", label: "3 years" }, { value: "5y", label: "5 years" }, { value: "10y", label: "10 years" }
  ];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!deliverAt) return setError("Choose a delivery date.");
    setSubmitting(true); setError("");
    try {
      const response = await fetch("/api/letters", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: draft.body, subject: draft.subject, recipientEmail: draft.email, deliverAt: deliverAt.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, visibility: "private", termsAccepted: draft.terms })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Your letter could not be sent.");
      localStorage.removeItem(DRAFT_KEY);
      setComplete({ deliverAt: deliverAt.toISOString(), email: draft.email });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Network failure. Your draft is still saved here."); }
    finally { setSubmitting(false); }
  }

  if (complete) return (
    <section className="confirmation shell" aria-live="polite">
      <div className="confirmation-icon"><Check size={34} /></div>
      <div className="eyebrow">Check your inbox</div>
      <h1>Almost ready<br />for the journey.</h1>
      <p>We sent a private confirmation link to <strong>{complete.email}</strong>. Confirm it within 24 hours, and your letter will begin travelling toward <strong>{formatLongDate(complete.deliverAt)}</strong>.</p>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        <Link className="button-link" href="/login">Keep track of this letter</Link>
        <button className="button-link secondary" onClick={() => { setDraft(initial); setComplete(null); }}>Write another</button>
      </div>
    </section>
  );

  return (
    <form className="letter-wrap shell" id="write" onSubmit={submit}>
      <div className="stamp" aria-hidden="true"><div className="stamp-inner">Postage<br />through<br />time</div></div>
      <section className="letter-paper" aria-labelledby="letter-heading">
        <div className="dateline"><span>{new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date())}</span><span className={restored ? "saved" : ""}>{restored ? "Draft restored" : "Saved on this device"}</span></div>
        <h2 className="salutation" id="letter-heading">Dear Future Me,</h2>
        <label className="sr-only" htmlFor="subject">Subject, optional</label>
        <input id="subject" className="subject-input" value={draft.subject} onChange={(e) => set("subject", e.target.value)} maxLength={160} placeholder="A subject, if you’d like" />
        <label className="sr-only" htmlFor="body">Your letter</label>
        <textarea id="body" className="letter-body" value={draft.body} onChange={(e) => set("body", e.target.value)} maxLength={50_000} required placeholder="Tell me about this moment…" />
        <div className="writer-tools"><button type="button" className="text-button" onClick={() => setPromptIndex((promptIndex ?? -1) + 1 >= prompts.length ? 0 : (promptIndex ?? -1) + 1)}><Sparkles size={14} style={{ display:"inline", marginRight:6 }} />Inspire me</button><span>{wordCount} {wordCount === 1 ? "word" : "words"}</span></div>
        {promptIndex !== null && <div className="prompt" role="status">{prompts[promptIndex]}</div>}
      </section>

      <section className="delivery-card" aria-labelledby="delivery-heading">
        <div className="section-heading"><div className="section-number">1</div><h2 id="delivery-heading">When should it find you?</h2></div>
        <div className="preset-grid">
          {presets.map((item) => <button type="button" key={item.value} className={`preset ${draft.preset === item.value ? "active" : ""}`} onClick={() => set("preset", item.value)}>{item.label}</button>)}
          <button type="button" className={`preset ${draft.preset === "custom" ? "active" : ""}`} onClick={() => set("preset", "custom")}>Custom date</button>
        </div>
        {draft.preset === "custom" && <div className="custom-date"><div className="field"><label htmlFor="custom-date">Delivery date</label><input className="input" id="custom-date" type="date" min={MIN_CUSTOM_DATE} value={draft.customDate} onChange={(e) => set("customDate", e.target.value)} /></div></div>}
        {deliverAt && <p className="date-summary">Arriving {formatLongDate(deliverAt)} · local time preserved as {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>}

        <div className="section-heading" style={{ marginTop: 44 }}><div className="section-number">2</div><h2>Where should we send this?</h2></div>
        <div className="form-grid">
          <div className="field"><label htmlFor="email">Email address</label><input className="input" id="email" type="email" autoComplete="email" required placeholder="you@example.com" value={draft.email} onChange={(e) => set("email", e.target.value)} /></div>
          <div className="field"><label>Who may read it?</label><div className="privacy-note"><LockKeyhole size={16} aria-hidden="true" /><span>Only you. Never public.</span></div></div>
        </div>
        <label className="terms"><input type="checkbox" checked={draft.terms} onChange={(e) => set("terms", e.target.checked)} required /><span>I understand that delivery depends on this address remaining active, and I accept the terms for storing and sending this private letter.</span></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="send-button" type="submit" disabled={submitting}>{submitting ? "Sealing your letter…" : "Send to the future"}</button>
        <button type="button" className="text-button" style={{ width:"100%", marginTop:14 }} onClick={() => { localStorage.removeItem(DRAFT_KEY); setDraft(initial); setRestored(false); }}>Clear this draft</button>
      </section>
    </form>
  );
}
