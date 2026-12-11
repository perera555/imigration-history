// No Node-only imports here: this file is also used by proxy.ts.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ih_session";

export type SessionPayload = { adminId: string; email: string; /** session_version when issued */ ver?: number };
export const MFA_COOKIE = "ih_mfa";

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(session: SessionPayload, maxAgeSeconds: number) {
  return new SignJWT({ email: session.email, ver: session.ver ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.adminId)
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(secretKey());
}

export async function readSessionToken(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.email !== "string") return null;
    return { adminId: payload.sub, email: payload.email, ver: typeof payload.ver === "number" ? payload.ver : 0 };
  } catch {
    return null;
  }
}

/** Password accepted, second step (authenticator code) still to do: valid for 5 minutes, nothing else. */
export async function signMfaToken(adminId: string, remember: boolean) {
  return new SignJWT({ purpose: "mfa", remember })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(adminId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secretKey());
}

export async function readMfaToken(token: string | undefined): Promise<{ adminId: string; remember: boolean } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.purpose !== "mfa" || !payload.sub) return null;
    return { adminId: payload.sub, remember: payload.remember === true };
  } catch {
    return null;
  }
}
