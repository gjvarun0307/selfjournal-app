// Native-free stand-in. Worklets 0.13 installs its native module on import, which jest-expo's native
// platform doesn't have. Only the JS-thread bridge is used by app code; like the library's own
// JS-runtime path, it queues the call as a microtask.
export function scheduleOnRN<Args extends unknown[], R>(fn: (...args: Args) => R, ...args: Args): void {
  queueMicrotask(() => {
    fn(...args);
  });
}
