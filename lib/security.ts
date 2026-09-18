import { createHash, randomBytes } from "node:crypto";

export function createOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function hashRateLimitKey(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function redactError(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
}
