import type { CardTint } from "@/core/entry-types/types";
import type { Tier } from "@/core/rewards/types";

/** D2: tape colour names stored in rows; the colour values come with the tape view. */
export type TapeColor = "rose" | "sage" | "sky" | "butter" | "lilac" | "kraft";
export const TAPE_COLORS: readonly TapeColor[] = ["rose", "sage", "sky", "butter", "lilac", "kraft"];
/** D2: doodle pen names stored in rows; "ink" is `colors.canvas.ink`. */
export type PenColor = "ink" | "blue" | "green" | "plum" | "amber";
export const PEN_COLORS: readonly PenColor[] = ["ink", "blue", "green", "plum", "amber"];

export type ColorTokens = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  border: string;
  positive: string;
  caution: string;
  /** Dark ink laid over the screen behind a sheet, at partial opacity. Dims in both schemes. */
  scrim: string;
  /** Soft paper tints for entry cards. Text on them is `text`. */
  tints: Record<CardTint, string>;
  /** Muted trophy tier colours, for a tier's dot only (text stays `text`/`textMuted` for contrast). */
  tiers: Record<Tier, string>;
  /** Journal canvas page: paper, grid dots, frame outline, photo mat, ink for text on paper. */
  canvas: { paper: string; dot: string; frameLine: string; mat: string; ink: string; tape: Record<TapeColor, string>; pen: Record<Exclude<PenColor, "ink">, string> };
};

// Warm paper / ink palettes. Deliberately no red "danger" colour.
const light: ColorTokens = {
  background: "#FAF5EA",
  surface: "#FFFDF8",
  surfaceAlt: "#F1E9D8",
  text: "#2E2A24",
  textMuted: "#6B6358",
  accent: "#4A5A9C",
  accentText: "#FFFFFF",
  border: "#DDD3BE",
  positive: "#5B8A5A",
  caution: "#C48A1E",
  scrim: "#1F1C18",
  tints: {
    sky: "#DDE8F2",
    sage: "#E0EAD7",
    peach: "#F6E2CF",
    lilac: "#E6DFF0",
    sand: "#EDE3CF",
    mint: "#D6EBE2",
  },
  tiers: {
    bronze: "#A87A52",
    silver: "#8C8C8C",
    gold: "#B8932E",
    platinum: "#7A8FA8",
  },
  canvas: { paper: "#F4ECD8", dot: "#E3D8BF", frameLine: "#B9A98A", mat: "#FFFFFF", ink: "#3A2F22", tape: { rose: "#F0B8C4", sage: "#B5CDB0", sky: "#A9CBE3", butter: "#F2DE9A", lilac: "#CDBBE3", kraft: "#CDB08A" }, pen: { blue: "#2F5D8A", green: "#3F6B43", plum: "#6B3F6E", amber: "#A66A1F" } },
};

const dark: ColorTokens = {
  background: "#1F1C18",
  surface: "#29251F",
  surfaceAlt: "#332E26",
  text: "#F1EAD9",
  textMuted: "#B3A998",
  accent: "#A9B6F0",
  accentText: "#1F1C18",
  border: "#4A4337",
  positive: "#8DBB8A",
  caution: "#E0B04A",
  scrim: "#0B0A08",
  tints: {
    sky: "#2A3744",
    sage: "#2F3A2B",
    peach: "#45362A",
    lilac: "#38304A",
    sand: "#3B3426",
    mint: "#263C34",
  },
  tiers: {
    bronze: "#D2A47C",
    silver: "#BDBDBD",
    gold: "#E2C25E",
    platinum: "#AEC0D8",
  },
  canvas: { paper: "#2A251D", dot: "#3A3328", frameLine: "#6E6250", mat: "#EDE6D8", ink: "#F1EAD9", tape: { rose: "#C98499", sage: "#7FA079", sky: "#6E9CBF", butter: "#C9AE5E", lilac: "#9F86C0", kraft: "#A8875C" }, pen: { blue: "#8FB8E0", green: "#9CC79A", plum: "#C6A0CB", amber: "#E0B26A" } },
};

export const tokens = {
  light,
  dark,
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  radius: { sm: 6, md: 12, lg: 20, pill: 999 },
  font: { body: 16, small: 13, title: 22, heading: 28 },
  /** Bundled at build time by the expo-font config plugin (Android takes the family from the file name). */
  fontFamily: { hand: "PatrickHand_400Regular" },
} as const;

/** The colour of a doodle pen on the paper, for the given scheme's tokens. */
export function penColor(colors: ColorTokens, name: PenColor): string {
  return name === "ink" ? colors.canvas.ink : colors.canvas.pen[name];
}
