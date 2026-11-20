jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

// eslint-disable-next-line import/first -- jest.mock must run before the import
import { ApolloLink, Observable, execute, gql, type FetchResult } from "@apollo/client";
import { createAuthLink, SESSION_REFRESHED } from "../apollo";

const EXPIRED = { data: null, errors: [{ message: "Signature has expired" }] } as unknown as FetchResult;
const OK = { data: { ok: true } } as FetchResult;
const Q = gql`
  query Q {
    ok
  }
`;
const M = gql`
  mutation M {
    doIt
  }
`;

/** Terminating link that answers each call from a script and records the auth header it saw. */
function scripted(responses: FetchResult[]) {
  const seen: (string | undefined)[] = [];
  const link = new ApolloLink(
    (op) =>
      new Observable((o) => {
        seen.push(op.getContext().headers?.authorization);
        o.next(responses[seen.length - 1]);
        o.complete();
      }),
  );
  return { link, seen };
}

function run(link: ApolloLink, query = Q): Promise<FetchResult[]> {
  return new Promise((resolve, reject) => {
    const out: FetchResult[] = [];
    execute(link, { query }).subscribe({ next: (r) => out.push(r), error: reject, complete: () => resolve(out) });
  });
}

test("adds the JWT header", async () => {
  const s = scripted([OK]);
  await run(ApolloLink.from([createAuthLink({ getToken: () => "abc", reauth: jest.fn() }), s.link]));
  expect(s.seen).toEqual(["JWT abc"]);
});

test("query: expired -> one re-login -> retried with the new token", async () => {
  let token = "old";
  const reauth = jest.fn(async () => ((token = "new"), true));
  const s = scripted([EXPIRED, OK]);
  const out = await run(ApolloLink.from([createAuthLink({ getToken: () => token, reauth }), s.link]));
  expect(reauth).toHaveBeenCalledTimes(1);
  expect(s.seen).toEqual(["JWT old", "JWT new"]);
  expect(out).toEqual([OK]);
});

test("query: still expired after the retry -> passes the error through, no loop", async () => {
  const reauth = jest.fn(async () => true);
  const s = scripted([EXPIRED, EXPIRED, OK]);
  const out = await run(ApolloLink.from([createAuthLink({ getToken: () => "t", reauth }), s.link]));
  expect(reauth).toHaveBeenCalledTimes(1);
  expect(s.seen).toHaveLength(2);
  expect(out).toEqual([EXPIRED]);
});

test("mutation: expired -> re-login but NOT re-sent; resolves with SESSION_REFRESHED", async () => {
  const reauth = jest.fn(async () => true);
  const s = scripted([EXPIRED, OK]);
  const out = await run(ApolloLink.from([createAuthLink({ getToken: () => "t", reauth }), s.link]), M);
  expect(reauth).toHaveBeenCalledTimes(1);
  expect(s.seen).toHaveLength(1);
  expect(out[0].errors?.[0].message).toBe(SESSION_REFRESHED);
});

test("credentials rejected -> original error passed through", async () => {
  const s = scripted([EXPIRED]);
  const out = await run(ApolloLink.from([createAuthLink({ getToken: () => "t", reauth: async () => false }), s.link]));
  expect(out).toEqual([EXPIRED]);
});

test("re-login network failure -> original error passed through", async () => {
  const s = scripted([EXPIRED]);
  const reauth = async () => {
    throw new Error("offline");
  };
  const out = await run(ApolloLink.from([createAuthLink({ getToken: () => "t", reauth }), s.link]));
  expect(out).toEqual([EXPIRED]);
});
