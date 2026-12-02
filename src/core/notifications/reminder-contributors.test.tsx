import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { reminderContributors } from "./reminder-contributors";

describe("reminderContributors", () => {
  it("lists enabled plugins with a reminder, in tab order", async () => {
    const host = new PluginHost(ALL_PLUGINS, createTestServices(), { onError: jest.fn() });
    await host.start();
    expect(reminderContributors(host.list(), host.enabledIds()).map((d) => d.id)).toEqual(["journal", "recovery"]);
  });

  it("is empty when every contributing plugin is off", async () => {
    const host = new PluginHost(ALL_PLUGINS, createTestServices(), { onError: jest.fn() });
    await host.start();
    await host.setEnabled("journal", false);
    await host.setEnabled("recovery", false);
    expect(reminderContributors(host.list(), host.enabledIds())).toEqual([]);
  });
});
