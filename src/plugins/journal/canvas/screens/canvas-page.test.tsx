import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PixelRatio, StyleSheet } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { dayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { tokens } from "@/theme/tokens";
import { getJournalService } from "../../journal-service";
import { createCanvasService } from "../canvas-service";
import { applyPinch } from "../geometry";
import type { CanvasDay, CanvasItem } from "../types";
import { CanvasPage } from "./canvas-page";

const mockSizes: string[] = [];
jest.mock("@/core/media/use-media-uri", () => {
  const actual = jest.requireActual<typeof import("@/core/media/use-media-uri")>("@/core/media/use-media-uri");
  return {
    ...actual,
    useMediaUri: (id: string, size: string) => {
      mockSizes.push(size);
      return actual.useMediaUri(id, size as never);
    },
  };
});

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const today = () => dayKey(new Date());

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("journal");
  const journal = getJournalService(ctx, (id) => host.entryType(id));
  const canvas = createCanvasService(ctx, (id) => host.entryType(id));
  const boot = () => Promise.resolve(services);
  const show = async (day: CanvasDay, props: Partial<React.ComponentProps<typeof CanvasPage>> = {}) => {
    const view = await render(
      <AppProvider boot={boot}>
        <CanvasPage day={day} widthPx={400} {...props} />
      </AppProvider>,
    );
    await screen.findByTestId("canvas-page");
    return view;
  };
  return { core, host, journal, canvas, show };
}

async function gameDay() {
  const t = await setup();
  const m1 = (await t.core.media.importImage("file:///cache/a.jpg")).id;
  const m2 = (await t.core.media.importImage("file:///cache/b.jpg")).id;
  const entry = await t.journal.create({
    day: today(),
    typeId: "journal.game",
    fields: { game: "Celeste", rating: 4, remember: "A note about today" },
    photoIds: [m1, m2],
  });
  const day = await t.canvas.load(today());
  return { ...t, entry, day };
}

function flat(id: string) {
  return StyleSheet.flatten(screen.getByTestId(id).props.style);
}

const pinched = (i: CanvasItem, k: number): CanvasItem => ({ ...i, ...applyPinch(i, k) });

/** The stars' icon size and the gap between them, in px. */
function stars() {
  type Node = { type: string; props: { style?: unknown }; children: (Node | string)[] };
  const row = screen.getByLabelText(/of 5 stars/) as unknown as Node;
  const icons: Node[] = [];
  const walk = (n: Node | string) => {
    if (typeof n === "string") return;
    if (n.type === "Text") icons.push(n);
    n.children.forEach(walk);
  };
  walk(row);
  const sizes = new Set(icons.map((n) => StyleSheet.flatten(n.props.style as never).fontSize as number));
  expect(sizes.size).toBe(1);
  return { size: [...sizes][0], gap: StyleSheet.flatten(row.props.style as never).gap as number, count: icons.length };
}

/** The font size of each link chip's text, in px. */
function chipFonts() {
  return screen.getAllByText(/Piano|Walk/).map((n) => StyleSheet.flatten(n.props.style).fontSize as number);
}

async function linksDay() {
  const t = await setup();
  const entry = await t.journal.create({
    day: today(),
    typeId: "journal.day",
    fields: { text: "A walk, then piano" },
    photoIds: [],
    links: [
      { pluginId: "habits", refId: "h1", label: "Walk", emoji: "🚶" },
      { pluginId: "habits", refId: "h2", label: "Piano", emoji: "🎹" },
    ],
  });
  const day = await t.canvas.load(today());
  const links = day.items.find((i) => i.kind === "links")!;
  return { ...t, entry, day, links };
}

describe("CanvasPage", () => {
  it("renders title, note and photos, and skips hidden items", async () => {
    const { day, show } = await gameDay();
    const note = day.items.find((i) => i.kind === "field" && i.source === "remember")!;
    const view = await show(day);
    expect(await screen.findByText("Celeste")).toBeTruthy();
    expect(screen.getByText("A note about today")).toBeTruthy();
    expect(await screen.findAllByTestId("media-image")).toHaveLength(2);
    await view.unmount();
    await show({ ...day, items: day.items.map((i) => (i.id === note.id ? { ...i, hidden: true } : i)) });
    expect(await screen.findByText("Celeste")).toBeTruthy();
    expect(screen.queryByText("A note about today")).toBeNull();
  });

  it("positions relative to widthPx", async () => {
    const { day, show } = await gameDay();
    const item = { ...day.items.find((i) => i.kind === "field" && i.source === "remember")!, x: 0.25 };
    const d = { ...day, items: [item] };
    const view = await show(d);
    expect(flat(`canvas-item-${item.id}`).left).toBe(100);
    await view.unmount();
    await show(d, { widthPx: 800 });
    expect(flat(`canvas-item-${item.id}`).left).toBe(200);
  });

  it("renders nothing for an emptied field", async () => {
    const { day, show, entry } = await gameDay();
    const item = day.items.find((i) => i.kind === "field" && i.source === "remember")!;
    const emptied = { ...day, entries: { ...day.entries, [entry.id]: { ...entry, fields: { ...entry.fields, remember: "" } } } };
    await show(emptied);
    expect(screen.queryByTestId(`canvas-item-${item.id}`)).toBeNull();
  });

  it("crops: scales so crop.w fills the width and translates the content", async () => {
    const { day, show } = await gameDay();
    const item = { ...day.items.find((i) => i.kind === "field" && i.source === "remember")!, x: 0.25 };
    const crop = { x: 0.04, y: 0.1, w: 0.92, h: 0.5 };
    await show({ ...day, items: [item] }, { crop });
    const pagePx = 400 / 0.92;
    const outer = StyleSheet.flatten(screen.getByTestId("canvas-page").props.style);
    expect(outer.overflow).toBe("hidden");
    expect(outer.width).toBe(400);
    expect(outer.height).toBeCloseTo(217.39, 1);
    const content = screen.getByTestId("canvas-page").children[0] as unknown as { props: { style: object } };
    const t = (StyleSheet.flatten(content.props.style as never) as { transform: { translateX?: number; translateY?: number }[] }).transform;
    expect(t[0].translateX).toBeCloseTo(-17.39, 1);
    expect(t[1].translateY).toBeCloseTo(-43.48, 1);
    expect(pagePx).toBeCloseTo(434.78, 1);
    expect(flat(`canvas-item-${item.id}`).left).toBeCloseTo(0.25 * pagePx, 5);
  });

  it("frame label hidden from TalkBack", async () => {
    const { day, show, host } = await gameDay();
    await show(day);
    const name = host.entryType("journal.game")!.name;
    expect(screen.getByText(name).props.importantForAccessibility).toBe("no");
  });

  it("crop hides the frame label", async () => {
    const { day, show, host } = await gameDay();
    const frame = day.frames[0];
    const name = host.entryType("journal.game")!.name;
    const crop = { x: 0, y: frame.y, w: 1, h: frame.h };
    await show(day, { crop });
    expect(screen.getByTestId(`canvas-frame-${frame.entryId}`)).toBeTruthy();
    expect(screen.queryByText(name)).toBeNull();
  });

  it("crops: leaves out frames and items wholly outside the crop, so TalkBack reads only what shows", async () => {
    const { day, show } = await gameDay();
    const note = day.items.find((i) => i.kind === "field" && i.source === "remember")!;
    const frame = day.frames[0];
    const crop = { x: 0.04, y: 2, w: 0.92, h: 0.5 };
    const inside = { ...note, id: "inside", x: 0.3, y: 2.1, w: 0.3, h: 0.1, rotation: 0 };
    // Crosses the crop's bottom edge: partly shown, so kept.
    const crossing = { ...note, id: "crossing", x: 0.3, y: 2.45, w: 0.3, h: 0.1, rotation: 0 };
    // Unrotated it would end above the crop; turned 90° its bounds reach into it.
    const turned = { ...note, id: "turned", x: 0.3, y: 1.86, w: 0.4, h: 0.1, rotation: 90 };
    const below = { ...note, id: "below", x: 0.3, y: 2.6, w: 0.3, h: 0.1, rotation: 0 };
    const above = { ...note, id: "above", x: 0.3, y: 1.5, w: 0.3, h: 0.1, rotation: 0 };
    await show({ ...day, height: 3, items: [inside, crossing, turned, below, above] }, { crop });
    expect(screen.getByTestId("canvas-item-inside")).toBeTruthy();
    expect(screen.getByTestId("canvas-item-crossing")).toBeTruthy();
    expect(screen.getByTestId("canvas-item-turned")).toBeTruthy();
    expect(screen.queryByTestId("canvas-item-below")).toBeNull();
    expect(screen.queryByTestId("canvas-item-above")).toBeNull();
    // The day's frame sits near the top of the page, far above the crop.
    expect(frame.y + frame.h).toBeLessThan(crop.y);
    expect(screen.queryByTestId(`canvas-frame-${frame.entryId}`)).toBeNull();
  });

  it("reports text height in page units", async () => {
    const { day, show } = await gameDay();
    const item = day.items.find((i) => i.kind === "field" && i.source === "remember")!;
    const onTextHeight = jest.fn();
    await show(day, { onTextHeight });
    const node = await screen.findByTestId(`canvas-item-${item.id}`);
    await act(async () => {
      fireEvent(node, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 80 } } });
    });
    expect(onTextHeight).toHaveBeenCalledWith(item.id, 80 / 400);
  });

  it("sizes a rating's stars from the item's font and the page width, so a pinch ×2 doubles them", async () => {
    const { day, show } = await gameDay();
    const rating = day.items.find((i) => i.kind === "field" && i.style.role === "rating")!;
    let view = await show({ ...day, items: [rating] });
    const before = stars();
    expect(before.count).toBe(5);
    expect(before.size).toBeCloseTo(rating.font! * 400, 6);
    await view.unmount();
    view = await show({ ...day, items: [pinched(rating, 2)] });
    const after = stars();
    expect(after.size).toBeCloseTo(before.size * 2, 6);
    expect(after.gap).toBeCloseTo(before.gap * 2, 6);
    await view.unmount();
    // The same item on a page twice as wide looks the same: everything doubles.
    await show({ ...day, items: [rating] }, { widthPx: 800 });
    expect(stars().size).toBeCloseTo(before.size * 2, 6);
  });

  it("fits a rating's row of stars inside a narrow item", async () => {
    const { day, show } = await gameDay();
    const rating = { ...day.items.find((i) => i.kind === "field" && i.style.role === "rating")!, w: 0.15 };
    await show({ ...day, items: [rating] });
    const { size, gap } = stars();
    expect(size).toBeLessThan(rating.font! * 400);
    expect(5 * size + 4 * gap).toBeLessThanOrEqual(0.15 * 400 + 1e-6);
  });

  it("sizes link chips from the item's font and the page width, so a pinch ×2 doubles them", async () => {
    const { day, links: full, show } = await linksDay();
    // Narrow enough that twice as wide stays within the clamp.
    const links = { ...full, w: 0.4 };
    let view = await show({ ...day, items: [links] });
    const before = chipFonts();
    expect(before).toHaveLength(2);
    for (const f of before) expect(f).toBeCloseTo(links.font! * 400, 6);
    await view.unmount();
    view = await show({ ...day, items: [pinched(links, 2)] });
    for (const f of chipFonts()) expect(f).toBeCloseTo(before[0] * 2, 6);
  });

  it("lets a links item grow to its chips and reports its height in page units (D6)", async () => {
    const { day, links, show } = await linksDay();
    const onTextHeight = jest.fn();
    await show({ ...day, items: [links] }, { onTextHeight });
    const node = screen.getByTestId(`canvas-item-${links.id}`);
    expect(flat(`canvas-item-${links.id}`).height).toBeUndefined();
    await act(async () => {
      fireEvent(node, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 60 } } });
    });
    expect(onTextHeight).toHaveBeenCalledWith(links.id, 60 / 400);
  });

  it("uses only token colours", async () => {
    const { day, show } = await gameDay();
    await show(day);
    await screen.findByText("A note about today");
    const allowed = new Set<string>(Object.values(tokens.light).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v).flatMap((x) => (typeof x === "string" ? [x] : Object.values(x))))));
    const bad: string[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== "object") return;
      const node = n as { type?: string; props?: { style?: unknown }; children?: unknown[] };
      const st = StyleSheet.flatten(node.props?.style as never) as Record<string, unknown> | undefined;
      for (const k of ["color", "backgroundColor", "borderColor"]) {
        const v = st?.[k];
        if (typeof v === "string" && !allowed.has(v) && node.type !== "RNSVGSvgView") bad.push(`${k}:${v}:${node.type}`);
      }
      (node.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    expect(bad).toEqual([]);
  });

  it("picks thumb up to 640 device px wide and full above (D9)", async () => {
    const { day, show } = await gameDay();
    const photo = { ...day.items.find((i) => i.kind === "photo")!, w: 0.4 };
    const d = { ...day, items: [photo] };
    const ratio = jest.spyOn(PixelRatio, "get");
    try {
      ratio.mockReturnValue(4); // 0.4 * 400 * 4 = 640
      mockSizes.length = 0;
      const view = await show(d);
      expect(new Set(mockSizes)).toEqual(new Set(["thumb"]));
      await view.unmount();
      ratio.mockReturnValue(4.1); // 656
      mockSizes.length = 0;
      await show(d);
      expect(new Set(mockSizes)).toEqual(new Set(["full"]));
    } finally {
      ratio.mockRestore();
    }
  });

  it("only GIFs overlapping `visible` animate", async () => {
    const { day, show } = await gameDay();
    const gif = (id: string, y: number): CanvasItem => ({
      ...day.items.find((i) => i.kind === "photo")!,
      id,
      kind: "gif",
      source: "m-gif",
      style: {},
      x: 0.1,
      y,
      w: 0.4,
      h: 0.3,
    });
    const near = { ...day, items: [gif("near", 0.2)] };
    const far = { ...day, items: [gif("far", 2)] };
    const visible = { top: 0, bottom: 1 };
    mockSizes.length = 0;
    const view = await show(near, { visible });
    expect(new Set(mockSizes)).toEqual(new Set(["full"]));
    await view.unmount();
    mockSizes.length = 0;
    const view2 = await show(far, { visible });
    expect(new Set(mockSizes)).toEqual(new Set(["thumb"]));
    await view2.unmount();
    mockSizes.length = 0;
    await show(far); // no window given: animates
    expect(new Set(mockSizes)).toEqual(new Set(["full"]));
  });
});
