// Money paths on the Manager tab, against a mocked Apollo client (never the production API):
// LIVE and the master switch need a confirmation naming the strategy/broker; OFF and PAPER apply directly.
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
// jest.mock calls below are hoisted above these imports by babel-jest.
import { client } from "@/lib/apollo";
import { toast } from "@/lib/toast";
import ManagerScreen from "@/app/(tabs)/manager";

jest.mock("@/lib/apollo", () => ({ client: { query: jest.fn(), mutate: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() }, errorMessage: (e: any) => e?.message ?? "err" }));
jest.mock("@/lib/usePolling", () => ({ usePolling: jest.fn() }));
jest.mock("@/lib/theme", () => {
  const actual = jest.requireActual("@/lib/theme");
  return { ...actual, useTheme: () => ({ c: actual.palettes.dark, scheme: "dark", mode: "dark", setMode: () => {} }) };
});
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const query = client.query as jest.Mock;
const mutate = client.mutate as jest.Mock;

const strategy = (over: Record<string, unknown>) => ({
  id: "ms1",
  slot: "scalping",
  policyKey: "always_on",
  policyParams: "{}",
  armMode: "PAPER",
  liveEligible: true,
  desiredActive: true,
  lastReason: "ok",
  lastEvaluatedAt: null,
  strategyName: "S93",
  todayPnl: -0.38,
  openPositions: 1,
  userStrategy: { id: "us1", name: "S93", brokerName: "Winprofx-Demo", isActive: true, deployed: true },
  ...over,
});

function seed(strategies: unknown[]) {
  query.mockImplementation(async ({ variables }: { variables?: unknown }) =>
    variables
      ? { data: { regimeHistory: [] } }
      : {
          data: {
            managerConfig: { id: "c1", masterMode: "OFF", killSwitchLossUsd: "250.00", maxConcurrentPositions: 5, state: '{"soft_brake_usd": 120}', modifiedAt: "" },
            managedStrategies: strategies,
            latestRegime: null,
            managerActions: [],
          },
        },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

test("LIVE asks first, names strategy and broker, then sends ArmStrategy LIVE once", async () => {
  seed([strategy({})]);
  mutate.mockResolvedValue({ data: { ArmStrategy: { Response: "Success" } } });
  await render(<ManagerScreen />);
  await fireEvent.press(await screen.findByText("LIVE"));
  expect(mutate).not.toHaveBeenCalled();
  expect(screen.getByText("Arm S93 LIVE?")).toBeTruthy();
  expect(screen.getByText(/real orders on Winprofx-Demo/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Arm LIVE"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0].variables).toEqual({ managedStrategyId: "ms1", armMode: "LIVE" });
});

test("OFF applies directly; a refused arm shows the backend message", async () => {
  seed([strategy({})]);
  mutate.mockResolvedValue({ data: { ArmStrategy: { Response: "Managed Strategy Does Not Exist" } } });
  await render(<ManagerScreen />);
  await fireEvent.press(await screen.findByText("OFF"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0].variables).toEqual({ managedStrategyId: "ms1", armMode: "OFF" });
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Managed Strategy Does Not Exist"));
});

test("LIVE on a strategy that is not live-eligible never reaches the API", async () => {
  seed([strategy({ liveEligible: false })]);
  await render(<ManagerScreen />);
  await fireEvent.press(await screen.findByText("LIVE"));
  expect(screen.queryByText("Arm LIVE")).toBeNull();
  expect(mutate).not.toHaveBeenCalled();
});

test("master switch goes through a confirmation before SetManagerMode", async () => {
  seed([strategy({ armMode: "LIVE" })]);
  mutate.mockResolvedValue({ data: { SetManagerMode: { Response: "Success" } } });
  await render(<ManagerScreen />);
  await fireEvent(await screen.findByLabelText("Manager master switch"), "valueChange", true);
  expect(mutate).not.toHaveBeenCalled();
  expect(screen.getByText("Turn manager ON?")).toBeTruthy();
  await fireEvent.press(screen.getByText("Turn ON"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0].variables).toEqual({ masterMode: "ON" });
});

test("while one arm is in flight every card is locked, so a second tap sends nothing", async () => {
  seed([strategy({}), strategy({ id: "ms2", strategyName: "S101", userStrategy: { id: "us2", name: "S101", brokerName: "Winprofx-Demo", isActive: true, deployed: true } })]);
  let resolve: (v: unknown) => void = () => {};
  mutate.mockReturnValue(new Promise((r) => (resolve = r)));
  await render(<ManagerScreen />);
  await screen.findByText("S101");
  await fireEvent.press(screen.getAllByText("OFF")[0]);
  await fireEvent.press(screen.getAllByText("OFF")[1]);
  await fireEvent.press(screen.getAllByText("OFF")[0]);
  expect(mutate).toHaveBeenCalledTimes(1);
  resolve({ data: { ArmStrategy: { Response: "Success" } } });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Armed OFF"));
});

test("config change is validated, then confirmed, then sent once with the web's variables", async () => {
  seed([strategy({})]);
  mutate.mockResolvedValue({ data: { UpdateManagerConfig: { Response: "Success" } } });
  await render(<ManagerScreen />);
  await fireEvent.press(await screen.findByText("Configure"));
  await fireEvent.changeText(screen.getByDisplayValue("250"), "0");
  await fireEvent.press(screen.getByText("Review change"));
  expect(toast.error).toHaveBeenCalledWith("Kill-switch loss must be a positive dollar amount");
  await fireEvent.changeText(screen.getByDisplayValue("0"), "300");
  await fireEvent.changeText(screen.getByDisplayValue("5"), "4");
  await fireEvent.press(screen.getByText("Review change"));
  expect(mutate).not.toHaveBeenCalled();
  expect(screen.getByText("Save manager config?")).toBeTruthy();
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0].variables).toEqual({ killSwitchLossUsd: 300, maxConcurrentPositions: 4 });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Manager config updated"));
});
