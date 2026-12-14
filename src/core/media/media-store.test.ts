import { CORE_MIGRATIONS } from "@/core/db/core-migrations";
import { runMigrations } from "@/core/db/migrations";
import { createTestServices } from "@/core/test-services";
import { createTestMedia } from "./test-media";
import { GIF_MAX_BYTES, MediaNotGifError, MediaTooLargeError, MediaUnavailableError, gifSize } from "./types";

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

async function setup(opts: Parameters<typeof createTestMedia>[2] = {}) {
  const services = createTestServices();
  await runMigrations(services.db, CORE_MIGRATIONS);
  const media = createTestMedia(services.db, services.settings, opts);
  return { ...services, media };
}

function startsWithJpegMagic(bytes: Uint8Array): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function decodeDataUri(uri: string): Uint8Array {
  return new Uint8Array(Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64"));
}

describe("MediaStore", () => {
  it("stores encrypted bytes, never the JPEG", async () => {
    const { media } = await setup();
    const rec = await media.importImage("file:///cache/ImagePicker/a.jpg");

    const names = await media.files.list();
    expect(names.sort()).toEqual([`${rec.id}.full`, `${rec.id}.thumb`]);
    const prepared = media.prep.prepared.map((p) => Buffer.from(p.bytes).toString("hex"));
    for (const name of names) {
      const stored = await media.files.read(name);
      expect(startsWithJpegMagic(stored)).toBe(false);
      expect(prepared).not.toContain(Buffer.from(stored).toString("hex"));
    }

    const full = await media.load(rec.id, "full");
    expect(full.startsWith("data:image/jpeg;base64,")).toBe(true);
    const fullPrep = media.prep.prepared.find((p) => p.maxEdge > 1000)!;
    expect(decodeDataUri(full)).toEqual(fullPrep.bytes);
    expect(startsWithJpegMagic(decodeDataUri(full))).toBe(true);

    const thumb = await media.load(rec.id, "thumb");
    const thumbPrep = media.prep.prepared.find((p) => p.maxEdge < 1000)!;
    expect(decodeDataUri(thumb)).toEqual(thumbPrep.bytes);

    expect(rec).toEqual({ id: rec.id, mime: "image/jpeg", width: fullPrep.width, height: fullPrep.height });
    expect(await media.info(rec.id)).toEqual(rec);
  });

  it("deletes the picked source file", async () => {
    const { media } = await setup();
    await media.importImage("file:///cache/ImagePicker/b.jpg");
    expect(media.prep.discarded).toEqual(["file:///cache/ImagePicker/b.jpg"]);
  });

  it("deletes the picked source file even when the import fails", async () => {
    const { media } = await setup();
    media.files.failWrite = () => true;
    await expect(media.importImage("file:///cache/ImagePicker/c.jpg")).rejects.toThrow();
    expect(media.prep.discarded).toEqual(["file:///cache/ImagePicker/c.jpg"]);
  });

  it("one key, even with concurrent imports", async () => {
    const { db, media } = await setup();
    const recs = await Promise.all([1, 2, 3].map((n) => media.importImage(`file:///cache/${n}.jpg`)));

    expect(await db.all("SELECT key FROM app_settings WHERE key = 'media.key'")).toHaveLength(1);
    for (const r of recs) {
      await expect(media.load(r.id, "full")).resolves.toMatch(/^data:image\/jpeg;base64,/);
    }
  });

  it("a second store over the same DB reuses the key", async () => {
    const { db, settings, media } = await setup();
    const rec = await media.importImage("file:///cache/a.jpg");
    const again = createTestMedia(db, settings, { files: media.files });
    await expect(again.load(rec.id, "thumb")).resolves.toMatch(/^data:image\/jpeg;base64,/);
  });

  it("a failed file write leaves no row", async () => {
    const { db, media } = await setup();
    media.files.failWrite = (name) => name.endsWith(".thumb");

    await expect(media.importImage("file:///cache/a.jpg")).rejects.toThrow();

    expect(await db.first("SELECT count(*) AS n FROM media")).toEqual({ n: 0 });
    expect((await media.files.list()).filter((n) => n.endsWith(".full"))).toEqual([]);
  });

  it("new media is pending until committed inside the owner's transaction", async () => {
    const { db, media } = await setup();
    const a = await media.importImage("file:///cache/a.jpg");
    const b = await media.importImage("file:///cache/b.jpg");
    expect(await db.all("SELECT id FROM media WHERE pending = 1 ORDER BY id")).toHaveLength(2);

    await db.transaction(async (tx) => {
      await media.commit(tx, [a.id]);
      await media.commit(tx, []);
    });

    expect(await db.all("SELECT id FROM media WHERE pending = 1")).toEqual([{ id: b.id }]);
  });

  it("commit rolls back with the owner's transaction", async () => {
    const { db, media } = await setup();
    const a = await media.importImage("file:///cache/a.jpg");
    await expect(
      db.transaction(async (tx) => {
        await media.commit(tx, [a.id]);
        throw new Error("owner failed");
      }),
    ).rejects.toThrow("owner failed");
    expect(await db.first("SELECT pending FROM media WHERE id = ?", [a.id])).toEqual({ pending: 1 });
  });

  it("sweep removes stale pending media and orphan files, keeps committed", async () => {
    let t = NOW - 25 * HOUR;
    const { db, media } = await setup({ now: () => t });
    const committed = await media.importImage("file:///cache/committed.jpg");
    await db.transaction((tx) => media.commit(tx, [committed.id]));
    const stale = await media.importImage("file:///cache/stale.jpg");
    t = NOW - 1 * HOUR;
    const recent = await media.importImage("file:///cache/recent.jpg");
    await media.files.write("x.full", new Uint8Array([1, 2, 3]));
    t = NOW;

    await media.sweep();

    const ids = (await db.all<{ id: string }>("SELECT id FROM media")).map((r) => r.id).sort();
    expect(ids).toEqual([committed.id, recent.id].sort());
    expect((await media.files.list()).sort()).toEqual(
      [`${committed.id}.full`, `${committed.id}.thumb`, `${recent.id}.full`, `${recent.id}.thumb`].sort(),
    );
    await expect(media.load(stale.id, "thumb")).rejects.toBeInstanceOf(MediaUnavailableError);
  });

  it("sweep clears the image temp dirs first", async () => {
    const { media } = await setup();
    await media.sweep();
    expect(media.prep.tempSweeps).toBe(1);
  });

  it("sweep leaves the image temp dirs alone while an import is in flight", async () => {
    const { media } = await setup();
    let release!: () => void;
    media.prep.gate = new Promise((r) => (release = r));
    const pending = media.importImage("file:///cache/ImagePicker/a.jpg");
    await media.sweep();
    expect(media.prep.tempSweeps).toBe(0);
    release();
    await pending;
    await media.sweep();
    expect(media.prep.tempSweeps).toBe(1);
  });

  it("a failed temp sweep warns and the rest of the sweep still runs", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const { media } = await setup();
    media.prep.failSweepTemp = true;
    await media.files.write("orphan.full", new Uint8Array([1]));
    await media.sweep();
    expect(await media.files.list()).toEqual([]);
    expect(warn).toHaveBeenCalledWith("[Media] could not clear image temp files", expect.any(Error));
    warn.mockRestore();
  });

  it("load of a missing file rejects with MediaUnavailableError", async () => {
    const { media } = await setup();
    const rec = await media.importImage("file:///cache/a.jpg");
    await media.files.remove(`${rec.id}.full`);

    await expect(media.load(rec.id, "full")).rejects.toBeInstanceOf(MediaUnavailableError);
    await expect(media.load("no-such-id", "thumb")).rejects.toBeInstanceOf(MediaUnavailableError);
  });

  it("load of tampered bytes rejects with MediaUnavailableError", async () => {
    const { media } = await setup();
    const rec = await media.importImage("file:///cache/a.jpg");
    const bytes = await media.files.read(`${rec.id}.thumb`);
    bytes[bytes.length - 1] ^= 0xff;
    await media.files.write(`${rec.id}.thumb`, bytes);

    await expect(media.load(rec.id, "thumb")).rejects.toBeInstanceOf(MediaUnavailableError);
  });

  it("remove deletes rows and files, clears the cache, and ignores unknown ids", async () => {
    const { db, media } = await setup();
    const rec = await media.importImage("file:///cache/a.jpg");
    await media.load(rec.id, "thumb"); // cached

    await media.remove([rec.id, "unknown"]);
    await media.remove([]);

    expect(await db.first("SELECT count(*) AS n FROM media")).toEqual({ n: 0 });
    expect(await media.files.list()).toEqual([]);
    expect(await media.info(rec.id)).toBeNull();
    await expect(media.load(rec.id, "thumb")).rejects.toBeInstanceOf(MediaUnavailableError);
  });

  it("isPending: true after import, false after commit, false for unknown", async () => {
    const { media, db } = await setup();
    const rec = await media.importImage("file:///cache/ImagePicker/p.jpg");
    expect(await media.isPending(rec.id)).toBe(true);
    await db.transaction(async (tx) => media.commit(tx, [rec.id]));
    expect(await media.isPending(rec.id)).toBe(false);
    expect(await media.isPending("nope")).toBe(false);
  });

  it("info returns the row's mime", async () => {
    const { media, db } = await setup();
    const rec = await media.importImage("file:///cache/ImagePicker/m.jpg");
    await db.run("UPDATE media SET mime = ? WHERE id = ?", ["image/gif", rec.id]);
    expect((await media.info(rec.id))?.mime).toBe("image/gif");
  });
});

function gifBytes(size = 100, w = 320, h = 240, ver = "89a"): Uint8Array {
  const b = new Uint8Array(size);
  b.set(Buffer.from(`GIF${ver}`), 0);
  b[6] = w & 0xff;
  b[7] = w >> 8;
  b[8] = h & 0xff;
  b[9] = h >> 8;
  for (let i = 10; i < size; i++) b[i] = (i * 7) & 0xff;
  return b;
}

describe("MediaStore GIFs", () => {
  it("importGif stores the original bytes encrypted as full, a JPEG thumb, header size, pending", async () => {
    const { media } = await setup();
    const src = gifBytes(500);
    media.prep.sources.set("file:///cache/ImagePicker/a.gif", src);
    const rec = await media.importGif("file:///cache/ImagePicker/a.gif");
    expect(rec).toEqual({ id: rec.id, mime: "image/gif", width: 320, height: 240 });
    expect(await media.info(rec.id)).toEqual(rec);
    expect(await media.isPending(rec.id)).toBe(true);
    const stored = await media.files.read(`${rec.id}.full`);
    expect(Buffer.from(stored).subarray(0, 3).toString()).not.toBe("GIF");
    const full = await media.load(rec.id, "full");
    expect(full.startsWith("data:image/gif;base64,")).toBe(true);
    expect(decodeDataUri(full)).toEqual(src);
    const thumb = await media.load(rec.id, "thumb");
    expect(thumb.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(startsWithJpegMagic(decodeDataUri(thumb))).toBe(true);
    expect(media.prep.prepared.map((p) => p.maxEdge)).toEqual([512]);
    expect(media.prep.discarded).toEqual(["file:///cache/ImagePicker/a.gif"]);
  });

  it("gifSize reads 87a and 89a headers; null for JPEG bytes and for fewer than 10 bytes", () => {
    expect(gifSize(gifBytes(20, 5, 7, "87a"))).toEqual({ width: 5, height: 7 });
    expect(gifSize(gifBytes(20, 300, 700, "89a"))).toEqual({ width: 300, height: 700 });
    expect(gifSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(gifSize(gifBytes(9))).toBeNull();
  });

  it("not a GIF: throws MediaNotGifError, discards the source, no row, no files", async () => {
    const { media, db } = await setup();
    media.prep.sources.set("file:///cache/x.gif", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]));
    await expect(media.importGif("file:///cache/x.gif")).rejects.toBeInstanceOf(MediaNotGifError);
    expect(media.prep.discarded).toEqual(["file:///cache/x.gif"]);
    expect(await db.all("SELECT id FROM media")).toEqual([]);
    expect(await media.files.list()).toEqual([]);
  });

  it("too big throws MediaTooLargeError; exactly the cap is accepted", async () => {
    const { media, db } = await setup();
    media.prep.sources.set("file:///cache/big.gif", gifBytes(GIF_MAX_BYTES + 1));
    await expect(media.importGif("file:///cache/big.gif")).rejects.toBeInstanceOf(MediaTooLargeError);
    expect(media.prep.discarded).toEqual(["file:///cache/big.gif"]);
    expect(await db.all("SELECT id FROM media")).toEqual([]);
    expect(await media.files.list()).toEqual([]);
    media.prep.sources.set("file:///cache/ok.gif", gifBytes(GIF_MAX_BYTES));
    await expect(media.importGif("file:///cache/ok.gif")).resolves.toMatchObject({ mime: "image/gif" });
  });

  it("a file known to be over the cap is refused before it is read, and still discarded", async () => {
    const { media, db } = await setup();
    media.prep.sources.set("file:///cache/huge.gif", gifBytes());
    media.prep.sizes.set("file:///cache/huge.gif", GIF_MAX_BYTES + 1);
    await expect(media.importGif("file:///cache/huge.gif")).rejects.toBeInstanceOf(MediaTooLargeError);
    expect(media.prep.reads).toEqual([]);
    expect(media.prep.discarded).toEqual(["file:///cache/huge.gif"]);
    expect(await db.all("SELECT id FROM media")).toEqual([]);
  });

  it("GIF full loads don't evict cached photo fulls", async () => {
    const { media } = await setup();
    const photos = [];
    for (let i = 0; i < 4; i++) photos.push(await media.importImage(`file:///cache/p${i}.jpg`));
    for (const p of photos) await media.load(p.id, "full");
    for (let i = 0; i < 4; i++) {
      media.prep.sources.set(`file:///cache/g${i}.gif`, gifBytes(50 + i));
      const g = await media.importGif(`file:///cache/g${i}.gif`);
      await media.load(g.id, "full");
    }
    const read = jest.spyOn(media.files, "read");
    for (const p of photos) await media.load(p.id, "full");
    expect(read).not.toHaveBeenCalled();
  });

  it("removes the files when the row insert fails", async () => {
    const { media, db } = await setup();
    media.prep.sources.set("file:///cache/f.gif", gifBytes(50));
    await db.run("DROP TABLE media");
    await expect(media.importGif("file:///cache/f.gif")).rejects.toThrow();
    expect(await media.files.list()).toEqual([]);
    expect(media.prep.discarded).toEqual(["file:///cache/f.gif"]);
  });

  it("sweep removes a stale pending GIF like a photo", async () => {
    let t = NOW;
    const { media, db } = await setup({ now: () => t });
    media.prep.sources.set("file:///cache/s.gif", gifBytes(50));
    const rec = await media.importGif("file:///cache/s.gif");
    t = NOW + 25 * HOUR;
    await media.sweep();
    expect(await media.info(rec.id)).toBeNull();
    expect(await media.files.list()).toEqual([]);
    expect(await db.all("SELECT id FROM media")).toEqual([]);
  });
});
