import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { recoveryEntryTypes } from "../entry-types";
import { getRecoveryService } from "../recovery-service";
import { PickScreen } from "./pick-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn() } }));

const DAY = "2026-11-28";

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const svc = getRecoveryService(host.contextFor("recovery"));
  const add = (name: string, emoji: string) => svc.create({ name, emoji, startedOn: "2026-11-01", history: null, wins: [] });
  const view = (typeId = "recovery.note") =>
    render(
      <AppProvider boot={() => Promise.resolve(services)}>
        <PickScreen typeId={typeId} day={DAY} />
      </AppProvider>,
    );
  return { svc, add, view };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
  mockReplace.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("PickScreen", () => {
  it("both Recovery entry types start here from Journal's Add entry", () => {
    expect(recoveryEntryTypes.map((t) => t.startRoute)).toEqual(["/recovery/pick", "/recovery/pick"]);
  });

  it("lists the active behaviours and Not about one in particular", async () => {
    const { svc, add, view } = await setup();
    await add("Alcohol", "🍷");
    const nails = await add("Nail biting", "💅");
    await svc.setArchived(nails.id, true);
    await add("Sugar", "🍬");
    await view();

    expect(await screen.findByText("Which part of your recovery is this about?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alcohol" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sugar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nail biting" })).toBeNull();
    expect(screen.getByRole("button", { name: "Not about one in particular" })).toBeTruthy();
  });

  it("picking a behaviour opens the editor with it linked", async () => {
    const { add, view } = await setup();
    const b = await add("Alcohol", "🍷");
    await view("recovery.slip");

    await fireEvent.press(await screen.findByRole("button", { name: "Alcohol" }));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/journal/edit",
      params: {
        typeId: "recovery.slip",
        day: DAY,
        link: JSON.stringify({ pluginId: "recovery", refId: b.id, label: "Alcohol", emoji: "🍷" }),
      },
    });
  });

  it("Not about one in particular opens the editor without a link", async () => {
    const { add, view } = await setup();
    await add("Alcohol", "🍷");
    await view();

    await fireEvent.press(await screen.findByRole("button", { name: "Not about one in particular" }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: "/journal/edit", params: { typeId: "recovery.note", day: DAY } });
  });

  it("with no active behaviours, it goes straight to the editor", async () => {
    const { view } = await setup();
    await view();
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({ pathname: "/journal/edit", params: { typeId: "recovery.note", day: DAY } }),
    );
    expect(screen.queryByText("Which part of your recovery is this about?")).toBeNull();
  });
});
