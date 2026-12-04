import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { dayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { tokens } from "@/theme/tokens";
import { getJournalService } from "../../journal-service";
import { ENTRY_MISSING_COPY } from "../../screens/entry-detail-screen";
import { getCanvasService } from "../canvas-service";
import { FrameScreen } from "./frame-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockRouter = { dismissTo: jest.fn() };
const mockTitle = jest.fn();
jest.mock("expo-router", () => ({
  router: { dismissTo: (...a: unknown[]) => mockRouter.dismissTo(...a) },
  Stack: { Screen: ({ options }: { options: { title: string } }) => (mockTitle(options.title), null) },
}));

const today = () => dayKey(new Date());

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("journal");
  const journal = getJournalService(ctx, (id) => host.entryType(id));
  const canvas = getCanvasService(ctx, (id) => host.entryType(id));
  const view = (id: string) =>
    render(
      <AppProvider boot={() => Promise.resolve(services)}>
        <FrameScreen id={id} />
      </AppProvider>,
    );
  return { core, journal, canvas, view };
}

beforeEach(() => {
  mockRouter.dismissTo.mockClear();
  mockTitle.mockClear();
});

describe("FrameScreen", () => {
  it("shows the entry's frame cropped to its size, with its title and photos", async () => {
    const { core, journal, canvas, view } = await setup();
    const m1 = (await core.media.importImage("file:///cache/a.jpg")).id;
    const entry = await journal.create({
      day: today(),
      typeId: "journal.game",
      fields: { game: "Celeste", rating: 4 },
      photoIds: [m1],
    });
    const day = await canvas.load(today());
    const frame = day.frames.find((f) => f.entryId === entry.id)!;
    await view(entry.id);

    expect(await screen.findByText("Celeste")).toBeTruthy();
    expect(await screen.findAllByTestId("media-image")).toHaveLength(1);
    expect(mockTitle).toHaveBeenLastCalledWith("Game cleared");
    const outer = StyleSheet.flatten(screen.getByTestId("canvas-page").props.style);
    expect(outer.overflow).toBe("hidden");
    const width = Dimensions.get("window").width - 2 * tokens.space.lg;
    expect(outer.width).toBe(width);
    expect(outer.height).toBeCloseTo((frame.h / frame.w) * width, 5);
  });

  it("shows the missing copy for an unknown id", async () => {
    const { view } = await setup();
    await view("nope");
    expect(await screen.findByText(ENTRY_MISSING_COPY)).toBeTruthy();
  });

  it("Open the day's canvas saves the view and opens that day", async () => {
    const { journal, canvas, view } = await setup();
    const e = await journal.create({ day: "2026-01-05", typeId: "journal.day", fields: { text: "Hi" }, photoIds: [] });
    await view(e.id);
    await act(async () => undefined);
    await fireEvent.press(await screen.findByLabelText("Open the day's canvas"));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/", params: { day: "2026-01-05" } }));
    expect(await canvas.view()).toBe("canvas");
  });
});
