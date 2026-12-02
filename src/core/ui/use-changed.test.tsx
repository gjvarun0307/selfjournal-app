import { render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";

import { useChanged } from "./use-changed";

/** Counts how often `value` changed, and resets a draft when it does, the way a sheet resets on opening. */
function Probe({ value, log }: { value: string | null; log: boolean[] }) {
  const changed = useChanged(value);
  log.push(changed);
  const [draft, setDraft] = useState("typed");
  if (changed) setDraft(`fresh:${value}`);
  return <Text>{draft}</Text>;
}

describe("useChanged", () => {
  it("is false on the first render", async () => {
    const log: boolean[] = [];
    await render(<Probe value="a" log={log} />);
    expect(log).toEqual([false]);
  });

  it("is true once for the render where the value changes, then false again", async () => {
    const log: boolean[] = [];
    const { rerender } = await render(<Probe value="a" log={log} />);
    await rerender(<Probe value="b" log={log} />);
    // The changed render, then React's immediate re-render with the stored value caught up.
    expect(log).toEqual([false, true, false]);
    await rerender(<Probe value="b" log={log} />);
    expect(log).toEqual([false, true, false, false]);
  });

  it("lets the caller reset its own state in that render", async () => {
    const log: boolean[] = [];
    const { rerender } = await render(<Probe value={null} log={log} />);
    expect(screen.getByText("typed")).toBeTruthy();
    await rerender(<Probe value="open" log={log} />);
    expect(screen.getByText("fresh:open")).toBeTruthy();
  });

  it("compares with Object.is, so an equal primitive is no change", async () => {
    const log: boolean[] = [];
    const { rerender } = await render(<Probe value="a" log={log} />);
    await rerender(<Probe value={"a"} log={log} />);
    expect(log).toEqual([false, false]);
  });
});
