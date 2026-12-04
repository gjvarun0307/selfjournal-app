import { launchImageLibraryAsync } from "expo-image-picker";

/**
 * Opens the system photo picker for up to `limit` images and returns their uris ([] on cancel).
 * No `withSystemPrompt`: the picker returns well within the app lock's 30 s grace period.
 */
export async function pickImages(limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const result = await launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (result.canceled) return [];
  // Some Android pickers ignore selectionLimit.
  return result.assets.map((a) => a.uri).slice(0, limit);
}

/**
 * Opens the picker for one GIF and returns its uri (null on cancel). The legacy picker lets an animated
 * file through untouched; the store checks the bytes, so a still picked by mistake is told apart there.
 */
export async function pickGif(): Promise<string | null> {
  const result = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1, legacy: true });
  if (result.canceled) return null;
  return result.assets[0]?.uri ?? null;
}
