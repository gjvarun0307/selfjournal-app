import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { usePluginContext } from "@/core/app-provider";
import { useToday } from "@/core/days/use-today";
import { EmojiSheet, rememberEmoji } from "@/core/ui/emoji-sheet";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { PillButton } from "@/core/ui/pill-button";
import { Sheet, sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import type { Stat, StatLevel } from "../lifestats-service";
import { MAX_STATS, MIN_STATS } from "../numbers";
import { useLifeStats, useLifeStatsVersion } from "../use-lifestats";

export const SAVE_FAILED = "Couldn't save that. Try again.";
export const FOOTNOTE = "Stats settle a little each day, so they show the last few weeks. They never go below rank 1.";
const NAME_MAX = 20;
const SHORTCUTS = ["💪", "🧠", "🛠️", "🌿", "💛", "🎯", "📚", "🌙"];
const DEFAULT_EMOJI = "⭐";

type EmojiFor = "edit" | "new" | null;

/** The Life stats page: the shown stats and their ranks; rename, change the emoji, remove, add. */
export function LifeStatsScreen() {
  const lifeStats = useLifeStats();
  const version = useLifeStatsVersion();
  const today = useToday();
  const settings = usePluginContext("lifestats").settings;
  const { locked } = useAppLock();
  const { colors, space, radius, font } = useTheme();
  const [levels, setLevels] = useState<StatLevel[]>([]);
  const [removed, setRemoved] = useState<Stat[]>([]);

  const [editing, setEditing] = useState<StatLevel | null>(null);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(DEFAULT_EMOJI);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmoji, setNewEmoji] = useState(DEFAULT_EMOJI);
  const [emojiFor, setEmojiFor] = useState<EmojiFor>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let live = true;
    Promise.all([lifeStats.levels(today), lifeStats.stats()]).then(
      ([l, all]) => {
        if (!live) return;
        setLevels(l);
        setRemoved(all.filter((s) => s.removed));
      },
      (e: unknown) => console.warn("[Life stats] couldn't load the stats", e),
    );
    return () => {
      live = false;
    };
  }, [lifeStats, version, today]);

  const close = () => {
    setEditing(null);
    setAdding(false);
    setConfirming(false);
    setEmojiFor(null);
    setFailed(false);
  };
  const lockedNow = useChanged(locked) && locked;
  if (lockedNow) close();

  const openEdit = (s: StatLevel) => {
    setEditing(s);
    setName(s.name);
    setEmoji(s.emoji);
    setConfirming(false);
    setFailed(false);
  };
  const openAdd = () => {
    setAdding(true);
    setNewName("");
    setNewEmoji(DEFAULT_EMOJI);
    setFailed(false);
  };

  /** Runs one write; closes the sheets on success, says so calmly on failure. */
  const run = async (write: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await write();
      close();
    } catch (e) {
      console.warn("[Life stats] couldn't save", e);
      setFailed(true);
      setConfirming(false);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const shown = levels.length;
  const canRemove = shown > MIN_STATS;
  const canAdd = shown < MAX_STATS;
  const sheetOpen = editing !== null || adding;
  const trimmed = name.trim();
  const newTrimmed = newName.trim();

  const input = {
    minHeight: space.xxl + space.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: font.body,
  };
  const heading = (text: string) => (
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
      {text}
    </Text>
  );
  const failure = failed ? (
    <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
      {SAVE_FAILED}
    </Text>
  ) : null;
  const emojiButton = (value: string, which: "edit" | "new") => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Emoji ${value}, change`}
      onPress={() => {
        Keyboard.dismiss();
        setEmojiFor(which);
      }}
      style={({ pressed }) => ({ ...input, alignSelf: "flex-start", opacity: pressed ? 0.8 : 1 })}
    >
      <Text style={{ fontSize: font.title }}>{value}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1 }} {...sheetBehindProps(sheetOpen || emojiFor !== null)}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          {levels.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}, rank ${s.rank}, edit`}
              onPress={() => openEdit(s)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: space.sm,
                minHeight: space.xxl + space.lg,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontSize: font.title }}>{s.emoji}</Text>
              <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{s.name}</Text>
              <Text style={{ color: colors.textMuted, fontSize: font.small }}>{`Rank ${s.rank}`}</Text>
            </Pressable>
          ))}
          {canAdd ? <PillButton label="Add a stat" variant="outline" onPress={openAdd} /> : null}
          <PillButton label="What feeds each stat" variant="outline" onPress={() => router.push("/lifestats/feeds")} />
          <Text style={{ color: colors.textMuted, fontSize: font.small, lineHeight: font.small * 1.4 }}>{FOOTNOTE}</Text>
        </ScrollView>
      </View>

      <Sheet visible={editing !== null} onClose={close} insetBottom>
        {confirming && editing ? (
          <InlineConfirm
            message={`Remove ${editing.name}? Its points are kept if you bring it back.`}
            confirmLabel="Remove"
            cancelLabel="Keep it"
            busy={busy}
            onConfirm={() => void run(() => lifeStats.remove(editing.id))}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <>
            {heading("Edit stat")}
            <TextInput
              accessibilityLabel="Name"
              value={name}
              onChangeText={setName}
              maxLength={NAME_MAX}
              placeholderTextColor={colors.textMuted}
              style={input}
            />
            {emojiButton(emoji, "edit")}
            {failure}
            <PillButton
              label="Save"
              disabled={busy || trimmed.length === 0}
              onPress={() => editing && void run(() => lifeStats.rename(editing.id, trimmed, emoji))}
            />
            {canRemove ? <PillButton label="Remove" variant="quiet" onPress={() => setConfirming(true)} /> : null}
          </>
        )}
      </Sheet>

      <Sheet visible={adding} onClose={close} insetBottom>
        {removed.length > 0 ? (
          <>
            {heading("Removed stats")}
            {removed.map((s) => (
              <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <Text style={{ fontSize: font.title }}>{s.emoji}</Text>
                <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{s.name}</Text>
                <PillButton
                  label="Bring back"
                  variant="outline"
                  accessibilityLabel={`Bring back ${s.name}`}
                  disabled={busy}
                  onPress={() => void run(() => lifeStats.restore(s.id))}
                />
              </View>
            ))}
          </>
        ) : null}
        {heading("New stat")}
        <TextInput
          accessibilityLabel="New stat name"
          value={newName}
          onChangeText={setNewName}
          maxLength={NAME_MAX}
          placeholder="Name"
          placeholderTextColor={colors.textMuted}
          style={input}
        />
        {emojiButton(newEmoji, "new")}
        {failure}
        <PillButton
          label="Add"
          accessibilityLabel={`Add ${newTrimmed}`}
          disabled={busy || newTrimmed.length === 0}
          onPress={() =>
            void run(async () => {
              await lifeStats.add(newTrimmed, newEmoji);
            })
          }
        />
      </Sheet>

      <EmojiSheet
        visible={emojiFor !== null}
        value={emojiFor === "new" ? newEmoji : emoji}
        shortcuts={SHORTCUTS}
        settings={settings}
        onDone={(e) => {
          if (emojiFor === "new") setNewEmoji(e);
          else setEmoji(e);
          setEmojiFor(null);
          void rememberEmoji(settings, e).catch(() => undefined);
        }}
        onClose={() => setEmojiFor(null)}
      />
    </View>
  );
}
