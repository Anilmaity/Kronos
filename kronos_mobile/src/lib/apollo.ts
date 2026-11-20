import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, Observable, type FetchResult } from "@apollo/client";
import { GraphQLError, getOperationAST } from "graphql";
import { API_URL } from "./config";
import { hasAuthError } from "./authErrors";
import * as session from "./session";

/** Shown when a mutation hit an expired token: it was NOT retried, because the backend may have applied it. */
export const SESSION_REFRESHED = "Session refreshed, tap again";

type Deps = { getToken: () => string | null; reauth: () => Promise<boolean> };

function authFailure(result: FetchResult | undefined, err?: any): boolean {
  if (result && hasAuthError(result.errors as any)) return true;
  // A non-2xx GraphQL response arrives as a network error carrying the parsed body in `result`.
  return !!err && hasAuthError(err?.result?.errors);
}

/**
 * Adds `Authorization: JWT <token>` and handles expiry: on an auth failure it runs ONE silent re-login
 * (shared by all in-flight operations), then retries a query once. A mutation is never retried; it
 * resolves with a SESSION_REFRESHED error instead so the user can tap again.
 */
export function createAuthLink(deps: Deps = session): ApolloLink {
  return new ApolloLink(
    (operation, forward) =>
      new Observable<FetchResult>((observer) => {
        let closed = false;
        let sub: { unsubscribe: () => void } | undefined;
        const isMutation = getOperationAST(operation.query, operation.operationName)?.operation === "mutation";

        const giveUp = (result: FetchResult | undefined, err: any) => {
          if (closed) return;
          if (result) {
            observer.next(result);
            observer.complete();
          } else observer.error(err);
        };

        const attempt = (retried: boolean) => {
          const t = deps.getToken();
          operation.setContext(({ headers = {} }: { headers?: Record<string, string> }) => ({
            headers: t ? { ...headers, authorization: `JWT ${t}` } : headers,
          }));
          let handedOff = false;
          const handle = (result: FetchResult | undefined, err?: any) => {
            handedOff = true;
            deps.reauth().then(
              (ok) => {
                if (closed) return;
                if (ok && !isMutation) return attempt(true);
                if (ok && isMutation) {
                  observer.next({ ...(result ?? {}), data: null, errors: [new GraphQLError(SESSION_REFRESHED)] });
                  observer.complete();
                  return;
                }
                giveUp(result, err);
              },
              () => giveUp(result, err),
            );
          };
          sub = forward(operation).subscribe({
            next: (result) => {
              if (!retried && authFailure(result)) return handle(result);
              observer.next(result);
            },
            error: (err) => {
              if (handedOff) return;
              if (!retried && authFailure(undefined, err)) return handle(undefined, err);
              observer.error(err);
            },
            complete: () => {
              if (!handedOff) observer.complete();
            },
          });
        };

        attempt(false);
        return () => {
          closed = true;
          sub?.unsubscribe();
        };
      }),
  );
}

export const client = new ApolloClient({
  link: ApolloLink.from([createAuthLink(), new HttpLink({ uri: API_URL })]),
  cache: new InMemoryCache(),
  // Always read fresh, like the web (which passes fetchPolicy "no-cache" per call). errorPolicy stays
  // Apollo's default ("none"), as on the web: GraphQL errors reject, so copied web .then/.catch logic
  // behaves the same.
  defaultOptions: {
    watchQuery: { fetchPolicy: "network-only" },
    query: { fetchPolicy: "network-only" },
  },
});

session.subscribe((e) => {
  if (e.type === "signedOut") client.clearStore().catch(() => {});
});
