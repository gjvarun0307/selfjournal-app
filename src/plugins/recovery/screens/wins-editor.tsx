import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { currencySymbol } from "@/core/locale";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";

import { formatWin } from "../format";
import type { Win, WinInput, WinKind, WinPer } from "../types";
import { Chip, ChipRow, FieldLabel, useInputStyle, useTarget } from "./form-controls";

export const AMOUNT_NEEDED_DAY = "Add how much one day gives back.";
export const AMOUNT_NEEDED_WEEK = "Add how much one week gives back.";
export const REMOVE_WIN = "Remove this win? Its total goes too.";

const MAX_WINS = 3;
const KINDS: { kind: WinKind; label: string }[] = [
  { kind: "money", label: "Money" },
  { kind: "time", label: "Time" },
  { kind: "count", label: "Count" },
];
const PERS: { per: WinPer; label: string }[] = [
  { per: "day", label: "a day" },
  { per: "week", label: "a week" },
];
const TIME_UNITS = [
  { unit: "hours", label: "Hours" },
  { unit: "minutes", label: "Minutes" },
];

/** A win as the form edits it: the amount stays text until Save. */
export interface WinDraft {
  /** Stable while the form is open, for React keys and the remove question. */
  key: string;
  /** Set for a win that's already saved. */
  id?: string;
  kind: WinKind;
  amount: string;
  per: WinPer;
  unit: string;
  object: string;
}

let lastKey = 0;
const nextKey = () => `win-draft-${++lastKey}`;

function defaultsFor(kind: WinKind): { unit: string; object: string } {
  if (kind === "money") return { unit: currencySymbol(), object: "saved" };
  if (kind === "time") return { unit: "hours", object: "of time back" };
  return { unit: "", object: "" };
}

export function newWinDraft(kind: WinKind): WinDraft {
  return { key: nextKey(), kind, amount: "", per: "day", ...defaultsFor(kind) };
}

/** A starter's suggestion: a money win with no unit takes the phone's currency symbol. */
export function draftFromSuggestion(w: Omit<WinInput, "amount">): WinDraft {
  const unit = w.kind === "money" && w.unit.trim() === "" ? currencySymbol() : w.unit;
  return { key: nextKey(), kind: w.kind, amount: "", per: w.per, unit, object: w.object };
}

export function draftFromWin(w: Win): WinDraft {
  const amount = w.rates.at(-1)?.amount;
  return {
    key: nextKey(),
    id: w.id,
    kind: w.kind,
    amount: amount === undefined ? "" : String(amount),
    per: w.per,
    unit: w.unit,
    object: w.object,
  };
}

/** The amount as a number, or null when it's missing or not more than 0. */
export function parseAmount(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

export function toWinInput(d: WinDraft): WinInput {
  return {
    ...(d.id ? { id: d.id } : {}),
    kind: d.kind,
    unit: d.unit,
    object: d.object,
    per: d.per,
    amount: parseAmount(d.amount) ?? 0,
  };
}

/** Digits only for a count; digits and one decimal point for money and time (a comma counts as one). */
function cleanAmount(kind: WinKind, text: string): string {
  if (kind === "count") return text.replace(/\D/g, "");
  const [whole, ...rest] = text.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return rest.length > 0 ? `${whole}.${rest.join("")}` : whole;
}

function withKind(d: WinDraft, kind: WinKind): WinDraft {
  if (kind === d.kind) return d;
  const before = defaultsFor(d.kind);
  const after = defaultsFor(kind);
  const object = d.object.trim() === "" || d.object === before.object ? after.object : d.object;
  const amount = kind === "count" ? d.amount.split(".")[0] : d.amount;
  return { ...d, kind, unit: after.unit, object, amount };
}

/** Up to three wins, each a count, a unit and an object per day or per week (design §5). */
export function WinsEditor({
  value,
  onChange,
  showMissing = false,
}: {
  value: WinDraft[];
  onChange: (wins: WinDraft[]) => void;
  /** After a Save attempt: point out the wins that still need an amount. */
  showMissing?: boolean;
}) {
  const { space } = useTheme();
  const [confirming, setConfirming] = useState<string | null>(null);

  const change = (key: string, update: (d: WinDraft) => WinDraft) =>
    onChange(value.map((d) => (d.key === key ? update(d) : d)));
  const remove = (key: string) => {
    setConfirming(null);
    onChange(value.filter((d) => d.key !== key));
  };

  return (
    <View style={{ gap: space.lg }}>
      {value.map((d, i) => (
        <WinRow
          key={d.key}
          index={i}
          draft={d}
          showMissing={showMissing}
          confirming={confirming === d.key}
          onChange={(update) => change(d.key, update)}
          onRemove={() => (d.id ? setConfirming(d.key) : remove(d.key))}
          onConfirmRemove={() => remove(d.key)}
          onCancelRemove={() => setConfirming(null)}
        />
      ))}
      {value.length < MAX_WINS ? (
        <PillButton
          label="Add a win"
          icon="add"
          variant="outline"
          onPress={() => onChange([...value, newWinDraft("money")])}
        />
      ) : null}
    </View>
  );
}

function WinRow({
  index,
  draft: d,
  showMissing,
  confirming,
  onChange,
  onRemove,
  onConfirmRemove,
  onCancelRemove,
}: {
  index: number;
  draft: WinDraft;
  showMissing: boolean;
  confirming: boolean;
  onChange: (update: (d: WinDraft) => WinDraft) => void;
  onRemove: () => void;
  onConfirmRemove: () => void;
  onCancelRemove: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const input = useInputStyle();
  const target = useTarget();
  const id = (part: string) => `win-${index}-${part}`;
  const amount = parseAmount(d.amount);
  const period = d.per === "day" ? "day" : "week";

  return (
    <View
      style={{
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>{`Win ${index + 1}`}</Text>
        <Pressable
          testID={id("remove")}
          accessibilityRole="button"
          accessibilityLabel={`Remove win ${index + 1}`}
          onPress={onRemove}
          style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="close" size={font.title} color={colors.textMuted} />
        </Pressable>
      </View>

      <ChipRow>
        {KINDS.map(({ kind, label }) => (
          <Chip
            key={kind}
            testID={id(`kind-${kind}`)}
            label={label}
            selected={d.kind === kind}
            onPress={() => onChange((w) => withKind(w, kind))}
          />
        ))}
      </ChipRow>

      <View style={{ gap: space.sm }}>
        <FieldLabel text="Amount" />
        <TextInput
          testID={id("amount")}
          accessibilityLabel={`Win ${index + 1} amount`}
          value={d.amount}
          onChangeText={(t) => onChange((w) => ({ ...w, amount: cleanAmount(w.kind, t) }))}
          keyboardType={d.kind === "count" ? "number-pad" : "decimal-pad"}
          maxLength={10}
          placeholder="e.g. 120"
          placeholderTextColor={colors.textMuted}
          style={input}
        />
        {showMissing && amount === null ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
            {period === "day" ? AMOUNT_NEEDED_DAY : AMOUNT_NEEDED_WEEK}
          </Text>
        ) : null}
        <ChipRow>
          {PERS.map(({ per, label }) => (
            <Chip
              key={per}
              testID={id(`per-${per}`)}
              label={label}
              selected={d.per === per}
              onPress={() => onChange((w) => ({ ...w, per }))}
            />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: space.sm }}>
        <FieldLabel text={d.kind === "money" ? "Currency" : "Unit"} />
        {d.kind === "time" ? (
          <ChipRow>
            {TIME_UNITS.map(({ unit, label }) => (
              <Chip
                key={unit}
                testID={id(`unit-${unit}`)}
                label={label}
                selected={d.unit === unit}
                onPress={() => onChange((w) => ({ ...w, unit }))}
              />
            ))}
          </ChipRow>
        ) : (
          <TextInput
            testID={id("unit")}
            accessibilityLabel={`Win ${index + 1} ${d.kind === "money" ? "currency" : "unit"}`}
            value={d.unit}
            onChangeText={(t) => onChange((w) => ({ ...w, unit: t }))}
            maxLength={20}
            placeholder={d.kind === "money" ? "Symbol" : "e.g. nails"}
            placeholderTextColor={colors.textMuted}
            style={input}
          />
        )}
      </View>

      <View style={{ gap: space.sm }}>
        <FieldLabel text="Words after it" />
        <TextInput
          testID={id("object")}
          accessibilityLabel={`Win ${index + 1} words after it`}
          value={d.object}
          onChangeText={(t) => onChange((w) => ({ ...w, object: t }))}
          maxLength={40}
          placeholder="e.g. saved"
          placeholderTextColor={colors.textMuted}
          style={input}
        />
      </View>

      {amount !== null ? (
        <Text testID={id("preview")} style={{ color: colors.textMuted, fontSize: font.body }}>
          {`Each ${period}: ${formatWin(d.kind, amount, d.unit, d.object)}`}
        </Text>
      ) : null}

      {confirming ? (
        <InlineConfirm
          message={REMOVE_WIN}
          confirmLabel="Remove"
          cancelLabel="Keep it"
          onConfirm={onConfirmRemove}
          onCancel={onCancelRemove}
        />
      ) : null}
    </View>
  );
}
