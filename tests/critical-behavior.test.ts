import { describe, expect, it, vi } from "vitest";
import { dateForPreset, parseLocalDateAtNoon, timeRemaining } from "@/lib/dates";
import { createLetterSchema } from "@/lib/validation";
import { canReadPrivateLetter, isDue, isPubliclyVisible, retryDecision, verificationState, type DeliveryState } from "@/lib/domain";
import { createOpaqueToken, hashToken } from "@/lib/security";
import { createSiteAccessToken, verifySiteAccessToken, verifySitePassword } from "@/lib/site-access";

const now = new Date("2026-09-17T16:00:00.000Z");
const base: DeliveryState = { status:"scheduled", emailVerifiedAt:now, deliverAt:now, deliveredAt:null, nextAttemptAt:null };

describe("delivery date calculations", () => {
  it("supports delivery years into the future", () => expect(dateForPreset(now, "10y").getUTCFullYear()).toBe(2036));
  it("supports short test deliveries", () => expect(dateForPreset(now, "2m").getTime() - now.getTime()).toBe(120_000));
  it("parses a local calendar date at noon instead of a DST-prone midnight", () => expect(parseLocalDateAtNoon("2027-03-14").getHours()).toBe(12));
  it("produces a human countdown", () => expect(timeRemaining(now, new Date("2027-12-20T16:00:00Z"))).toContain("1 year"));
});

describe("letter creation", () => {
  it("accepts a valid private letter and normalizes email", () => {
    vi.setSystemTime(now);
    const result = createLetterSchema.parse({ body:"Remember this.", recipientEmail:"ME@Example.COM", deliverAt:"2027-09-17T16:00:00.000Z", timezone:"America/New_York", visibility:"private", termsAccepted:true });
    expect(result.recipientEmail).toBe("me@example.com");
  });
  it("rejects blank content, past delivery, and missing consent", () => {
    vi.setSystemTime(now);
    expect(createLetterSchema.safeParse({ body:"", recipientEmail:"bad", deliverAt:"2020-01-01T00:00:00.000Z", timezone:"UTC", termsAccepted:false }).success).toBe(false);
  });
  it("rejects any attempt to create a public letter", () => {
    vi.setSystemTime(now);
    expect(createLetterSchema.safeParse({ body:"Private only.", recipientEmail:"me@example.com", deliverAt:"2027-09-17T16:00:00.000Z", timezone:"UTC", visibility:"public", termsAccepted:true }).success).toBe(false);
  });
});

describe("site password", () => {
  it("creates a signed access token that expires", async () => {
    const token = await createSiteAccessToken("test-secret", now.getTime());
    expect(await verifySiteAccessToken(token, "test-secret", now.getTime())).toBe(true);
    expect(await verifySiteAccessToken(token, "wrong-secret", now.getTime())).toBe(false);
    expect(await verifySiteAccessToken(token, "test-secret", now.getTime() + 31 * 24 * 60 * 60_000)).toBe(false);
  });
  it("compares the site password without exposing it", async () => {
    expect(await verifySitePassword("correct horse", "correct horse")).toBe(true);
    expect(await verifySitePassword("wrong", "correct horse")).toBe(false);
  });
});

describe("verification", () => {
  it("uses unpredictable one-time tokens and stores only deterministic hashes", () => {
    const a = createOpaqueToken(), b = createOpaqueToken();
    expect(a).not.toBe(b); expect(a.length).toBeGreaterThan(40); expect(hashToken(a)).toHaveLength(64); expect(hashToken(a)).not.toContain(a);
  });
  it("expires tokens and makes successful verification idempotent", () => {
    expect(verificationState({ expiresAt:new Date(now.getTime()-1), usedAt:null, emailVerifiedAt:null }, now)).toBe("expired");
    expect(verificationState({ expiresAt:new Date(now.getTime()+1), usedAt:now, emailVerifiedAt:now }, now)).toBe("already_verified");
  });
});

describe("delivery worker eligibility and locking", () => {
  it("delivers a verified due letter", () => expect(isDue(base, now)).toBe(true));
  it("never delivers an unverified letter", () => expect(isDue({ ...base, emailVerifiedAt:null }, now)).toBe(false));
  it("never delivers a future letter early", () => expect(isDue({ ...base, deliverAt:new Date(now.getTime()+1) }, now)).toBe(false));
  it("never delivers a cancelled letter", () => expect(isDue({ ...base, status:"cancelled" }, now)).toBe(false));
  it("prevents a second worker after the first atomically claims the row", () => {
    const shared = { ...base };
    expect(isDue(shared, now)).toBe(true);
    shared.status = "processing";
    expect(isDue(shared, now)).toBe(false);
  });
  it("retries exponentially before permanently failing", () => {
    expect(retryDecision(1, now).nextAttemptAt?.getTime()).toBe(now.getTime()+5*60_000);
    expect(retryDecision(2, now).nextAttemptAt?.getTime()).toBe(now.getTime()+30*60_000);
    expect(retryDecision(6, now)).toEqual({ status:"failed", nextAttemptAt:null });
  });
});

describe("privacy and authorization", () => {
  it("only allows the owning user to read a private letter", () => { expect(canReadPrivateLetter("owner","owner")).toBe(true); expect(canReadPrivateLetter("stranger","owner")).toBe(false); expect(canReadPrivateLetter(null,"owner")).toBe(false); });
  it("never publishes private, future, or merely scheduled letters", () => {
    expect(isPubliclyVisible("private","delivered",now,now)).toBe(false);
    expect(isPubliclyVisible("public","scheduled",now,now)).toBe(false);
    expect(isPubliclyVisible("public","delivered",new Date(now.getTime()+1),now)).toBe(false);
  });
});
