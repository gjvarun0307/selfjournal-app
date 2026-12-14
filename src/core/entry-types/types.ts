export type EntryFieldKind = "text" | "longText" | "number" | "rating";
export interface EntryField {
  key: string;
  label: string;
  kind: EntryFieldKind;
  required?: boolean;
  placeholder?: string;
  /** Number fields only, 1-6 chars: shown after the value ("62 h"). */
  unit?: string;
}
export type CardVariant = "cover" | "note";
export type CardTint = "sky" | "sage" | "peach" | "lilac" | "sand" | "mint";
export interface EntryTypeDefinition {
  id: string; // "<pluginId>.<name>"
  name: string;
  description: string;
  icon: string; // Ionicons base name; "-outline" is appended where needed
  fields: EntryField[];
  photos: boolean;
  titleField?: string; // key of a "text" field used as the card title
  card: { variant: CardVariant; tint: CardTint };
  templateId: string; // canvas template id, used in Plan 7
  /**
   * Creation starts at this route instead of Journal's editor. It is pushed with `{ day, typeId }`, so one
   * route can start several types; a route that serves only one type may ignore `typeId`.
   */
  startRoute?: string;
  /** Canvas decoration. `corners` (1-6 emoji or short strings) opts in to a corner sticker on the title and tape on photos. */
  canvas?: { corners?: string[] };
}
export type EntryFieldValue = string | number | null;
export type EntryFields = Record<string, EntryFieldValue>;
