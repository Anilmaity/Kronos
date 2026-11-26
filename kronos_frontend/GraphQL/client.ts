import {
  ApolloClient,
  InMemoryCache,
  createHttpLink,
  Observable,
} from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import { onError } from "@apollo/client/link/error";
import { baseUrl } from "./url";
import { STORAGE_KEYS } from "@/lib/storage";
import { reauth, canReauth } from "./reauth";

const httpLink = createHttpLink({
  uri: `${baseUrl}/graphql/`,
});

const authLink = setContext((_, { headers }) => {
  // get the authentication token from local storage if it exists
  const userToken = localStorage.getItem(STORAGE_KEYS.token);

  if (!!userToken) {
    // return the headers to the context so httpLink can read them
    return {
      headers: {
        ...headers,
        authorization: userToken ? "JWT " + userToken : "",
      },
    };
  }
  return {
    headers: {
      ...headers,
    },
  };
});

// The backend reports an expired/absent JWT as a GraphQL error. When the user
// has opted into "stay signed in" (see reauth.ts), renew the token once and
// replay the failed operation — authLink re-reads the fresh token. Otherwise
// let the error through to the normal /login redirect. Only auth errors are
// touched; every other error passes straight on.
const AUTH_ERROR_MESSAGES = [
  "You must be signed in",
  "Signature has expired",
  "Error decoding signature",
];

const errorLink = onError(({ graphQLErrors, operation, forward }) => {
  if (!graphQLErrors) return;
  const isAuth = graphQLErrors.some((e) =>
    AUTH_ERROR_MESSAGES.some((m) => (e?.message ?? "").includes(m)),
  );
  if (!isAuth || !canReauth()) return;

  return new Observable((observer) => {
    reauth()
      .then((ok) => {
        if (!ok) {
          graphQLErrors.forEach((e) => observer.error(e));
          return;
        }
        forward(operation).subscribe({
          next: observer.next.bind(observer),
          error: observer.error.bind(observer),
          complete: observer.complete.bind(observer),
        });
      })
      .catch((e) => observer.error(e));
  });
});

export const client = new ApolloClient({
  link: errorLink.concat(authLink).concat(httpLink),
  cache: new InMemoryCache(),
});
