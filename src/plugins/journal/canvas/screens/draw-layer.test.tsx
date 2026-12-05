import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { BackHandler, StyleSheet } from "react-native";
import { GestureHandlerRootView, State } from "react-native-gesture-handler";
import { createGestureController, fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

let mockFocused = true;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(() => (mockFocused ? effect() : undefined), [effect]) };
});

import { MAX_DOODLE_POINTS, PEN_SIZES, type DrawnStroke } from "../doodle";
import { DrawLayer } from "./draw-layer";

/** A one-finger pan through the given layer points (px). */
const draw = (...pts: [number, number][]) =>
  act(async () =>
    fireGestureHandler(getByGestureTestId("draw-pan"), [
      { state: State.BEGAN, x: pts[0][0], y: pts[0][1] },
      // Every point is an ACTIVE event (a state the helper fills in itself would be at 0, 0).
      ...pts.map(([x, y]) => ({ state: State.ACTIVE, x, y })),
      { state: State.END, x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
    ]),
  );

const press = async (label: string) => {
  await fireEvent.press(screen.getByLabelText(label));
};

async function setup() {
  const onDone = jest.fn<void, [DrawnStroke[]]>();
  const onCancel = jest.fn();
  await render(
    <GestureHandlerRootView>
      {/* 400 px wide, scrolled half a page width down. */}
      <DrawLayer widthPx={400} topUnits={0.5} onDone={onDone} onCancel={onCancel} />
    </GestureHandlerRootView>,
  );
  return { onDone, onCancel };
}

describe("DrawLayer", () => {
  it("a pan becomes one stroke in page units with the chosen pen and size", async () => {
    const { onDone } = await setup();
    await press("Blue");
    await press("Thick");
    expect(screen.getByLabelText("Blue").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText("Ink").props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByLabelText("Thick").props.accessibilityState).toMatchObject({ selected: true });
    await draw([40, 80], [80, 120], [120, 160]);
    await press("Done");
    expect(onDone).toHaveBeenCalledTimes(1);
    const strokes = onDone.mock.calls[0][0];
    expect(strokes).toHaveLength(1);
    expect(strokes[0].pen).toBe("blue");
    expect(strokes[0].width).toBe(PEN_SIZES[2]);
    const expected = [0.1, 0.7, 0.2, 0.8, 0.3, 0.9];
    expect(strokes[0].pts).toHaveLength(expected.length);
    strokes[0].pts.forEach((p, i) => expect(p).toBeCloseTo(expected[i], 6));
  });

  it("starts with the ink pen at the medium size", async () => {
    const { onDone } = await setup();
    expect(screen.getByLabelText("Ink").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText("Medium").props.accessibilityState).toMatchObject({ selected: true });
    await draw([10, 10], [20, 20]);
    await press("Done");
    expect(onDone.mock.calls[0][0][0]).toMatchObject({ pen: "ink", width: PEN_SIZES[1] });
  });

  it("names every ink and size for TalkBack, with targets of at least 48dp", async () => {
    await setup();
    for (const label of ["Ink", "Blue", "Green", "Plum", "Amber", "Thin", "Medium", "Thick"]) {
      const style = screen.getByLabelText(label).props.style as { minWidth?: number; minHeight?: number; width?: number; height?: number };
      expect({ label, w: style.width ?? style.minWidth, h: style.height ?? style.minHeight }).toEqual({
        label,
        w: expect.any(Number),
        h: expect.any(Number),
      });
      expect(style.width ?? style.minWidth).toBeGreaterThanOrEqual(48);
      expect(style.height ?? style.minHeight).toBeGreaterThanOrEqual(48);
    }
  });

  it("Undo drops the last stroke", async () => {
    const { onDone } = await setup();
    expect(screen.getByLabelText("Undo").props.accessibilityState).toMatchObject({ disabled: true });
    await draw([10, 10], [20, 20]);
    await press("Green");
    await draw([100, 100], [140, 140]);
    await press("Undo");
    await press("Done");
    const strokes = onDone.mock.calls[0][0];
    expect(strokes).toHaveLength(1);
    expect(strokes[0].pen).toBe("ink");
  });

  it("Done hands the strokes over; Cancel hands nothing", async () => {
    const { onDone, onCancel } = await setup();
    await draw([10, 10], [20, 20]);
    await draw([30, 30], [40, 40]);
    await press("Cancel");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    // The editor closes the layer on either; here it stays, so Done can be pressed after.
    await press("Done");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toHaveLength(2);
  });

  it("a touch that doesn't move is a dot", async () => {
    const { onDone } = await setup();
    await draw([40, 40], [40, 40]);
    await press("Done");
    const [dot] = onDone.mock.calls[0][0];
    expect(dot.pts).toHaveLength(2);
    expect(dot.pts[0]).toBeCloseTo(0.1, 6);
    expect(dot.pts[1]).toBeCloseTo(0.6, 6);
  });

  it("stops adding points once the doodle holds MAX_DOODLE_POINTS", async () => {
    const { onDone } = await setup();
    // Too many events for fireGestureHandler, so the controller sends them one at a time.
    const long = async (count: number, y: number) => {
      const pan = createGestureController("draw-pan");
      await act(async () => {
        pan.begin({ x: 0, y });
        pan.activate({ x: 0, y });
        for (let i = 1; i < count; i++) pan.update({ x: i % 400, y: y + Math.floor(i / 400) });
        pan.end({ x: (count - 1) % 400, y: y + Math.floor((count - 1) / 400) });
      });
    };
    await long(MAX_DOODLE_POINTS - 10, 0);
    await long(50, 300);
    // A stroke started at the cap adds nothing.
    await draw([5, 5], [6, 6]);
    await press("Done");
    const strokes = onDone.mock.calls[0][0];
    expect(strokes.map((s) => s.pts.length / 2)).toEqual([MAX_DOODLE_POINTS - 10, 10]);
  });

  it("the inks and the pen sizes wrap as two groups, so a narrow phone never strands one choice", async () => {
    // On a 360 dp phone the one wrapping row left "Thick" alone on a second line.
    await setup();
    type Node = ReturnType<typeof screen.getByLabelText>;
    /** The nearest host view above `node`. */
    const hostParent = (node: Node): Node | null => {
      let p = node.parent;
      while (p && typeof p.type !== "string") p = p.parent;
      return p;
    };
    const group = (label: string) => hostParent(screen.getByLabelText(label));
    const inks = group("Ink");
    const sizes = group("Thin");
    expect(inks).toBeTruthy();
    expect(sizes).not.toBe(inks);
    for (const name of ["Blue", "Green", "Plum", "Amber"]) expect(group(name)).toBe(inks);
    for (const name of ["Medium", "Thick"]) expect(group(name)).toBe(sizes);
    for (const g of [inks, sizes]) {
      const style = StyleSheet.flatten(g!.props.style);
      expect(style.flexDirection).toBe("row");
      expect(style.flexWrap ?? "nowrap").toBe("nowrap");
    }
    expect(StyleSheet.flatten(hostParent(inks!)!.props.style).flexWrap).toBe("wrap");
  });

  describe("Back while drawing", () => {
    // Gesture navigation turns a stroke that starts at the screen's edge into Back.
    type Handler = Parameters<typeof BackHandler.addEventListener>[1];
    let handlers: Handler[] = [];
    beforeEach(() => {
      mockFocused = true;
      handlers = [];
      jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
        handlers.push(handler);
        return { remove: () => (handlers = handlers.filter((h) => h !== handler)) };
      });
    });
    afterEach(() => jest.restoreAllMocks());
    /** Runs the latest listener first, like Android; true when one handled it. */
    const back = () => act(async () => [...handlers].reverse().some((h) => h({} as Parameters<Handler>[0]) === true));

    it("keeps the strokes and stays in draw mode", async () => {
      const { onDone, onCancel } = await setup();
      await draw([40, 80], [80, 120]);
      expect(await back()).toBe(true);
      expect(onCancel).not.toHaveBeenCalled();
      await press("Done");
      expect(onDone.mock.calls[0][0]).toHaveLength(1);
    });

    it("is not registered while the screen is unfocused (a tab in the background never swallows Back)", async () => {
      mockFocused = false;
      const { onCancel } = await setup();
      await draw([40, 80], [80, 120]);
      expect(handlers).toHaveLength(0);
      expect(await back()).toBe(false);
      expect(onCancel).not.toHaveBeenCalled();
    });

    it("with nothing drawn yet, cancels draw mode", async () => {
      const { onCancel } = await setup();
      expect(await back()).toBe(true);
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });
});
