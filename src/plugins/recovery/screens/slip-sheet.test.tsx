import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { POOLS } from "../messages";
import { getRecoveryService } from "../recovery-service";
import type { Behaviour } from "../types";
import { ALREADY_LOGGED, SlipSheet } from "./slip-sheet";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));

let mockLocked = false;
jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: mockLocked }) }));

interface DateDialogProps {
  initialDate?: string | null;
  selectableDates?: { start?: Date; end?: Date };
  onDateSelected?: (d: Date) => void;
  onDismissRequest: () => void;
}
const mockDialog: { props?: DateDialogProps } = {};
jest.mock("@expo/ui/jetpack-compose", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Host: ({ children }: { children: ReactNode }) => children,
    DatePickerDialog: (p: DateDialogProps) => {
      mockDialog.props = p;
      return <Text>date-dialog</Text>;
    },
  };
});

const TODAY = "2026-12-01";
const slipLines = POOLS.slip.map((l) => l({ since: "Nov 1", label: "" }));

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const svc = getRecoveryService(host.contextFor("recovery"));
  const b = await svc.create({ name: "Alcohol", emoji: "🍷", startedOn: "2026-11-01", history: null, wins: [] });
  const onClose = jest.fn();
  const boot = () => Promise.resolve(services);
  const ui = (behaviour: Behaviour = b) => (
    <AppProvider boot={boot}>
      <SlipSheet behaviour={behaviour} visible onClose={onClose} />
    </AppProvider>
  );
  const view = () => render(ui());
  return { host, svc, b, onClose, ui, view };
}

const line = () => screen.getByTestId("slip-line").props.children as string;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
  jest.clearAllMocks();
  mockLocked = false;
  mockDialog.props = undefined;
});
afterEach(() => jest.useRealTimers());

describe("SlipSheet", () => {
  it("Today is chosen; Log it logs today, then a calm line and Write about it opens a slip reflection", async () => {
    const { svc, b, onClose, view } = await setup();
    const logSlip = jest.spyOn(svc, "logSlip");
    await view();

    expect(await screen.findByText("Which day?")).toBeTruthy();
    expect(screen.getByTestId("slip-today").props.accessibilityState?.selected).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Log it" }));

    expect(logSlip).toHaveBeenCalledWith(b.id, TODAY);
    expect(slipLines).toContain(line());
    expect(screen.getByText("Want to write about it? Only if it helps.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Write about it" }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/journal/edit",
      params: {
        typeId: "recovery.slip",
        day: TODAY,
        link: JSON.stringify({ pluginId: "recovery", refId: b.id, label: "Alcohol", emoji: "🍷" }),
        returnTo: `/recovery/${b.id}`,
      },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("another day comes from the date dialog, between the start date and today", async () => {
    const { svc, b, view } = await setup();
    const logSlip = jest.spyOn(svc, "logSlip");
    await view();

    await fireEvent.press(await screen.findByTestId("slip-other-day"));
    expect(mockDialog.props?.selectableDates?.start).toEqual(new Date(2026, 10, 1, 12));
    expect(mockDialog.props?.selectableDates?.end).toEqual(new Date(2026, 11, 1, 12));
    await act(async () => mockDialog.props?.onDateSelected?.(new Date("2026-11-20T00:00:00Z")));
    expect(screen.queryByText("date-dialog")).toBeNull();
    expect(screen.getByTestId("slip-today").props.accessibilityState?.selected).toBe(false);

    await fireEvent.press(screen.getByRole("button", { name: "Log it" }));
    expect(logSlip).toHaveBeenCalledWith(b.id, "2026-11-20");
  });

  it("logging a day that's already logged says so kindly", async () => {
    const { svc, b, view } = await setup();
    await svc.logSlip(b.id, TODAY);
    await view();

    await fireEvent.press(await screen.findByRole("button", { name: "Log it" }));
    expect(line()).toBe(ALREADY_LOGGED);
    expect(ALREADY_LOGGED).toBe("That day is already logged.");
  });

  it("with Journal off, there is only the line and Done", async () => {
    const { host, onClose, view } = await setup();
    await host.setEnabled("journal", false);
    await view();

    await fireEvent.press(await screen.findByRole("button", { name: "Log it" }));
    expect(slipLines).toContain(line());
    expect(screen.queryByText("Want to write about it? Only if it helps.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Write about it" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("Cancel closes without logging", async () => {
    const { svc, onClose, view } = await setup();
    const logSlip = jest.spyOn(svc, "logSlip");
    await view();
    await fireEvent.press(await screen.findByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(logSlip).not.toHaveBeenCalled();
  });

  it("the date dialog closes when the app locks", async () => {
    const { ui, view } = await setup();
    const r = await view();
    await fireEvent.press(await screen.findByTestId("slip-other-day"));
    expect(screen.getByText("date-dialog")).toBeTruthy();

    mockLocked = true;
    await r.rerender(ui());
    expect(screen.queryByText("date-dialog")).toBeNull();

    // Unlocking doesn't bring it back.
    mockLocked = false;
    await r.rerender(ui());
    expect(screen.queryByText("date-dialog")).toBeNull();
  });
});
