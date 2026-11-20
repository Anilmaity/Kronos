// Session + auto-login. Credentials and the JWT live in expo-secure-store (Android Keystore-encrypted
// SharedPreferences). The JWT expires after 6 h; reauth() silently signs in again with the stored
// credentials. Network errors never wipe credentials; only a rejected login does.
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";

const KEYS = { email: "kronos_email", password: "kronos_password", token: "kronos_token" } as const;

export type SessionEvent = { type: "signedIn" } | { type: "signedOut"; reason?: string };
export type LoginResult = { ok: true; token: string } | { ok: false; reason: string };

export const REJECTED_REASON = "Your saved password no longer works. Please sign in again.";

let token: string | null = null;
let inflight: Promise<boolean> | null = null;
const listeners = new Set<(e: SessionEvent) => void>();

export function getToken(): string | null {
  return token;
}

export function subscribe(fn: (e: SessionEvent) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function emit(e: SessionEvent) {
  listeners.forEach((fn) => fn(e));
}

async function gqlFetch(query: string, variables: Record<string, unknown>): Promise<any> {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status >= 500) throw new Error(`Server error ${res.status}`);
  return res.json();
}

/** One Login call. Throws on network/server failure; returns ok:false when the backend refuses. */
export async function loginRequest(email: string, password: string): Promise<LoginResult> {
  const body = await gqlFetch(
    "mutation Login($email: String!, $password: String!) { Login(email: $email, password: $password) { Response token } }",
    { email, password },
  );
  const r = body?.data?.Login;
  // Same success test as the web (kronos_frontend .../loginForm.tsx): Response includes "Success".
  if (r && typeof r.Response === "string" && r.Response.includes("Success") && r.token) {
    return { ok: true, token: r.token };
  }
  const reason = r?.Response || body?.errors?.[0]?.message || "Sign-in failed";
  return { ok: false, reason };
}

/** Returns true/false for a definite answer; throws on network failure. */
export async function verifyToken(t: string): Promise<boolean> {
  const body = await gqlFetch("mutation VerifyToken($token: String) { VerifyToken(token: $token) { success } }", {
    token: t,
  });
  return body?.data?.VerifyToken?.success === true;
}

/** Interactive sign-in from the login screen. Stores credentials only on success. */
export async function signIn(email: string, password: string): Promise<LoginResult> {
  const r = await loginRequest(email.trim(), password);
  if (r.ok) {
    await SecureStore.setItemAsync(KEYS.email, email.trim());
    await SecureStore.setItemAsync(KEYS.password, password);
    await SecureStore.setItemAsync(KEYS.token, r.token);
    token = r.token;
    emit({ type: "signedIn" });
  }
  return r;
}

export async function signOut(reason?: string): Promise<void> {
  token = null;
  await Promise.all(Object.values(KEYS).map((k) => SecureStore.deleteItemAsync(k).catch(() => {})));
  emit({ type: "signedOut", reason });
}

export async function getSavedEmail(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.email);
}

/**
 * Silent re-login with the stored credentials, single-flight: concurrent callers share one Login call.
 * Resolves true with a fresh token, false when the backend rejects the credentials (they are then
 * wiped and a signedOut event fires). Rejects on network failure (credentials kept).
 */
export function reauth(): Promise<boolean> {
  if (inflight) return inflight;
  inflight = (async () => {
    const email = await SecureStore.getItemAsync(KEYS.email);
    const password = await SecureStore.getItemAsync(KEYS.password);
    if (!email || !password) {
      await signOut();
      return false;
    }
    const r = await loginRequest(email, password);
    if (!r.ok) {
      await signOut(REJECTED_REASON);
      return false;
    }
    token = r.token;
    await SecureStore.setItemAsync(KEYS.token, r.token);
    return true;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/**
 * App start. signedIn when a stored token verifies or a silent re-login succeeds; also signedIn
 * (optimistically) when the network is down but credentials exist, so the app opens and screens show
 * their own retry state. signedOut when nothing is stored or the credentials are rejected.
 */
export async function restore(): Promise<"signedIn" | "signedOut"> {
  const [email, password, stored] = await Promise.all([
    SecureStore.getItemAsync(KEYS.email),
    SecureStore.getItemAsync(KEYS.password),
    SecureStore.getItemAsync(KEYS.token),
  ]);
  if (!email || !password) return "signedOut";
  token = stored;
  try {
    if (stored && (await verifyToken(stored))) return "signedIn";
    return (await reauth()) ? "signedIn" : "signedOut";
  } catch {
    return "signedIn";
  }
}

/** Test hook. */
export function __resetForTests() {
  token = null;
  inflight = null;
  listeners.clear();
}
