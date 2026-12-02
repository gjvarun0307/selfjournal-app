import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, Linking, type AppStateStatus } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { ALL_PLUGINS } from "@/plugins";
import { DENIED_NOTE, RemindersScreen } from "./reminders-screen";

let mockLocked = false;
jest.mock("@/screens/lock", () => ({
  useAppLock: () => ({ locked: mockLocked, withSystemPrompt: <T,>(p: () => Promise<T>) => p() }),
}));

jest.mock("@expo/ui/jetpack-compose", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Host: ({ children }: { children: React.ReactNode }) => children,
    TimePickerDialog: () => <Text>time-dialog</Text>,
  };
});

function fakeNotifier(initial: PermissionState, afterRequest: PermissionState = initial) {
  const n = {
    state: initial,
    permission: jest.fn(async (): Promise<PermissionState> => n.state),
    request: jest.fn(async (): Promise<PermissionState> => {
      n.state = afterRequest;
      return n.state;
    }),
  };
  return n;
}

const journal = ALL_PLUGINS.find((p) => p.id === "journal")!;

async function setup(state: PermissionState = "granted", afterRequest: PermissionState = state) {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const notifier = fakeNotifier(state, afterRequest);
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <RemindersScreen notifier={notifier as unknown as Notifier} />
    </AppProvider>
  );
  return { core, host, notifier, ui };
}

let sync: jest.SpyInstance;
beforeEach(() => {
  mockLocked = false;
  sync = jest.spyOn(journal.reminder!, "sync").mockResolvedValue(undefined);
});
afterEach(() => sync.mockRestore());

describe("RemindersScreen", () => {
  it("lists one section for Journal with its title and note", async () => {
    const { ui } = await setup();
    await render(ui());
    expect(await screen.findByText("Journal")).toBeTruthy();
    expect(screen.getByText("A gentle nudge to check in each day")).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("lists Recovery with its title and note when Recovery is on", async () => {
    const { ui } = await setup();
    await render(ui());
    expect(await screen.findByText("Recovery")).toBeTruthy();
    expect(screen.getByText("A gentle nudge on days you haven't looked in")).toBeTruthy();
  });

  it("lists nothing when no enabled plugin contributes a reminder", async () => {
    const { host, ui } = await setup();
    await host.setEnabled("journal", false);
    await host.setEnabled("recovery", false);
    await render(ui());
    await act(async () => undefined);
    expect(screen.queryByText("Journal")).toBeNull();
    expect(screen.queryByText("Recovery")).toBeNull();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
  });

  it("persists the switch then calls the plugin's sync", async () => {
    const { core, ui } = await setup();
    await render(ui());
    await fireEvent(await screen.findByLabelText("Journal reminder"), "valueChange", false);
    await act(async () => undefined);
    expect(await core.settings.get("plugin.journal.reminder.enabled")).toBe("0");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("closes the time dialog when the app locks", async () => {
    const { ui } = await setup();
    const view = await render(ui());
    await fireEvent.press(await screen.findByLabelText(/^Journal time, /));
    expect(screen.getByText("time-dialog")).toBeTruthy();
    mockLocked = true;
    await view.rerender(ui());
    expect(screen.queryByText("time-dialog")).toBeNull();
  });

  it("explains denied permission and opens phone settings", async () => {
    const open = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    const { ui } = await setup("denied");
    await render(ui());
    expect(await screen.findByText(DENIED_NOTE)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Open phone settings"));
    expect(open).toHaveBeenCalled();
  });

  it("rechecks permission on return to the app and calls every sync", async () => {
    // After setup: the host's boot activates Recovery, which adds its own AppState listener.
    const { notifier, ui } = await setup("denied");
    let listener: ((s: AppStateStatus) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementationOnce((_type, l) => {
      listener = l as (s: AppStateStatus) => void;
      return { remove };
    });
    const view = await render(ui());
    expect(await screen.findByText(DENIED_NOTE)).toBeTruthy();
    expect(sync).not.toHaveBeenCalled();

    notifier.state = "granted";
    await act(async () => listener?.("active"));
    expect(sync).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(DENIED_NOTE)).toBeNull();

    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it("offers to allow notifications while undetermined, then syncs", async () => {
    const { notifier, ui } = await setup("undetermined", "granted");
    await render(ui());
    await fireEvent.press(await screen.findByLabelText("Allow notifications"));
    await act(async () => undefined);
    expect(notifier.request).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Allow notifications")).toBeNull();
  });
});
