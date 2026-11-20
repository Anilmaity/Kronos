// Copied from kronos_frontend/GraphQL/middleware.ts: the messages the backend emits when the JWT is
// missing, invalid or expired. Apollo may join several of them, so match by inclusion.
export const AUTH_ERROR_MESSAGES = [
  "Signature has expired",
  "Authentication Failure : You must be signed in",
];

export function isAuthMessage(msg: unknown): boolean {
  return typeof msg === "string" && AUTH_ERROR_MESSAGES.some((m) => msg.includes(m));
}

/** True when any GraphQL error in the list is an auth failure. */
export function hasAuthError(errors: readonly { message?: string }[] | undefined | null): boolean {
  return !!errors && errors.some((e) => isAuthMessage(e?.message));
}
