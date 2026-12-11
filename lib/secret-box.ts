import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Encrypts small secrets at rest (e.g. two-factor secrets) with AES-256-GCM.
// Key: ENCRYPTION_KEY (recommended, 32+ random characters, set once and never changed), otherwise a key
// derived from SESSION_SECRET. If the key changes, encrypted values can't be read (2FA must be set up again).

function key(): Buffer {
  const base = process.env.ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!base || base.length < 32) throw new Error("ENCRYPTION_KEY (or SESSION_SECRET) must be at least 32 characters.");
  return Buffer.from(hkdfSync("sha256", base, "immigration-history", "secret-box-v1", 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${data.toString("base64url")}.${c.getAuthTag().toString("base64url")}`;
}

export function open(sealed: string): string | null {
  const [v, iv, data, tag] = sealed.split(".");
  if (v !== "v1" || !iv || !data || !tag) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
