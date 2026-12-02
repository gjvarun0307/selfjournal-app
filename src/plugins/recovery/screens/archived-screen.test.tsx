import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getRecoveryService } from "../recovery-service";
import type { BehaviourInput } from "../types";
import { ARCHIVED_EMPTY_COPY, ArchivedScreen } from "./archived-screen";
import { RecoveryTabScreen } from "./recovery-tab-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

const behaviour = (name: string, emoji: string): BehaviourInput => ({
  name,
  emoji,
  startedOn: "2026-11-01",
  history: null,
  wins: [],
});

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const svc = getRecoveryService(host.contextFor("recovery"));
  const boot = () => Promise.resolve(services);
  return { svc, boot };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("ArchivedScreen", () => {
  it("lists only archived behaviours, each with Unarchive", async () => {
    const { svc, boot } = await setup();
    await svc.create(behaviour("Alcohol", "🍷"));
    const nails = await svc.create(behaviour("Nail biting", "💅"));
    await svc.setArchived(nails.id, true);
    await render(
      <AppProvider boot={boot}>
        <ArchivedScreen />
      </AppProvider>,
    );

    expect(await screen.findByText("💅 Nail biting")).toBeTruthy();
    expect(screen.queryByText("🍷 Alcohol")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Unarchive Nail biting" })).toHaveLength(1);
  });

  it("Unarchive moves it back to the tab", async () => {
    const { svc, boot } = await setup();
    const nails = await svc.create(behaviour("Nail biting", "💅"));
    await svc.setArchived(nails.id, true);
    await render(
      <AppProvider boot={boot}>
        <RecoveryTabScreen />
        <ArchivedScreen />
      </AppProvider>,
    );
    expect(await screen.findByText("Archived (1)")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Unarchive Nail biting" }));

    expect(await screen.findByText("In recovery since Nov 1 · 31 days")).toBeTruthy();
    expect(screen.getByText("💅 Nail biting")).toBeTruthy();
    expect(screen.queryByText(/Archived \(/)).toBeNull();
    expect(screen.getByText(ARCHIVED_EMPTY_COPY)).toBeTruthy();
    expect((await svc.get(nails.id))?.archivedAt).toBeNull();
    await act(async () => undefined);
  });

  it("says so calmly when nothing is archived", async () => {
    const { boot } = await setup();
    await render(
      <AppProvider boot={boot}>
        <ArchivedScreen />
      </AppProvider>,
    );
    expect(await screen.findByText(ARCHIVED_EMPTY_COPY)).toBeTruthy();
  });
});
