import { ToastAndroid } from "react-native";

// Android-only app: the system toast stands in for the web's sonner toasts.
export const toast = {
  success: (msg: string) => ToastAndroid.show(msg, ToastAndroid.SHORT),
  error: (msg: string) => ToastAndroid.show(msg, ToastAndroid.LONG),
  info: (msg: string) => ToastAndroid.show(msg, ToastAndroid.SHORT),
};

/** The human message of an Apollo/JS error (first GraphQL error if any), like the web's toast.error(err.message). */
export function errorMessage(err: unknown): string {
  const e = err as any;
  return e?.graphQLErrors?.[0]?.message || e?.message || "Something went wrong";
}
