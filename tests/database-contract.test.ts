import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const migration = readFileSync(`${root}/supabase/migrations/202609170001_initial_schema.sql`, "utf8");
const worker = readFileSync(`${root}/supabase/functions/deliver-letters/index.ts`, "utf8");

describe("database delivery contract", () => {
  it("claims due work with a non-blocking row lock", () => {
    expect(migration).toMatch(/for update skip locked/i);
    expect(migration).toMatch(/status\s*=\s*'processing'/i);
  });

  it("keeps internal security-definer functions off public execution", () => {
    for (const name of ["verify_letter_token", "claim_due_letters", "complete_letter_delivery", "fail_letter_delivery", "supabase_heartbeat"]) {
      expect(migration).toContain(`revoke all on function public.${name}`);
    }
    expect(migration).not.toMatch(/grant execute on function public\.verify_letter_token\(text\) to anon/i);
  });

  it("changes recipient and token together in one database transaction", () => {
    const start = migration.indexOf("function public.prepare_recipient_change");
    const end = migration.indexOf("create or replace function public.get_public_letters", start);
    const transaction = migration.slice(start, end);
    expect(transaction).toContain("update public.letter_verifications");
    expect(transaction).toContain("update public.letters");
    expect(transaction).toContain("insert into public.letter_verifications");
    expect(transaction).toContain("insert into public.letter_audit_log");
  });

  it("uses a deterministic provider idempotency key and enforces private-only storage", () => {
    expect(worker).toContain("Idempotency-Key");
    expect(worker).toContain("letter.id");
    expect(worker).toContain("letter.email_verified_at");
    expect(migration).toMatch(/visibility public\.letter_visibility not null default 'private' check \(visibility = 'private'\)/i);
    expect(migration).not.toMatch(/grant execute on function public\.get_public_letters\([^)]*\) to anon/i);
  });
});
