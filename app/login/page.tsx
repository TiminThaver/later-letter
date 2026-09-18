import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const hasError = (await searchParams).error === "auth";
  return <main className="page shell"><section className="confirmation" style={{ marginTop: 10 }}><div className="eyebrow">No password needed</div><h1>Find your letters.</h1><p>We’ll email you a secure sign-in link. Letters sent to this verified address will be safely attached to your account.</p>{hasError && <div className="form-error" role="alert">That sign-in link could not be completed. It may have expired; request a fresh one below.</div>}<LoginForm /></section></main>;
}
