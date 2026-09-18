"use client";

import { useState } from "react";
import { formatLongDate, timeRemaining } from "@/lib/dates";

export type DashboardLetter = {
  id: string; subject: string | null; body: string; recipient_email: string;
  created_at: string; deliver_at: string; status: "pending_verification" | "scheduled" | "processing" | "delivered" | "failed" | "cancelled";
  delivered_at: string | null; last_error: string | null;
};

const labels = { traveling: ["pending_verification", "scheduled", "processing"], delivered: ["delivered"], cancelled: ["cancelled"], failed: ["failed"] } as const;

export function DashboardLetters({ initialLetters }: { initialLetters: DashboardLetter[] }) {
  const [letters, setLetters] = useState(initialLetters);
  const [active, setActive] = useState<keyof typeof labels>("traveling");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const visible = letters.filter((letter) => (labels[active] as readonly string[]).includes(letter.status));

  async function mutate(letter: DashboardLetter, payload: object) {
    setBusy(letter.id); setError("");
    try {
      const response = await fetch(`/api/letters/${letter.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Change failed.");
      setLetters((current) => current.map((item) => item.id === letter.id ? { ...item, ...data.letter } : item));
    } catch (e) { setError(e instanceof Error ? e.message : "Change failed."); }
    finally { setBusy(null); }
  }

  return <>
    <div className="preset-grid" style={{ marginTop: 42 }}>{(Object.keys(labels) as (keyof typeof labels)[]).map((name) => <button key={name} className={`preset ${active === name ? "active" : ""}`} onClick={() => setActive(name)}>{name[0].toUpperCase()+name.slice(1)} · {letters.filter((l) => (labels[name] as readonly string[]).includes(l.status)).length}</button>)}</div>
    {error && <div className="form-error" role="alert" style={{ marginTop: 20 }}>{error}</div>}
    <div className="list">
      {!visible.length && <div className="empty">No {active} letters here.</div>}
      {visible.map((letter) => <article className="list-card" key={letter.id}>
        <div><div className="status">{letter.status.replace("_", " ")}</div><h3>{letter.subject || "An untitled letter"}</h3><div className="meta"><span>Written {formatLongDate(letter.created_at)}</span><span>Arriving {formatLongDate(letter.deliver_at)}</span>{letter.status === "scheduled" && <span>{timeRemaining(new Date(), new Date(letter.deliver_at))} to go</span>}</div>
          {letter.status === "delivered" && <div className="prose-letter">{letter.body}</div>}
          {letter.status === "failed" && <p className="form-error" style={{ marginTop: 16 }}>Delivery exhausted its retries. Your letter is still safely stored.</p>}
        </div>
        {!["delivered","cancelled","failed"].includes(letter.status) && <div style={{ display:"grid", alignContent:"start", gap:9 }}>
          <button className="button-link secondary" disabled={busy === letter.id} onClick={() => { const value = window.prompt("New delivery date (YYYY-MM-DD)", letter.deliver_at.slice(0,10)); if (value) mutate(letter, { action:"reschedule", deliverAt:new Date(`${value}T12:00:00`).toISOString() }); }}>Change date</button>
          <button className="button-link secondary" disabled={busy === letter.id} onClick={() => { const value = window.prompt("New recipient email", letter.recipient_email); if (value) mutate(letter, { action:"recipient", recipientEmail:value }); }}>Change email</button>
          <button className="text-button" disabled={busy === letter.id} onClick={() => { if (window.confirm("Cancel this letter permanently? It will not be delivered.")) mutate(letter, { action:"cancel" }); }}>Cancel letter</button>
        </div>}
      </article>)}
    </div>
  </>;
}
