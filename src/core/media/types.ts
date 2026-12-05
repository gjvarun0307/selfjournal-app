import type { Db } from "@/core/db/types";

export interface MediaRecord {
  id: string;
  mime: "image/jpeg" | "image/gif";
  width: number;
  height: number;
}

export type MediaSize = "full" | "thumb";

/** The photo's row or file is gone, or it could not be decrypted. Shown as a calm placeholder. */
export class MediaUnavailableError extends Error {
  constructor(message = "This photo is not available.") {
    super(message);
    this.name = "MediaUnavailableError";
  }
}

/** The picked file is not a GIF (no GIF87a/GIF89a header). */
export class MediaNotGifError extends Error {
  constructor(message = "That file isn't a GIF.") {
    super(message);
    this.name = "MediaNotGifError";
  }
}

/** The GIF is bigger than GIF_MAX_BYTES. */
export class MediaTooLargeError extends Error {
  constructor(message = "That GIF is too big.") {
    super(message);
    this.name = "MediaTooLargeError";
  }
}

export const GIF_MAX_BYTES = 8 * 1024 * 1024;

/** Width and height from a GIF header (`GIF87a`/`GIF89a`, then little-endian u16s at 6 and 8), or null if the bytes aren't one. */
export function gifSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 10) return null;
  const magic = String.fromCharCode(...bytes.subarray(0, 6));
  if (magic !== "GIF87a" && magic !== "GIF89a") return null;
  return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
}

export interface MediaStore {
  /** Downscales, encrypts and stores an image, then deletes `sourceUri` (only if it is under the cache dir). Stays `pending` until committed. */
  importImage(sourceUri: string): Promise<MediaRecord>;
  /** Stores a GIF's original bytes encrypted (full) plus a first-frame JPEG thumb, then deletes `sourceUri`. Throws MediaNotGifError or MediaTooLargeError. Pending until committed. */
  importGif(sourceUri: string): Promise<MediaRecord>;
  /** Call inside the owner's transaction with its `tx`: marks pending media as kept. */
  commit(tx: Db, ids: string[]): Promise<void>;
  /** True while the media is imported but not yet committed by an owner. False for an unknown id. */
  isPending(id: string): Promise<boolean>;
  info(id: string): Promise<MediaRecord | null>;
  /** `data:<mime>;base64,…` of the decrypted image (a thumb is always a JPEG). Rejects with MediaUnavailableError. */
  load(id: string, size: MediaSize): Promise<string>;
  /** Deletes rows, then files. Unknown ids are ignored. */
  remove(ids: string[]): Promise<void>;
  /** Clears image temp files (unless an import is running), then removes pending rows older than 24 h (and their files) and files with no row. */
  sweep(): Promise<void>;
}

export interface MediaCipher {
  encrypt(plain: Uint8Array): Promise<Uint8Array>;
  decryptToBase64(sealed: Uint8Array): Promise<string>;
}

export interface MediaFiles {
  write(name: string, bytes: Uint8Array): Promise<void>;
  read(name: string): Promise<Uint8Array>;
  /** Missing files are ignored. */
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
}

export interface ImagePrep {
  prepare(uri: string, maxEdge: number, compress: number): Promise<{ bytes: Uint8Array; width: number; height: number }>;
  /** The file's size in bytes without reading it, or null when unknown. */
  size?(uri: string): Promise<number | null>;
  /** The file's raw bytes. */
  readBytes(uri: string): Promise<Uint8Array>;
  discard(uri: string): Promise<void>;
  /** Deletes leftover plaintext temp files from the image picker and manipulator (e.g. after a crash mid-import). */
  sweepTemp?(): Promise<void>;
}
