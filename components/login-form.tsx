"use client";

import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy("email"); setMessage("");
    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard` } });
      if (error) throw error;
      setMessage("Check your inbox for a secure sign-in link.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Sign-in failed."); }
    finally { setBusy(null); }
  }
  async function signInWithGoogle() {
    setBusy("google"); setMessage("");
    try {
      const { error } = await createBrowserSupabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/dashboard` }
      });
      if (error) throw error;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in failed.");
      setBusy(null);
    }
  }
  return <form onSubmit={submit} style={{ maxWidth: 440, margin: "28px auto 0" }}>
    <div className="field" style={{ textAlign: "left" }}><label htmlFor="login-email">Email address</label><input className="input" id="login-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
    {message && <p role="status" aria-live="polite">{message}</p>}
    <button className="send-button" style={{ marginTop: 14 }} disabled={!!busy}>{busy === "email" ? "Sending…" : "Email me a sign-in link"}</button>
    <div className="meta" style={{ justifyContent: "center", margin: "18px 0" }}>or</div>
    <button className="button-link secondary" style={{ width: "100%" }} type="button" disabled={!!busy} onClick={signInWithGoogle}>{busy === "google" ? "Opening Google…" : "Continue with Google"}</button>
  </form>;
}
