const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

// eslint-disable-next-line import/first -- jest.mock must run before the import
import * as session from "../session";

const ok = (token: string) => ({ data: { Login: { Response: "Login Success", token } } });
const rejected = { data: { Login: { Response: "Invalid Password", token: null } } };
const verify = (success: boolean) => ({ data: { VerifyToken: { success } } });

function mockFetch(...bodies: unknown[]) {
  const f = jest.fn();
  for (const b of bodies) {
    if (b instanceof Error) f.mockRejectedValueOnce(b);
    else f.mockResolvedValueOnce({ status: 200, json: async () => b });
  }
  (globalThis as any).fetch = f;
  return f;
}

function seed(token: string | null = "old") {
  mockStore.set("kronos_email", "op@example.com");
  mockStore.set("kronos_password", "pw");
  if (token) mockStore.set("kronos_token", token);
}

beforeEach(() => {
  mockStore.clear();
  session.__resetForTests();
});

test("signIn stores credentials and token only on success, and sends them as variables", async () => {
  const f = mockFetch(rejected, ok("T1"));
  expect((await session.signIn("op@example.com", 'p"w')).ok).toBe(false);
  expect(mockStore.size).toBe(0);
  expect((await session.signIn(" op@example.com ", 'p"w')).ok).toBe(true);
  expect(mockStore.get("kronos_email")).toBe("op@example.com");
  expect(mockStore.get("kronos_password")).toBe('p"w');
  expect(session.getToken()).toBe("T1");
  const sent = JSON.parse(f.mock.calls[1][1].body);
  expect(sent.variables).toEqual({ email: "op@example.com", password: 'p"w' });
  expect(sent.query).not.toContain("op@example.com");
});

test("restore: nothing stored -> signedOut, no network", async () => {
  const f = mockFetch();
  expect(await session.restore()).toBe("signedOut");
  expect(f).not.toHaveBeenCalled();
});

test("restore: valid stored token -> signedIn without logging in", async () => {
  seed("good");
  const f = mockFetch(verify(true));
  expect(await session.restore()).toBe("signedIn");
  expect(f).toHaveBeenCalledTimes(1);
  expect(session.getToken()).toBe("good");
});

test("restore: expired token -> silent login with stored credentials", async () => {
  seed("expired");
  mockFetch(verify(false), ok("fresh"));
  expect(await session.restore()).toBe("signedIn");
  expect(session.getToken()).toBe("fresh");
  expect(mockStore.get("kronos_token")).toBe("fresh");
});

test("restore: rejected credentials -> wiped and signedOut with a reason", async () => {
  seed("expired");
  mockFetch(verify(false), rejected);
  const events: session.SessionEvent[] = [];
  session.subscribe((e) => events.push(e));
  expect(await session.restore()).toBe("signedOut");
  expect(mockStore.size).toBe(0);
  expect(events).toEqual([{ type: "signedOut", reason: session.REJECTED_REASON }]);
});

test("restore: network down -> optimistic signedIn, credentials kept", async () => {
  seed("old");
  mockFetch(new Error("offline"));
  expect(await session.restore()).toBe("signedIn");
  expect(mockStore.get("kronos_password")).toBe("pw");
});

test("reauth is single-flight: parallel callers share one Login", async () => {
  seed();
  const f = mockFetch(ok("T2"));
  const results = await Promise.all([session.reauth(), session.reauth(), session.reauth()]);
  expect(results).toEqual([true, true, true]);
  expect(f).toHaveBeenCalledTimes(1);
  expect(session.getToken()).toBe("T2");
});

test("reauth network failure rejects and keeps credentials", async () => {
  seed();
  mockFetch(new Error("offline"));
  await expect(session.reauth()).rejects.toThrow("offline");
  expect(mockStore.get("kronos_email")).toBe("op@example.com");
});

test("signOut wipes everything", async () => {
  seed("t");
  await session.signOut();
  expect(mockStore.size).toBe(0);
  expect(session.getToken()).toBeNull();
});
