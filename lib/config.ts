const read = (name: string) => process.env[name]?.trim();

export const config = {
  supabaseUrl: read("NEXT_PUBLIC_SUPABASE_URL"),
  supabasePublishableKey: read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: read("SUPABASE_SECRET_KEY"),
  resendApiKey: read("RESEND_API_KEY"),
  resendFromEmail: read("RESEND_FROM_EMAIL") ?? "Later Letter <onboarding@resend.dev>",
  appUrl: (read("APP_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
  cronSecret: read("CRON_SECRET"),
  adminHealthSecret: read("ADMIN_HEALTH_SECRET"),
  testMode: process.env.NODE_ENV !== "production" && read("TEST_MODE") === "true"
};

export function requireServerConfig() {
  const missing = [
    ["NEXT_PUBLIC_SUPABASE_URL", config.supabaseUrl],
    ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", config.supabasePublishableKey],
    ["SUPABASE_SECRET_KEY", config.supabaseSecretKey]
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  return config as typeof config & {
    supabaseUrl: string;
    supabasePublishableKey: string;
    supabaseSecretKey: string;
  };
}
