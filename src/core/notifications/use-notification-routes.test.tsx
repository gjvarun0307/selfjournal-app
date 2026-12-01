import { renderHook } from "@testing-library/react-native";

type Listener = (r: unknown) => void;
const mockListeners = new Set<Listener>();
let mockLast: unknown = null;
const mockClear = jest.fn();
jest.mock("expo-notifications", () => ({
  getLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: () => mockClear(),
  addNotificationResponseReceivedListener: (l: Listener) => {
    mockListeners.add(l);
    return { remove: () => mockListeners.delete(l) };
  },
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));

import { useNotificationRoutes } from "./use-notification-routes";

let seq = 0;
function response(data: Record<string, unknown> | undefined) {
  seq += 1;
  return { notification: { date: seq, request: { identifier: `n-${seq}`, content: { data } } } };
}

const tap = (r: unknown) => {
  for (const l of [...mockListeners]) l(r);
};

beforeEach(() => {
  mockListeners.clear();
  mockLast = null;
  mockPush.mockClear();
  mockClear.mockClear();
});

describe("useNotificationRoutes", () => {
  it("pushes data.url when a notification is tapped", async () => {
    await renderHook(() => useNotificationRoutes());
    tap(response({ url: "/habits" }));
    expect(mockPush).toHaveBeenCalledWith("/habits");
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("pushes nothing for a response without a url", async () => {
    await renderHook(() => useNotificationRoutes());
    tap(response({}));
    tap(response(undefined));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("ignores urls that aren't app paths", async () => {
    await renderHook(() => useNotificationRoutes());
    tap(response({ url: "https://example.com" }));
    tap(response({ url: "//example.com" }));
    tap(response({ url: 42 }));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("routes the tap that cold-started the app, once", async () => {
    const r = response({ url: "/habits" });
    mockLast = r;
    await renderHook(() => useNotificationRoutes());
    expect(mockPush).toHaveBeenCalledWith("/habits");
    expect(mockClear).toHaveBeenCalled();
    // The same response delivered again through the listener isn't routed twice.
    tap(r);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("stops listening on unmount", async () => {
    const { unmount } = await renderHook(() => useNotificationRoutes());
    await unmount();
    tap(response({ url: "/habits" }));
    expect(mockPush).not.toHaveBeenCalled();
  });
});
