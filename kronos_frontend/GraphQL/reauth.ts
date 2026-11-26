import { baseUrl } from "./url";
import { STORAGE_KEYS, getStorageItem, setStorageItem } from "@/lib/storage";

// "Stay signed in on this device." The JWT lasts 6h with no refresh token, so
// the only way to renew it silently is to re-run the Login mutation with the
// credentials this browser saved when the user ticked the box on the login
// form. Without that opt-in, nothing here runs and the app falls back to the
// normal redirect-to-/login behaviour.
//
// This is the web equivalent of the mobile app's auto-login. It only ever keeps
// THIS browser signed in as a real user with a real token; it changes nothing
// on the server and grants no access to anyone else.

export function canReauth(): boolean {
  return (
    getStorageItem(STORAGE_KEYS.keepSignedIn) === "1" &&
    !!getStorageItem(STORAGE_KEYS.userEmail) &&
    !!getStorageItem(STORAGE_KEYS.password)
  );
}

// Shared in-flight promise so a burst of parallel 401s triggers one re-login,
// not one per failed query. Uses a bare fetch (not the Apollo client) so it can
// never recurse through the error link that calls it.
let inflight: Promise<boolean> | null = null;

export function reauth(): Promise<boolean> {
  if (inflight) return inflight;
  inflight = (async () => {
    const email = getStorageItem(STORAGE_KEYS.userEmail);
    const password = getStorageItem(STORAGE_KEYS.password);
    if (!email || !password) return false;
    try {
      const res = await fetch(`${baseUrl}/graphql/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query:
            "mutation($e:String!,$p:String!){ Login(email:$e,password:$p){ Response token } }",
          variables: { e: email, p: password },
        }),
      });
      const login = (await res.json())?.data?.Login;
      if (login?.token && String(login.Response).includes("Success")) {
        setStorageItem(STORAGE_KEYS.token, login.token);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
