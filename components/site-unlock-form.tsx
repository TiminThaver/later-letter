"use client";

import { useState } from "react";
import { LockKeyhole } from "lucide-react";

export function SiteUnlockForm() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "That password did not work.");
      window.location.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That password did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={unlock} className="unlock-form">
      <div className="confirmation-icon"><LockKeyhole size={32} /></div>
      <div className="eyebrow">Private space</div>
      <h1>Letters stay<br />behind this door.</h1>
      <p>Enter the private site password to continue.</p>
      <div className="field unlock-field">
        <label htmlFor="site-password">Site password</label>
        <input
          className="input"
          id="site-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          autoFocus
        />
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="send-button" type="submit" disabled={busy}>
        {busy ? "Unlocking…" : "Unlock Later Letter"}
      </button>
    </form>
  );
}
