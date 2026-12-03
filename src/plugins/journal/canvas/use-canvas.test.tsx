import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { getJournalService } from "../journal-service";
import { getCanvasService } from "./canvas-service";
import { useCanvasDay } from "./use-canvas";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

jest.mock("@/core/notifications/notifier", () => ({
  expoNotifier: {
    permission: jest.fn().mockResolvedValue("undetermined"),
    request: jest.fn().mockResolvedValue("granted"),
    scheduleDaily: jest.fn().mockResolvedValue(undefined),
    scheduleAt: jest.fn().mockResolvedValue(undefined),
    scheduleManyAt: jest.fn().mockResolvedValue(undefined),
    scheduledIds: jest.fn().mockResolvedValue([]),
    cancel: jest.fn().mockResolvedValue(undefined),
    cancelByPrefix: jest.fn().mockResolvedValue(undefined),
  },
}));

const DAY = "2026-05-10";

function Probe({ day }: { day: string }) {
  const canvas = useCanvasDay(day);
  return <Text>{canvas ? `${canvas.day}: ${canvas.frames.length} frames` : "loading"}</Text>;
}

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("journal");
  const lookup = (id: string) => host.entryType(id);
  const journal = getJournalService(ctx, lookup);
  const canvas = getCanvasService(ctx, lookup);
  const tree = (day: string) => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <Probe day={day} />
    </AppProvider>
  );
  return { journal, canvas, tree };
}

describe("useCanvasDay", () => {
  it("loads on mount and reloads when the journal or the canvas notifies", async () => {
    const { journal, canvas, tree } = await setup();
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "One" }, photoIds: [] });
    await render(tree(DAY));
    expect(await screen.findByText(`${DAY}: 1 frames`)).toBeTruthy();

    await act(() => journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Two" }, photoIds: [] }).then(() => undefined));
    expect(await screen.findByText(`${DAY}: 2 frames`)).toBeTruthy();

    const load = jest.spyOn(canvas, "load");
    await act(() => canvas.setView("canvas"));
    expect(load).toHaveBeenCalledWith(DAY, expect.any(Number));
    load.mockRestore();
  });

  it("drops a result that a newer load overtook, and shows nothing for a day not loaded yet", async () => {
    const { journal, canvas, tree } = await setup();
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "One" }, photoIds: [] });
    const real = canvas.load.bind(canvas);
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const load = jest
      .spyOn(canvas, "load")
      .mockImplementationOnce(async (day, units) => {
        const stale = await real(day, units);
        await held;
        return { ...stale, frames: [] };
      });
    const view = await render(tree(DAY));
    // A second load starts (the journal changed) and finishes first.
    await act(() => journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Two" }, photoIds: [] }).then(() => undefined));
    expect(await screen.findByText(`${DAY}: 2 frames`)).toBeTruthy();
    await act(async () => release());
    expect(screen.getByText(`${DAY}: 2 frames`)).toBeTruthy();

    await view.rerender(tree("2026-05-11"));
    expect(await screen.findByText("2026-05-11: 0 frames")).toBeTruthy();
    load.mockRestore();
  });
});
