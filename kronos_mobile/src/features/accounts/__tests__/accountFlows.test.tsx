// Account add / edit / delete against a mocked Apollo client (never the production API). Same variables
// and "Success" checks as kronos_frontend/app/(main)/accounts/_components/AccountsManager.tsx; delete goes
// through a confirmation that names the account.
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
// jest.mock calls below are hoisted above these imports by babel-jest.
import { useQuery } from "@apollo/client";
import { client } from "@/lib/apollo";
import { toast } from "@/lib/toast";
import { ADD_ACCOUNT, DELETE_USER_BROKER, UPDATE_ACCOUNT } from "@/graphql/accounts";
import AccountsScreen from "@/app/accounts/index";

jest.mock("@apollo/client", () => ({ ...jest.requireActual("@apollo/client"), useQuery: jest.fn() }));
jest.mock("@/lib/apollo", () => ({ client: { query: jest.fn(), mutate: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() }, errorMessage: (e: any) => e?.message ?? "err" }));
jest.mock("@/lib/theme", () => {
  const actual = jest.requireActual("@/lib/theme");
  return { ...actual, useTheme: () => ({ c: actual.palettes.dark, scheme: "dark", mode: "dark", setMode: () => {} }) };
});
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mutate = client.mutate as jest.Mock;
const refetch = jest.fn(async () => ({}));
const account = { id: "b1", label: "Primary Live", metaAccountId: "acc-123", metaApiTokenLast4: "9f2c", hasToken: true, isActive: true, status: "ACTIVE" };

function seed(userbrokers: unknown[]) {
  (useQuery as jest.Mock).mockReturnValue({ data: { getuserdata: { userbrokers } }, error: undefined, loading: false, refetch });
}

beforeEach(() => {
  jest.clearAllMocks();
});

test("delete asks first, names the account and the cascade, then sends DeleteUserBroker once", async () => {
  seed([account]);
  mutate.mockResolvedValue({ data: { DeleteUserBroker: { Response: "Success" } } });
  await render(<AccountsScreen />);
  expect(screen.getByText("••••9f2c")).toBeTruthy();
  await fireEvent.press(screen.getByText("Delete"));
  expect(mutate).not.toHaveBeenCalled();
  expect(screen.getByText("Delete account?")).toBeTruthy();
  expect(screen.getByText(/\(acc-123\)\? This also deletes every\s+strategy deployed on it/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Delete account"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0]).toMatchObject({ mutation: DELETE_USER_BROKER, variables: { brokerId: "b1" } });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Account deleted"));
  expect(refetch).toHaveBeenCalled();
});

test("a delete refused by the session refresh is shown, not retried, and the sheet stays open", async () => {
  seed([account]);
  mutate.mockRejectedValue(new Error("Session refreshed, tap again"));
  await render(<AccountsScreen />);
  await fireEvent.press(screen.getByText("Delete"));
  await fireEvent.press(screen.getByText("Delete account"));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Session refreshed, tap again"));
  expect(mutate).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Delete account?")).toBeTruthy();
  expect(refetch).not.toHaveBeenCalled();
});

test("edit keeps the current token unless a new one is typed", async () => {
  seed([account]);
  mutate.mockResolvedValue({ data: { UpdateAccount: { Response: "Success" } } });
  await render(<AccountsScreen />);

  await fireEvent.press(screen.getByText("Edit"));
  await fireEvent.changeText(screen.getByDisplayValue("Primary Live"), "Main");
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0]).toMatchObject({ mutation: UPDATE_ACCOUNT });
  expect(mutate.mock.calls[0][0].variables).toEqual({ id: "b1", label: "Main", metaAccountId: "acc-123" });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Account updated"));

  await fireEvent.press(screen.getByText("Edit"));
  await fireEvent.changeText(screen.getByPlaceholderText("Token (leave blank to keep current)"), "tok-7777");
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
  expect(mutate.mock.calls[1][0].variables).toEqual({ id: "b1", label: "Primary Live", metaAccountId: "acc-123", metaApiToken: "tok-7777" });
});

test("add sends the three fields; a refusal is shown and the form stays open", async () => {
  seed([]);
  mutate.mockResolvedValue({ data: { AddAccount: { Response: "Server encryption key not configured" } } });
  await render(<AccountsScreen />);
  expect(screen.getByText("No accounts yet.")).toBeTruthy();

  await fireEvent.press(screen.getByText("Add account"));
  await fireEvent.changeText(screen.getByPlaceholderText("Label (e.g. Primary Live)"), "Demo");
  await fireEvent.changeText(screen.getByPlaceholderText("MetaAPI account ID"), "acc-9");
  await fireEvent.changeText(screen.getByPlaceholderText("MetaAPI token"), "secret");
  await fireEvent.press(screen.getByText("Add"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0]).toMatchObject({ mutation: ADD_ACCOUNT, variables: { label: "Demo", metaAccountId: "acc-9", metaApiToken: "secret" } });
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Server encryption key not configured"));
  expect(screen.getByPlaceholderText("MetaAPI token")).toBeTruthy();
  expect(refetch).not.toHaveBeenCalled();
});
