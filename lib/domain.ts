export type DeliveryState = {
  status: "pending_verification" | "scheduled" | "processing" | "delivered" | "failed" | "cancelled";
  emailVerifiedAt: Date | null;
  deliverAt: Date;
  deliveredAt: Date | null;
  nextAttemptAt: Date | null;
};

export function isDue(letter: DeliveryState, now: Date) {
  return letter.status === "scheduled" && !!letter.emailVerifiedAt && letter.deliverAt <= now &&
    !letter.deliveredAt && (!letter.nextAttemptAt || letter.nextAttemptAt <= now);
}

const RETRY_MINUTES = [5, 30, 120, 720, 1440] as const;

export function retryDecision(completedAttempts: number, now: Date) {
  if (completedAttempts >= 6) return { status: "failed" as const, nextAttemptAt: null };
  const delay = RETRY_MINUTES[Math.min(completedAttempts - 1, RETRY_MINUTES.length - 1)];
  return { status: "scheduled" as const, nextAttemptAt: new Date(now.getTime() + delay * 60_000) };
}

export function canReadPrivateLetter(userId: string | null, ownerId: string | null) {
  return !!userId && userId === ownerId;
}

export function isPubliclyVisible(visibility: "private" | "public", status: DeliveryState["status"], deliverAt: Date, now: Date) {
  return visibility === "public" && status === "delivered" && deliverAt <= now;
}

export function verificationState(input: { expiresAt: Date; usedAt: Date | null; emailVerifiedAt: Date | null }, now: Date) {
  if (input.usedAt) return input.emailVerifiedAt ? "already_verified" as const : "invalid" as const;
  if (input.expiresAt < now) return "expired" as const;
  return "verified" as const;
}
