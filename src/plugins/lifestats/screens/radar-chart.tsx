import { Text, View } from "react-native";
import Svg, { Line, Polygon } from "react-native-svg";

import { useTheme } from "@/theme/use-theme";

import { radarVertices } from "../radar";

export interface RadarStat {
  label: string;
  emoji: string;
  /** rank + progress: 1.0 to 5.0. */
  value: number;
}

const RINGS = [1, 2, 3, 4, 5];

const points = (vs: { x: number; y: number }[]) => vs.map((v) => `${v.x},${v.y}`).join(" ");

/** Pure chart: one axis per stat (first straight up, then clockwise), rings at ranks 1 to 5. */
export function RadarChart({ stats, size }: { stats: RadarStat[]; size: number }) {
  const { colors, font } = useTheme();
  const c = size / 2;
  const center = { x: c, y: c };
  const margin = font.body * 2;
  const radius = c - margin;
  const ranks = stats.map((s) => Math.min(5, Math.max(1, Math.floor(s.value))));
  const label = `Life stats: ${stats.map((s, i) => `${s.label} rank ${ranks[i]}`).join(", ")}`;
  const tips = radarVertices(stats.map(() => 5), radius, center);
  const labelAt = radarVertices(stats.map(() => 5), radius + font.body * 1.1, center);
  const shape = radarVertices(stats.map((s) => Math.min(5, Math.max(1, s.value))), radius, center);

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} accessible accessibilityLabel={label}>
        {RINGS.map((r) => (
          <Polygon
            key={r}
            points={points(radarVertices(stats.map(() => r), radius, center))}
            fill="none"
            stroke={colors.border}
            strokeWidth={1}
          />
        ))}
        {tips.map((t, i) => (
          <Line key={i} x1={c} y1={c} x2={t.x} y2={t.y} stroke={colors.border} strokeWidth={1} />
        ))}
        <Polygon
          points={points(shape)}
          fill={colors.accent}
          fillOpacity={0.2}
          stroke={colors.accent}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </Svg>
      {stats.map((s, i) => (
        <Text
          key={i}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            position: "absolute",
            width: font.body * 2,
            left: labelAt[i].x - font.body,
            top: labelAt[i].y - font.body * 0.7,
            textAlign: "center",
            fontSize: font.body,
          }}
        >
          {s.emoji}
        </Text>
      ))}
    </View>
  );
}
