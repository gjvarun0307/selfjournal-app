import { render, screen } from "@testing-library/react-native";

import { RadarChart } from "./radar-chart";

const stat = (label: string, value: number) => ({ label, emoji: "⭐", value });

describe("RadarChart", () => {
  it("labels the chart with every stat and its rank", async () => {
    await render(<RadarChart size={240} stats={[stat("Discipline", 2.4), stat("Body", 3.9), stat("Mind", 1)]} />);
    expect(screen.getByLabelText("Life stats: Discipline rank 2, Body rank 3, Mind rank 1")).toBeTruthy();
  });

  it.each([3, 4, 5, 6])("renders %i axes", async (n) => {
    const stats = Array.from({ length: n }, (_, i) => stat(`S${i}`, 1 + (i % 5)));
    await render(<RadarChart size={200} stats={stats} />);
    expect(screen.getByLabelText(/^Life stats: /)).toBeTruthy();
  });
});
