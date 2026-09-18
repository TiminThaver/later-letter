import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { log, logError } from "@/lib/logger";
import { redactError } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!config.cronSecret || authorization !== `Bearer ${config.cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { data, error } = await createAdminClient().rpc("supabase_heartbeat");
    if (error) throw error;
    log("supabase_heartbeat_succeeded", { databaseTime: data });
    return NextResponse.json({ ok: true, databaseTime: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("supabase_heartbeat_failed", { error: redactError(error) });
    return NextResponse.json({ error: "Heartbeat failed" }, { status: 503 });
  }
}
