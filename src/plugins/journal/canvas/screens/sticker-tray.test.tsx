import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import type { AppSettings } from "@/core/settings/app-settings";
import type { StickerDef, StickerSource } from "@/core/stickers/types";
import { tokens } from "@/theme/tokens";
import { StickerTray } from "./sticker-tray";

const mockStore = new Map<string, string>();
const mockSettings: AppSettings = {
  get: async (k) => mockStore.get(k) ?? null,
  set: async (k, v) => void mockStore.set(k, v),
  delete: async (k) => void mockStore.delete(k),
  setMany: async () => undefined,
};
let mockSources: StickerSource[] = [];
const mockCtx = { settings: mockSettings, plugins: { stickerSources: () => mockSources } };
jest.mock("@/core/app-provider", () => ({ usePluginContext: () => mockCtx }));

const DAY = "2026-05-10";
const source = (defs: StickerDef[], enabled = true, pluginId = "gamification"): StickerSource => ({
  pluginId,
  enabled,
  list: async () => defs,
});

beforeEach(() => {
  mockStore.clear();
  mockSources = [];
});

const show = async (onPick = jest.fn()) => {
  await render(<StickerTray visible day={DAY} onPick={onPick} onClose={jest.fn()} />);
  return onPick;
};

describe("StickerTray", () => {
  it("Pack tab shows Recent first when there are recents", async () => {
    mockStore.set("sticker.recent", JSON.stringify([{ emoji: "🌻", label: "Sunflower" }]));
    await show();
    expect(await screen.findByText("Recent")).toBeTruthy();
    expect(screen.getAllByLabelText("Sticker, Sunflower")).toHaveLength(2);
    expect(screen.getByText("Nature")).toBeTruthy();
  });

  it("tapping a pack sticker picks it with source null and remembers it", async () => {
    const onPick = await show();
    await fireEvent.press(screen.getByLabelText("Sticker, Blossom"));
    expect(onPick).toHaveBeenCalledWith({ emoji: "🌸", label: "Blossom", source: null });
    await waitFor(() => expect(JSON.parse(mockStore.get("sticker.recent") ?? "[]")[0]).toEqual({ emoji: "🌸", label: "Blossom" }));
  });

  it("Achievements shows 'Earned this day' first, tier rings, picks with source = id and tier", async () => {
    mockSources = [
      source([
        { id: "old", emoji: "🥉", label: "Old one", tier: "bronze", day: "2026-05-01" },
        { id: "new", emoji: "🥇", label: "Fresh one", tier: "gold", day: DAY },
      ]),
    ];
    const onPick = await show();
    await fireEvent.press(screen.getByLabelText("Achievements"));
    const fresh = await screen.findByLabelText("Sticker, Fresh one (gold)");
    expect(screen.getByLabelText("Sticker, Old one (bronze)")).toBeTruthy();
    expect(screen.getByText("Earned this day")).toBeTruthy();
    expect(screen.getByText("Earlier")).toBeTruthy();
    expect(screen.getByTestId("tier-ring-new")).toHaveStyle({ borderColor: tokens.light.tiers.gold });
    await fireEvent.press(fresh);
    expect(onPick).toHaveBeenCalledWith({ emoji: "🥇", label: "Fresh one", source: "new", tier: "gold" });
  });

  it("the Pack and Achievements tabs say which one is selected", async () => {
    await show();
    expect(screen.getByLabelText("Pack").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText("Achievements").props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByLabelText("Achievements"));
    expect(screen.getByLabelText("Pack").props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByLabelText("Achievements").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("no enabled source shows the calm line", async () => {
    await show();
    await fireEvent.press(screen.getByLabelText("Achievements"));
    expect(await screen.findByText("Achievements you unlock show up here.")).toBeTruthy();
  });

  it("a disabled source's stickers are not listed, and a failing source is skipped", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    mockSources = [
      source([{ id: "x", emoji: "🥇", label: "Hidden", tier: "gold" }], false),
      { pluginId: "bad", enabled: true, list: () => Promise.reject(new Error("no")) },
      source([{ id: "y", emoji: "🥈", label: "Shown", tier: "silver" }], true, "other"),
    ];
    await show();
    await fireEvent.press(screen.getByLabelText("Achievements"));
    expect(await screen.findByLabelText("Sticker, Shown (silver)")).toBeTruthy();
    expect(screen.queryByLabelText("Sticker, Hidden (gold)")).toBeNull();
  });
});
