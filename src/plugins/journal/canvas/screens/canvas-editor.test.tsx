import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import { GestureHandlerRootView, State } from "react-native-gesture-handler";
import { createGestureController, fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { tokens } from "@/theme/tokens";
import { getJournalService } from "../../journal-service";
import { MediaNotGifError, MediaTooLargeError } from "@/core/media/types";
import { pickGif, pickImages } from "../../pick-images";
import { getCanvasService } from "../canvas-service";
import { itemAt } from "../geometry";
import { CanvasEditor, EMPTY_CANVAS_COPY } from "./canvas-editor";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

let mockLocked = false;
jest.mock("@/screens/lock", () => ({
  useAppLock: () => ({ locked: mockLocked, withSystemPrompt: <T,>(p: () => Promise<T>) => p() }),
}));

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

jest.mock("../../pick-images", () => ({ pickImages: jest.fn(), pickGif: jest.fn() }));
const mockGif = pickGif as jest.MockedFunction<typeof pickGif>;
const mockPick = pickImages as jest.MockedFunction<typeof pickImages>;

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const DAY = "2026-05-10";
const OTHER_DAY = "2026-05-11";

const window = Dimensions.get("window");
beforeAll(() => {
  // A 400px-wide window: 40px of finger travel is 0.1 page units.
  Dimensions.set({ window: { width: 400, height: 800, scale: 1, fontScale: 1 } });
});
afterAll(() => {
  Dimensions.set({ window });
});

beforeEach(() => {
  mockLocked = false;
  mockPush.mockClear();
  mockPick.mockReset();
  mockGif.mockReset();
});

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("journal");
  const lookup = (id: string) => host.entryType(id);
  const journal = getJournalService(ctx, lookup);
  const canvas = getCanvasService(ctx, lookup);
  const tree = (day = DAY, onDrawingChange?: (drawing: boolean) => void) => (
    <GestureHandlerRootView>
      <AppProvider boot={() => Promise.resolve(services)}>
        <CanvasEditor day={day} onDrawingChange={onDrawingChange} />
      </AppProvider>
    </GestureHandlerRootView>
  );
  const show = async (day = DAY, onDrawingChange?: (drawing: boolean) => void) => {
    await render(tree(day, onDrawingChange));
    await screen.findByTestId("canvas-page");
  };
  /** Reads the stored item back; the service runs calls in order, so this waits for any write before it. */
  const item = async (id: string) => (await canvas.load(DAY)).items.find((i) => i.id === id);
  return { journal, canvas, tree, show, item, media: core.media, db: ctx.db };
}

const gesture = (testID: string, events: Parameters<typeof fireGestureHandler>[1] = []) =>
  act(async () => fireGestureHandler(getByGestureTestId(testID), events));

const tap = (id: string) => gesture(`canvas-tap-${id}`);

const press = async (label: string) => {
  await fireEvent.press(screen.getByLabelText(label));
};

/** The page's own views are hidden from TalkBack (each item's labelled box stands in for it). */
const HIDDEN = { includeHiddenElements: true };

/** Lets the reload after a write arrive. */
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

/** testIDs in drawing order: a later view draws (and is hit) above an earlier one. */
function drawOrder(): string[] {
  const ids: string[] = [];
  type Node = { props: Record<string, unknown>; children: (Node | string)[] | null };
  const walk = (n: Node | Node[] | string | null) => {
    if (!n || typeof n === "string") return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n.props.testID === "string") ids.push(n.props.testID);
    n.children?.forEach(walk);
  };
  walk(screen.toJSON() as Node | Node[] | null);
  return ids;
}

// Structural tests read Gesture Handler 3's Jest internals: a detector's host view carries `handlerTags`,
// and the handler from `getByGestureTestId` has `handlerTag`, `config` (`maxDist`) and `gestureRelations`
// (`simultaneousHandlers`, `waitFor`). After a Gesture Handler upgrade, check these names first.
describe("CanvasEditor", () => {
  it("shows the calm empty-page copy on a blank day", async () => {
    const { show } = await setup();
    await show();
    expect(screen.getByText(EMPTY_CANVAS_COPY)).toBeTruthy();
    expect(EMPTY_CANVAS_COPY).toBe("A blank page. Add an entry, a note or a photo.");
  });

  it("tapping an item shows the selection bar; tapping the paper hides it", async () => {
    const { canvas, show } = await setup();
    const note = await canvas.addText(DAY, "Tea on the step", { x: 0.5, y: 0.3 });
    await show();
    expect(screen.queryByText(EMPTY_CANVAS_COPY)).toBeNull();
    expect(screen.queryByLabelText("To front")).toBeNull();
    await tap(note.id);
    expect(screen.getByLabelText("To front")).toBeTruthy();
    await gesture("canvas-tap-paper");
    expect(screen.queryByLabelText("To front")).toBeNull();
  });

  it("selecting an item by tap gives its drag a new detector instead of handing it the tap's", async () => {
    const { canvas, show } = await setup();
    const note = await canvas.addText(DAY, "Drag me", { x: 0.5, y: 0.3 });
    await show();
    // The host view each detector renders, found by the handler it carries.
    type Host = { props: { handlerTags?: number[] }; children: (Host | string)[] };
    const detectorOf = (testID: string) => {
      const tag = getByGestureTestId(testID).handlerTag;
      const find = (n: Host | string): Host | undefined => {
        if (typeof n === "string") return undefined;
        if (n.props.handlerTags?.includes(tag)) return n;
        for (const c of n.children) {
          const hit = find(c);
          if (hit) return hit;
        }
        return undefined;
      };
      return find(screen.root as unknown as Host);
    };
    const tapDetector = detectorOf(`canvas-tap-${note.id}`);
    expect(tapDetector).toBeDefined();
    await tap(note.id);
    // On the device a detector that switched from the tap to the drag never got a touch again, so an item
    // selected by a tap couldn't be dragged (one selected as it was added could).
    const panDetector = detectorOf("canvas-pan");
    expect(panDetector).toBeDefined();
    expect(panDetector).not.toBe(tapDetector);
  });

  it("a finger that slides is not a tap: every select or deselect tap gives up past a short distance", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const note = await canvas.addText(DAY, "Sideways", { x: 0.5, y: 1.2 });
    await show();
    await tap(`frame-${entry.id}`);
    // On the device a sideways swipe across an item selected it (a tap has no distance limit by default).
    for (const id of ["canvas-tap-paper", `canvas-tap-${note.id}`, `canvas-tap-frame-${entry.id}`, "canvas-tap-frame-surface"]) {
      // The hook hands it to the native handler as maxDist (points).
      const max = (getByGestureTestId(id).config as { maxDist?: number }).maxDist;
      expect({ id, max }).toEqual({ id, max: expect.any(Number) });
      expect(max).toBeGreaterThan(0);
      expect(max).toBeLessThanOrEqual(16);
    }
  });

  it("To front puts the lower of two overlapping items on top", async () => {
    const { canvas, show, item } = await setup();
    const lower = await canvas.addText(DAY, "Lower", { x: 0.5, y: 0.3 });
    const upper = await canvas.addText(DAY, "Upper", { x: 0.5, y: 0.3 });
    await show();
    await tap(lower.id);
    await press("To front");
    expect((await item(lower.id))!.z).toBeGreaterThan((await item(upper.id))!.z);
    await settle();
    await press("To back");
    expect((await item(lower.id))!.z).toBeLessThan((await item(upper.id))!.z);
  });

  it("hides a linked item, and the frame's Show hidden brings it back", async () => {
    const { journal, show, item, canvas } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const linked = (await canvas.load(DAY)).items.find((i) => i.entryId === entry.id)!;
    await show();
    expect(screen.getByTestId(`canvas-item-${linked.id}`, HIDDEN)).toBeTruthy();
    await tap(linked.id);
    expect(screen.queryByLabelText("Delete")).toBeNull();
    await press("Hide");
    expect((await item(linked.id))!.hidden).toBe(true);
    await settle();
    expect(screen.queryByTestId(`canvas-item-${linked.id}`, HIDDEN)).toBeNull();
    expect(screen.queryByLabelText("To front")).toBeNull();

    await tap(`frame-${entry.id}`);
    await press("Show hidden (1)");
    expect((await item(linked.id))!.hidden).toBe(false);
    await settle();
    expect(screen.getByTestId(`canvas-item-${linked.id}`, HIDDEN)).toBeTruthy();
    expect(screen.queryByLabelText("Show hidden (1)")).toBeNull();
  });

  it("deletes a day item only after asking", async () => {
    const { canvas, show, item } = await setup();
    const note = await canvas.addText(DAY, "A passing thought", { x: 0.5, y: 0.3 });
    await show();
    expect(screen.getByTestId(`canvas-item-${note.id}`, HIDDEN)).toBeTruthy();
    await tap(note.id);
    expect(screen.queryByLabelText("Hide")).toBeNull();
    await press("Delete");
    expect(screen.getByText("Delete this from the page?")).toBeTruthy();
    await press("Keep it");
    expect(screen.queryByText("Delete this from the page?")).toBeNull();
    expect(await item(note.id)).toBeDefined();
    await press("Delete");
    await press("Delete");
    expect(await item(note.id)).toBeUndefined();
    await settle();
    expect(screen.queryByTestId(`canvas-item-${note.id}`, HIDDEN)).toBeNull();
    expect(screen.queryByLabelText("To front")).toBeNull();
  });

  it("a one-finger pan moves the selected item by pixels / width and marks it touched", async () => {
    const { canvas, show, item } = await setup();
    const note = await canvas.addText(DAY, "Moving", { x: 0.5, y: 0.3 });
    await show();
    await tap(note.id);
    await gesture("canvas-pan", [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: 40, translationY: 80 },
      { state: State.END, translationX: 40, translationY: 80 },
    ]);
    const moved = (await item(note.id))!;
    expect(moved.x).toBeCloseTo(note.x + 0.1, 6);
    expect(moved.y).toBeCloseTo(note.y + 0.2, 6);
    expect(moved.touched).toBe(true);
  });

  it("the pan does nothing while nothing is selected", async () => {
    const { canvas, show, item } = await setup();
    const note = await canvas.addText(DAY, "Still", { x: 0.5, y: 0.3 });
    await show();
    await gesture("canvas-pan", [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: 40, translationY: 80 },
      { state: State.END, translationX: 40, translationY: 80 },
    ]);
    expect(await item(note.id)).toMatchObject({ x: note.x, y: note.y, touched: false });
  });

  it("pinch and twist together scale and rotate the selected item", async () => {
    const { canvas, show, item } = await setup();
    const note = await canvas.addText(DAY, "Bigger", { x: 0.5, y: 0.3 });
    await show();
    await tap(note.id);
    const pinch = createGestureController("canvas-pinch");
    const rotate = createGestureController("canvas-rotate");
    await act(async () => {
      pinch.begin();
      rotate.begin();
      pinch.activate({ scale: 2 });
      rotate.activate({ rotation: Math.PI / 2 });
      pinch.end({ scale: 2 });
      rotate.end({ rotation: Math.PI / 2 });
    });
    const after = (await item(note.id))!;
    expect(after.w).toBeCloseTo(note.w * 2, 6);
    expect(after.rotation).toBeCloseTo(note.rotation + 90, 6);
    expect(after.touched).toBe(true);
  });

  it("pinch and twist run alongside the page scroll, so a scroll that starts first never cancels them", async () => {
    const { show } = await setup();
    await show();
    // On the device a second finger that lands a moment after the first lost the pinch to the scroll.
    const scroll = getByGestureTestId("canvas-scroll") as unknown as { gestureRelations: { simultaneousHandlers: number[]; waitFor: number[] } };
    const { simultaneousHandlers, waitFor } = scroll.gestureRelations;
    expect(simultaneousHandlers).toEqual(
      expect.arrayContaining([getByGestureTestId("canvas-pinch").handlerTag, getByGestureTestId("canvas-rotate").handlerTag]),
    );
    // A one-finger drag on the selection still wins over the scroll.
    expect(waitFor).toEqual(expect.arrayContaining([getByGestureTestId("canvas-pan").handlerTag]));
  });

  it("holds the page still while two fingers pinch or twist, and lets it scroll again after", async () => {
    const { canvas, show } = await setup();
    const note = await canvas.addText(DAY, "Still", { x: 0.5, y: 0.3 });
    await show();
    await tap(note.id);
    // On the device the page followed one of the two fingers, so it drifted under a pinch or twist.
    const scrolls = () => screen.getByTestId("canvas-scroll").props.scrollEnabled !== false;
    expect(scrolls()).toBe(true);
    const pinch = createGestureController("canvas-pinch");
    const rotate = createGestureController("canvas-rotate");
    await act(async () => {
      pinch.begin();
      rotate.begin();
      pinch.activate({ scale: 1.5 });
      rotate.activate({ rotation: 0.2 });
    });
    expect(scrolls()).toBe(false);
    await act(async () => {
      pinch.end({ scale: 1.5 });
    });
    expect(scrolls()).toBe(false);
    await act(async () => {
      rotate.end({ rotation: 0.2 });
    });
    expect(scrolls()).toBe(true);
  });

  describe("a pinch whose end never arrives", () => {
    // On a device a gesture disabled mid-pinch (by a lock or a day change) may never report its end. The
    // page must not stay locked, and later pinches must still be saved.
    const strand = async (noteId: string) => {
      await tap(noteId);
      const pinch = createGestureController("canvas-pinch");
      const rotate = createGestureController("canvas-rotate");
      await act(async () => {
        pinch.begin();
        rotate.begin();
        pinch.activate({ scale: 1.5 });
        rotate.activate({ rotation: 0.2 });
      });
    };
    const pinchOnly = async (scale: number) => {
      const pinch = createGestureController("canvas-pinch");
      await act(async () => {
        pinch.begin();
        pinch.activate({ scale });
        pinch.end({ scale });
      });
    };
    const scrolls = () => screen.getByTestId("canvas-scroll").props.scrollEnabled !== false;

    it("is forgotten when the app locks", async () => {
      const { canvas, show, tree, item } = await setup();
      const note = await canvas.addText(DAY, "Stranded", { x: 0.5, y: 0.3 });
      await show();
      await strand(note.id);
      expect(scrolls()).toBe(false);
      mockLocked = true;
      await screen.rerender(tree());
      mockLocked = false;
      await screen.rerender(tree());
      await tap(note.id);
      expect(scrolls()).toBe(true);
      await pinchOnly(2);
      expect((await item(note.id))!.w).toBeCloseTo(note.w * 2, 6);
      expect(scrolls()).toBe(true);
    });

    it("is forgotten when the day changes", async () => {
      const { canvas, show, tree, item } = await setup();
      const note = await canvas.addText(DAY, "Stranded", { x: 0.5, y: 0.3 });
      await show();
      await strand(note.id);
      await screen.rerender(tree(OTHER_DAY));
      await screen.findByTestId("canvas-page");
      await screen.rerender(tree(DAY));
      await screen.findByLabelText("Note: Stranded");
      await tap(note.id);
      expect(scrolls()).toBe(true);
      await pinchOnly(2);
      expect((await item(note.id))!.w).toBeCloseTo(note.w * 2, 6);
    });

    it("never leaves the page locked once nothing is selected", async () => {
      const { canvas, show } = await setup();
      const note = await canvas.addText(DAY, "Stranded", { x: 0.5, y: 0.3 });
      await show();
      await strand(note.id);
      await gesture("canvas-tap-paper");
      expect(scrolls()).toBe(true);
    });
  });

  it("drags a selected frame with the items inside it, and resizes it from the knob", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const before = await canvas.load(DAY);
    const frame = before.frames[0];
    const linked = before.items.find((i) => i.entryId === entry.id)!;
    await show();
    await tap(`frame-${entry.id}`);
    expect(screen.getByLabelText("Edit entry")).toBeTruthy();
    await gesture("canvas-pan", [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: 0, translationY: 80 },
      { state: State.END, translationX: 0, translationY: 80 },
    ]);
    let after = await canvas.load(DAY);
    expect(after.frames[0].y).toBeCloseTo(frame.y + 0.2, 6);
    expect(after.items.find((i) => i.id === linked.id)!.y).toBeCloseTo(linked.y + 0.2, 6);
    await settle();

    await gesture("canvas-resize", [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: -40, translationY: 40 },
      { state: State.END, translationX: -40, translationY: 40 },
    ]);
    after = await canvas.load(DAY);
    expect(after.frames[0]).toMatchObject({ sized: true });
    expect(after.frames[0].w).toBeCloseTo(frame.w - 0.1, 6);
    expect(after.frames[0].h).toBeCloseTo(frame.h + 0.1, 6);
  });

  it("a selected frame's drag surface sits above its items and drags them with the frame", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const before = await canvas.load(DAY);
    const frame = before.frames[0];
    const linked = before.items.find((i) => i.entryId === entry.id)!;
    await show();
    expect(screen.queryByTestId("canvas-frame-surface", HIDDEN)).toBeNull();
    await tap(`frame-${entry.id}`);
    const order = drawOrder();
    expect(order.indexOf("canvas-frame-surface")).toBeGreaterThan(order.indexOf(`canvas-item-${linked.id}`));
    expect(order.indexOf("canvas-frame-knob")).toBeGreaterThan(order.indexOf(`canvas-item-${linked.id}`));
    await gesture("canvas-pan", [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: 0, translationY: 40 },
      { state: State.END, translationX: 0, translationY: 40 },
    ]);
    const after = await canvas.load(DAY);
    expect(after.frames[0].y).toBeCloseTo(frame.y + 0.1, 6);
    expect(after.items.find((i) => i.id === linked.id)!.y).toBeCloseTo(linked.y + 0.1, 6);
  });

  it("a tap on the selected frame's surface selects the item under it, else keeps the frame", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const { frames, items } = await canvas.load(DAY);
    const frame = frames[0];
    const linked = items.find((i) => i.entryId === entry.id)!;
    await show();
    await tap(`frame-${entry.id}`);
    // The surface starts at the frame's left edge and its label strip, font.small above the frame.
    const at = (x: number, y: number) => ({ x: (x - frame.x) * 400, y: (y - frame.y) * 400 + tokens.font.small });
    const tapSurface = (p: { x: number; y: number }) =>
      gesture("canvas-tap-frame-surface", [
        { state: State.BEGAN, ...p },
        { state: State.ACTIVE, ...p },
        { state: State.END, ...p },
      ]);
    // The frame's bottom-right corner, clear of the item.
    await tapSurface(at(frame.x + frame.w - 0.01, frame.y + frame.h - 0.01));
    expect(screen.getByLabelText("Edit entry")).toBeTruthy();
    await tapSurface(at(linked.x + linked.w / 2, linked.y + linked.h / 2));
    expect(screen.queryByLabelText("Edit entry")).toBeNull();
    expect(screen.getByLabelText("To front")).toBeTruthy();
    expect(screen.getByLabelText("How was the day?: Calm morning").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("a tap on the selected frame's surface never selects an item that shows nothing", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.game", fields: { game: "Celeste", remember: "Fun" }, photoIds: [] });
    const note = (await canvas.load(DAY)).items.find((i) => i.entryId === entry.id && i.source === "remember")!;
    // Emptied: the row stays (so the note comes back where it was) but draws nothing.
    await journal.update(entry.id, { fields: { remember: "" }, photoIds: [] });
    const { frames, items } = await canvas.load(DAY);
    const frame = frames[0];
    const p = { x: note.x + note.w / 2, y: note.y + note.h / 2 };
    expect(itemAt(items, p)?.id).toBe(note.id);
    expect(itemAt(items.filter((i) => i.id !== note.id), p)).toBeUndefined();
    await show();
    expect(screen.queryByTestId(`canvas-item-${note.id}`, HIDDEN)).toBeNull();
    await tap(`frame-${entry.id}`);
    const at = { x: (p.x - frame.x) * 400, y: (p.y - frame.y) * 400 + tokens.font.small };
    await gesture("canvas-tap-frame-surface", [
      { state: State.BEGAN, ...at },
      { state: State.ACTIVE, ...at },
      { state: State.END, ...at },
    ]);
    expect(screen.getByLabelText("Edit entry")).toBeTruthy();
    expect(screen.queryByLabelText("To front")).toBeNull();
  });

  it("accessibility actions move and resize an item", async () => {
    const { canvas, show, item } = await setup();
    const note = await canvas.addText(DAY, "Read aloud", { x: 0.5, y: 0.3 });
    await show();
    const target = screen.getByLabelText("Note: Read aloud");
    const actions = (target.props.accessibilityActions as { name: string }[]).map((a) => a.name);
    expect(actions).toEqual(
      expect.arrayContaining(["moveUp", "moveDown", "moveLeft", "moveRight", "bigger", "smaller", "rotate", "toFront", "toBack", "delete"]),
    );
    expect(actions).not.toContain("hide");
    await act(async () => {
      fireEvent(target, "accessibilityAction", { nativeEvent: { actionName: "bigger" } });
    });
    expect((await item(note.id))!.w).toBeCloseTo(note.w * 1.1, 6);
    await settle();
    await act(async () => {
      fireEvent(screen.getByLabelText("Note: Read aloud"), "accessibilityAction", { nativeEvent: { actionName: "moveDown" } });
    });
    const after = (await item(note.id))!;
    expect(after.y + after.h / 2).toBeCloseTo(note.y + note.h / 2 + 0.02, 6);
  });

  it("labels linked items by their field and offers hide", async () => {
    const { journal, show } = await setup();
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    await show();
    const target = await screen.findByLabelText("How was the day?: Calm morning");
    const actions = (target.props.accessibilityActions as { name: string }[]).map((a) => a.name);
    expect(actions).toContain("hide");
    expect(actions).not.toContain("delete");
  });

  it("Edit on a linked item opens the entry editor", async () => {
    const { journal, canvas, show } = await setup();
    const entry = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Calm morning" }, photoIds: [] });
    const linked = (await canvas.load(DAY)).items.find((i) => i.entryId === entry.id)!;
    await show();
    await tap(linked.id);
    await press("Edit");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/journal/edit", params: { id: entry.id } });
  });

  it("lock clears selection", async () => {
    const { canvas, show, tree } = await setup();
    const note = await canvas.addText(DAY, "Private", { x: 0.5, y: 0.3 });
    await show();
    await tap(note.id);
    expect(screen.getByLabelText("To front")).toBeTruthy();
    mockLocked = true;
    await screen.rerender(tree());
    expect(screen.queryByLabelText("To front")).toBeNull();
    mockLocked = false;
    await screen.rerender(tree());
    expect(screen.queryByLabelText("To front")).toBeNull();
  });

  it("a day change clears selection", async () => {
    const { canvas, show, tree } = await setup();
    const note = await canvas.addText(DAY, "Today", { x: 0.5, y: 0.3 });
    await canvas.addText(OTHER_DAY, "Tomorrow", { x: 0.5, y: 0.3 });
    await show();
    await tap(note.id);
    expect(screen.getByLabelText("To front")).toBeTruthy();
    await screen.rerender(tree(OTHER_DAY));
    await screen.findByLabelText("Note: Tomorrow");
    expect(screen.queryByLabelText("To front")).toBeNull();
    await screen.rerender(tree(DAY));
    await screen.findByLabelText("Note: Today");
    expect(screen.queryByLabelText("To front")).toBeNull();
  });

  describe("adding to the page", () => {
    const openNote = async () => {
      await press("Add to the page");
      await press("Text note");
    };

    it("+ → Text note adds a note at the centre of the visible page and selects it", async () => {
      const { canvas, show } = await setup();
      await show();
      const scroll = screen.getByTestId("canvas-scroll");
      await fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
      await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 200 } } });
      await openNote();
      await fireEvent.changeText(screen.getByLabelText("Note"), "Rainy walk");
      await press("Save");
      await settle();
      expect(screen.queryByLabelText("Note")).toBeNull();
      const { items } = await canvas.load(DAY);
      expect(items).toHaveLength(1);
      const note = items[0];
      expect(note).toMatchObject({ kind: "text", body: "Rainy walk", entryId: null });
      expect(note.x + note.w / 2).toBeCloseTo(0.5, 6);
      // (200 px scrolled + 600 / 2) / 400 px wide.
      expect(note.y + note.h / 2).toBeCloseTo(1.25, 6);
      expect(screen.getByLabelText("Note: Rainy walk").props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.getByLabelText("To front")).toBeTruthy();
    });

    it("Save is disabled while the note is blank", async () => {
      const { canvas, show } = await setup();
      await show();
      await openNote();
      expect(screen.getByLabelText("Save").props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.changeText(screen.getByLabelText("Note"), "   ");
      expect(screen.getByLabelText("Save").props.accessibilityState).toMatchObject({ disabled: true });
      await press("Save");
      await settle();
      expect((await canvas.load(DAY)).items).toHaveLength(0);
      await press("Cancel");
      expect(screen.queryByLabelText("Note")).toBeNull();
    });

    it("Edit on a selected note opens it prefilled, and Save updates it", async () => {
      const { canvas, show, item } = await setup();
      const note = await canvas.addText(DAY, "Tea on the step", { x: 0.5, y: 0.3 });
      await show();
      await tap(note.id);
      await press("Edit");
      expect(screen.getByLabelText("Note").props.value).toBe("Tea on the step");
      await fireEvent.changeText(screen.getByLabelText("Note"), "Tea on the back step");
      await press("Save");
      expect((await item(note.id))!.body).toBe("Tea on the back step");
      await settle();
      expect(screen.queryByLabelText("Note")).toBeNull();
      expect(screen.getByLabelText("Note: Tea on the back step")).toBeTruthy();
    });

    it("a day photo has no Edit", async () => {
      const { canvas, show } = await setup();
      mockPick.mockResolvedValue(["file:///cache/p.jpg"]);
      await show();
      await press("Add to the page");
      await press("Photo");
      await waitFor(() => expect(screen.getByLabelText("To front")).toBeTruthy());
      expect((await canvas.load(DAY)).items[0].kind).toBe("photo_day");
      expect(screen.queryByLabelText("Edit")).toBeNull();
    });

    it("+ → Photo adds the picked photo as a day photo and selects it", async () => {
      const { canvas, show } = await setup();
      mockPick.mockResolvedValue(["file:///cache/p.jpg"]);
      await show();
      await press("Add to the page");
      await press("Photo");
      expect(mockPick).toHaveBeenCalledWith(1);
      await waitFor(() => expect(screen.getByLabelText("Photo").props.accessibilityState).toMatchObject({ selected: true }));
      const { items } = await canvas.load(DAY);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: "photo_day", entryId: null });
      expect(items[0].x + items[0].w / 2).toBeCloseTo(0.5, 6);
    });

    it("+ → Photo adds nothing when the picker is cancelled", async () => {
      const { canvas, show } = await setup();
      mockPick.mockResolvedValue([]);
      await show();
      await press("Add to the page");
      await press("Photo");
      await settle();
      expect(mockPick).toHaveBeenCalledWith(1);
      expect((await canvas.load(DAY)).items).toHaveLength(0);
      expect(screen.getByText(EMPTY_CANVAS_COPY)).toBeTruthy();
    });

    it("hides the selection bar from TalkBack while the add sheet is open", async () => {
      const { canvas, show } = await setup();
      const note = await canvas.addText(DAY, "Tea", { x: 0.5, y: 0.3 });
      await show();
      await tap(note.id);
      const hidden = () => {
        let n = screen.getByLabelText("To front", HIDDEN).parent;
        while (n) {
          if (n.props.importantForAccessibility === "no-hide-descendants") return true;
          n = n.parent;
        }
        return false;
      };
      expect(hidden()).toBe(false);
      await press("Add to the page");
      expect(hidden()).toBe(true);
    });

    it("+ → Photo says so calmly when the picker fails", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
      const { canvas, show } = await setup();
      mockPick.mockRejectedValue(new Error("no picker"));
      await show();
      await press("Add to the page");
      await press("Photo");
      expect(await screen.findByText("Photos couldn't be opened just now.")).toBeTruthy();
      expect((await canvas.load(DAY)).items).toHaveLength(0);
      warn.mockRestore();
    });

    it("+ → Photo removes the imported photo when adding it to the page fails", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
      const { canvas, media, show } = await setup();
      mockPick.mockResolvedValue(["file:///cache/p.jpg"]);
      const remove = jest.spyOn(media, "remove");
      jest.spyOn(canvas, "addPhoto").mockRejectedValue(new Error("db"));
      await show();
      await press("Add to the page");
      await press("Photo");
      expect(await screen.findByText("Photos couldn't be opened just now.")).toBeTruthy();
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0][0]).toHaveLength(1);
      warn.mockRestore();
    });

    it("the switch reads the setting and toggles it; the page reloads", async () => {
      const { canvas, show } = await setup();
      await canvas.setVariation(false);
      await show();
      await press("Add to the page");
      const sw = await screen.findByLabelText("Vary layouts a little");
      await waitFor(() => expect(screen.getByLabelText("Vary layouts a little").props.value).toBe(false));
      const load = jest.spyOn(canvas, "load");
      await fireEvent(sw, "valueChange", true);
      expect(screen.getByLabelText("Vary layouts a little").props.value).toBe(true);
      expect(await canvas.variation()).toBe(true);
      await settle();
      expect(load).toHaveBeenCalled();
    });

    it("a failed setVariation rolls the switch back", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      const { canvas, show } = await setup();
      await show();
      await press("Add to the page");
      await waitFor(() => expect(screen.getByLabelText("Vary layouts a little").props.value).toBe(true));
      jest.spyOn(canvas, "setVariation").mockRejectedValue(new Error("db"));
      await fireEvent(screen.getByLabelText("Vary layouts a little"), "valueChange", false);
      await waitFor(() => expect(screen.getByLabelText("Vary layouts a little").props.value).toBe(true));
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it("a toggle before the first read isn't overwritten", async () => {
      const { canvas, show } = await setup();
      let release!: (on: boolean) => void;
      jest.spyOn(canvas, "variation").mockReturnValue(new Promise<boolean>((r) => (release = r)));
      await show();
      await press("Add to the page");
      await fireEvent(await screen.findByLabelText("Vary layouts a little"), "valueChange", false);
      await act(async () => release(true));
      expect(screen.getByLabelText("Vary layouts a little").props.value).toBe(false);
    });

    describe("GIF row", () => {
      const gifBytes = () => {
        const b = new Uint8Array(64);
        b.set(Buffer.from("GIF89a"), 0);
        b[6] = 200;
        b[8] = 100;
        return b;
      };

      it("GIF row: picks, imports, adds and selects", async () => {
        const { canvas, media, show } = await setup();
        (media as import("@/core/media/test-media").TestMedia).prep.sources.set("file:///cache/g.gif", gifBytes());
        mockGif.mockResolvedValue("file:///cache/g.gif");
        await show();
        await press("Add to the page");
        await press("GIF");
        await waitFor(() => expect(screen.getByLabelText("GIF").props.accessibilityState).toMatchObject({ selected: true }));
        const { items } = await canvas.load(DAY);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ kind: "gif", entryId: null, w: 0.45 });
        expect(items[0].x + items[0].w / 2).toBeCloseTo(0.5, 6);
      });

      it("not-GIF copy shown", async () => {
        const { canvas, media, show } = await setup();
        mockGif.mockResolvedValue("file:///cache/p.jpg");
        jest.spyOn(media, "importGif").mockRejectedValue(new MediaNotGifError());
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        await show();
        await press("Add to the page");
        await press("GIF");
        expect(await screen.findByText("That file isn't a GIF. Use Photo for still pictures.")).toBeTruthy();
        expect((await canvas.load(DAY)).items).toHaveLength(0);
        warn.mockRestore();
      });

      it("too-big copy shown", async () => {
        const { canvas, media, show } = await setup();
        mockGif.mockResolvedValue("file:///cache/big.gif");
        jest.spyOn(media, "importGif").mockRejectedValue(new MediaTooLargeError());
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        await show();
        await press("Add to the page");
        await press("GIF");
        expect(await screen.findByText("That GIF is too big for the page (8 MB at most).")).toBeTruthy();
        expect((await canvas.load(DAY)).items).toHaveLength(0);
        warn.mockRestore();
      });

      it("addGif failure removes the imported media", async () => {
        const { canvas, media, show } = await setup();
        (media as import("@/core/media/test-media").TestMedia).prep.sources.set("file:///cache/g.gif", gifBytes());
        mockGif.mockResolvedValue("file:///cache/g.gif");
        const remove = jest.spyOn(media, "remove");
        jest.spyOn(canvas, "addGif").mockRejectedValue(new Error("db"));
        const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
        await show();
        await press("Add to the page");
        await press("GIF");
        expect(await screen.findByText("That GIF couldn't be opened just now.")).toBeTruthy();
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove.mock.calls[0][0]).toHaveLength(1);
        warn.mockRestore();
      });
    });

    describe("draw mode", () => {
      // The page is hidden from TalkBack while drawing.
      const scrolls = () => screen.getByTestId("canvas-scroll", HIDDEN).props.scrollEnabled !== false;
      const startDrawing = async () => {
        await press("Add to the page");
        await press("Doodle");
      };
      const draw = (...pts: [number, number][]) =>
        act(async () =>
          fireGestureHandler(getByGestureTestId("draw-pan"), [
            { state: State.BEGAN, x: pts[0][0], y: pts[0][1] },
            // Every point is an ACTIVE event (a state the helper fills in itself would be at 0, 0).
      ...pts.map(([x, y]) => ({ state: State.ACTIVE, x, y })),
            { state: State.END, x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
          ]),
        );

      it("the Doodle row says it draws with one finger", async () => {
        const { show } = await setup();
        await show();
        await press("Add to the page");
        expect(screen.getByLabelText("Doodle").props.accessibilityHint).toBe("Draws with one finger. It can't be used with TalkBack.");
      });

      it("Doodle row enters draw mode and turns page scroll off", async () => {
        const { canvas, show } = await setup();
        const note = await canvas.addText(DAY, "Selected", { x: 0.5, y: 0.3 });
        await show();
        await tap(note.id);
        expect(screen.getByLabelText("To front")).toBeTruthy();
        expect(scrolls()).toBe(true);
        await startDrawing();
        expect(screen.queryByLabelText("Text note")).toBeNull();
        expect(scrolls()).toBe(false);
        expect(screen.getByLabelText("Undo")).toBeTruthy();
        // The selection goes, and the + button and the selection bar are hidden while drawing.
        expect(screen.queryByLabelText("To front")).toBeNull();
        expect(screen.queryByLabelText("Add to the page")).toBeNull();
        // The page under the layer is hidden from TalkBack.
        expect(screen.getByLabelText("Note: Selected", HIDDEN).props.accessibilityState).toMatchObject({ selected: false });
        expect(screen.queryByLabelText("Note: Selected")).toBeNull();
      });

      it("reports draw mode starting and ending, by Cancel or by Done", async () => {
        const { show } = await setup();
        const changes: boolean[] = [];
        await show(DAY, (d) => changes.push(d));
        expect(changes).toEqual([]);
        await startDrawing();
        expect(changes).toEqual([true]);
        await press("Cancel");
        expect(changes).toEqual([true, false]);
        await startDrawing();
        await draw([40, 80], [80, 120]);
        await press("Done");
        expect(changes).toEqual([true, false, true, false]);
      });

      it("Done adds the doodle and selects it", async () => {
        const { canvas, show } = await setup();
        await show();
        const scroll = screen.getByTestId("canvas-scroll");
        await fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
        await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 200 } } });
        await startDrawing();
        await draw([40, 80], [80, 120], [120, 160]);
        await press("Done");
        await waitFor(() => expect(screen.getByLabelText("Doodle").props.accessibilityState).toMatchObject({ selected: true }));
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(scrolls()).toBe(true);
        expect(screen.getByLabelText("To front")).toBeTruthy();
        const { items } = await canvas.load(DAY);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ kind: "doodle", entryId: null });
        // Drawn from (0.1, 0.7) to (0.3, 0.9) on the page: 200 px scrolled is 0.5 page units down.
        expect(items[0].x + items[0].w / 2).toBeCloseTo(0.2, 6);
        expect(items[0].y + items[0].h / 2).toBeCloseTo(0.8, 6);
      });

      it("a scroll the page makes while draw mode starts moves the drawing with it", async () => {
        // On the device: at a bottom-clamped scroll, the selection bar going away let the page grow, and
        // the scroll view clamped its offset back; the doodle landed that far below where it was drawn.
        const { canvas, show } = await setup();
        await show();
        const scroll = screen.getByTestId("canvas-scroll");
        await fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
        await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 200 } } });
        await startDrawing();
        await fireEvent.scroll(screen.getByTestId("canvas-scroll", HIDDEN), { nativeEvent: { contentOffset: { x: 0, y: 120 } } });
        await draw([40, 80], [80, 120], [120, 160]);
        await press("Done");
        await waitFor(() => expect(screen.getByLabelText("Doodle").props.accessibilityState).toMatchObject({ selected: true }));
        const { items } = await canvas.load(DAY);
        // Drawn from y 80 to 160 px on the layer, 120 px scrolled: (120 + 120) / 400.
        expect(items[0].y + items[0].h / 2).toBeCloseTo(0.6, 6);
      });

      it("Done with no strokes adds nothing and leaves draw mode", async () => {
        const { canvas, show } = await setup();
        await show();
        await startDrawing();
        await press("Done");
        await settle();
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(scrolls()).toBe(true);
        expect(screen.getByLabelText("Add to the page")).toBeTruthy();
        expect((await canvas.load(DAY)).items).toHaveLength(0);
      });

      it("Cancel leaves draw mode without saving", async () => {
        const { canvas, show } = await setup();
        await show();
        await startDrawing();
        await draw([40, 80], [80, 120]);
        await press("Cancel");
        await settle();
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(scrolls()).toBe(true);
        expect((await canvas.load(DAY)).items).toHaveLength(0);
      });

      it("lock discards strokes", async () => {
        const { canvas, show, tree } = await setup();
        const addDoodle = jest.spyOn(canvas, "addDoodle");
        await show();
        await startDrawing();
        await draw([40, 80], [80, 120]);
        mockLocked = true;
        await screen.rerender(tree());
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(scrolls()).toBe(true);
        mockLocked = false;
        await screen.rerender(tree());
        await settle();
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(addDoodle).not.toHaveBeenCalled();
        expect((await canvas.load(DAY)).items).toHaveLength(0);
      });

      it("day change discards strokes", async () => {
        const { canvas, show, tree } = await setup();
        const addDoodle = jest.spyOn(canvas, "addDoodle");
        await show();
        await startDrawing();
        await draw([40, 80], [80, 120]);
        await screen.rerender(tree(OTHER_DAY));
        await screen.findByTestId("canvas-page");
        expect(screen.queryByLabelText("Undo")).toBeNull();
        expect(scrolls()).toBe(true);
        await settle();
        expect(addDoodle).not.toHaveBeenCalled();
        expect((await canvas.load(DAY)).items).toHaveLength(0);
        expect((await canvas.load(OTHER_DAY)).items).toHaveLength(0);
      });

      it("corrupt doodle renders empty, deletes", async () => {
        const { canvas, show, item, db } = await setup();
        const added = (await canvas.addDoodle(DAY, [{ pen: "ink", width: 0.012, pts: [0.2, 0.3, 0.4, 0.5] }]))!;
        await db.run("UPDATE journal_canvas_items SET body = ? WHERE id = ?", ["{", added.id]);
        await show();
        expect(screen.getByTestId(`canvas-item-${added.id}`, HIDDEN)).toBeTruthy();
        expect(screen.queryByTestId("doodle-stroke-0", HIDDEN)).toBeNull();
        await tap(added.id);
        expect(screen.getByLabelText("Doodle").props.accessibilityState).toMatchObject({ selected: true });
        await press("Delete");
        await press("Delete");
        expect(await item(added.id)).toBeUndefined();
      });
    });

    it("+ → Entry opens a new entry for the day", async () => {
      const { show } = await setup();
      await show();
      await press("Add to the page");
      await press("Entry");
      expect(mockPush).toHaveBeenCalledWith({ pathname: "/journal/new", params: { day: DAY } });
      expect(screen.queryByLabelText("Text note")).toBeNull();
    });

    it("lock closes the add sheet", async () => {
      const { show, tree } = await setup();
      await show();
      await press("Add to the page");
      expect(screen.getByLabelText("Text note")).toBeTruthy();
      mockLocked = true;
      await screen.rerender(tree());
      expect(screen.queryByLabelText("Text note")).toBeNull();
    });

    it("+ → Sticker opens the tray; a pick adds at the visible centre and selects it", async () => {
      const { canvas, show } = await setup();
      await show();
      await press("Add to the page");
      await press("Sticker");
      expect(screen.queryByLabelText("Text note")).toBeNull();
      await press("Sticker, Blossom");
      await waitFor(() =>
        expect(screen.getByLabelText("Sticker, Blossom").props.accessibilityState).toMatchObject({ selected: true }),
      );
      const { items } = await canvas.load(DAY);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: "sticker", body: "🌸", entryId: null });
      expect(items[0].x + items[0].w / 2).toBeCloseTo(0.5, 6);
      expect(screen.queryByLabelText("Achievements")).toBeNull();
    });

    it("+ → Washi tape opens the picker; a pick adds tape at the centre, selected", async () => {
      const { canvas, show } = await setup();
      await show();
      await press("Add to the page");
      await press("Washi tape");
      expect(screen.queryByLabelText("Text note")).toBeNull();
      await press("Washi tape, sage");
      await waitFor(() =>
        expect(screen.getAllByLabelText("Washi tape, sage").some((n) => n.props.accessibilityState?.selected)).toBe(true),
      );
      const { items } = await canvas.load(DAY);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: "tape", style: { tape: "sage" }, entryId: null });
      expect(items[0].x + items[0].w / 2).toBeCloseTo(0.5, 6);
    });

    it("lock closes the sticker tray", async () => {
      const { show, tree } = await setup();
      await show();
      await press("Add to the page");
      await press("Sticker");
      expect(screen.getByLabelText("Achievements")).toBeTruthy();
      mockLocked = true;
      await screen.rerender(tree());
      expect(screen.queryByLabelText("Achievements")).toBeNull();
    });

    it("lock closes the note sheet and clears selection", async () => {
      const { canvas, show, tree } = await setup();
      const note = await canvas.addText(DAY, "Private", { x: 0.5, y: 0.3 });
      await show();
      await tap(note.id);
      await openNote();
      await fireEvent.changeText(screen.getByLabelText("Note"), "Not yet");
      mockLocked = true;
      await screen.rerender(tree());
      expect(screen.queryByLabelText("Note")).toBeNull();
      expect(screen.queryByLabelText("To front")).toBeNull();
      mockLocked = false;
      await screen.rerender(tree());
      await settle();
      expect(screen.queryByLabelText("Note")).toBeNull();
      expect((await canvas.load(DAY)).items.map((i) => i.body)).toEqual(["Private"]);
    });
  });
});
