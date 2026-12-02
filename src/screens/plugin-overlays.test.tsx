import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { createTestServices } from "@/core/test-services";

import { PluginOverlays } from "./plugin-overlays";

const withOverlay: PluginDefinition = {
  id: "o",
  name: "Overlaid",
  description: "Overlaid",
  icon: "x",
  overlay: () => <Text>overlay-o</Text>,
};

async function setup() {
  const core = createTestServices();
  const host = new PluginHost([withOverlay], core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <PluginOverlays />
    </AppProvider>
  );
  return { host, ui };
}

describe("PluginOverlays", () => {
  it("draws an enabled plugin's overlay and drops it when the plugin is turned off", async () => {
    const { host, ui } = await setup();
    await render(ui());
    expect(await screen.findByText("overlay-o")).toBeTruthy();
    await act(() => host.setEnabled("o", false));
    expect(screen.queryByText("overlay-o")).toBeNull();
  });
});
