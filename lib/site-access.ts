const COOKIE_NAME = "later_letter_access";
const TOKEN_VERSION = "v1";
const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 30;

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256(value: string) {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

async function signatureFor(message: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

export const siteAccess = {
  cookieName: COOKIE_NAME,
  maxAge: TOKEN_LIFETIME_SECONDS
};

export function getSiteAccessConfig() {
  return {
    password: process.env.SITE_PASSWORD?.trim(),
    secret: process.env.SITE_ACCESS_SECRET?.trim()
  };
}

export async function verifySitePassword(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([sha256(candidate), sha256(expected)]);
  return constantTimeEqual(candidateHash, expectedHash);
}

export async function createSiteAccessToken(secret: string, now = Date.now()) {
  const expiresAt = Math.floor(now / 1000) + TOKEN_LIFETIME_SECONDS;
  const message = `${TOKEN_VERSION}:${expiresAt}`;
  return `${message}:${await signatureFor(message, secret)}`;
}

export async function verifySiteAccessToken(token: string | undefined, secret: string, now = Date.now()) {
  if (!token) return false;
  const [version, expiresAtValue, signature, ...extra] = token.split(":");
  if (extra.length || version !== TOKEN_VERSION || !expiresAtValue || !signature) return false;
  const expiresAt = Number(expiresAtValue);
  if (!Number.isInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) return false;
  const expected = await signatureFor(`${version}:${expiresAtValue}`, secret);
  return constantTimeEqual(signature, expected);
}
