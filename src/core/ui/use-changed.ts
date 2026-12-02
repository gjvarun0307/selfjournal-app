import { useState } from "react";

/**
 * True during the render in which `value` differs (by `Object.is`) from the previous render's, else
 * false; false on the first render. A component uses it to reset its own state in that render, React's
 * "adjust state when a prop changes" pattern, instead of a `setState` in an effect (an extra render, and
 * an error under the React Compiler's lint rules):
 *
 *   const opened = useChanged(visible);
 *   if (opened && visible) setDraft(value);
 *
 * Only set this component's own state there. React re-renders it straight away, before the screen
 * updates, and in that render the hook returns false.
 */
export function useChanged<T>(value: T): boolean {
  const [prev, setPrev] = useState(value);
  if (Object.is(prev, value)) return false;
  setPrev(value);
  return true;
}
