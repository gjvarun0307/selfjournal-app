import { lastEmoji } from "./emoji";

describe("lastEmoji", () => {
  it("returns a single emoji", () => {
    expect(lastEmoji("🎹")).toBe("🎹");
  });

  it("returns the last of several, ignoring text", () => {
    expect(lastEmoji("piano 🎹🎵")).toBe("🎵");
  });

  it("keeps ZWJ sequences with skin tones whole", () => {
    expect(lastEmoji("👩🏽‍💻")).toBe("👩🏽‍💻");
    expect(lastEmoji("🎹👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(lastEmoji("🏳️‍🌈")).toBe("🏳️‍🌈");
    expect(lastEmoji("❤️‍🔥")).toBe("❤️‍🔥");
  });

  it("keeps a skin tone with its base", () => {
    expect(lastEmoji("👍🏿")).toBe("👍🏿");
  });

  it("keeps flags whole", () => {
    expect(lastEmoji("🇮🇳")).toBe("🇮🇳");
    expect(lastEmoji("🇮🇳🇯🇵")).toBe("🇯🇵");
    expect(lastEmoji("🏴󠁧󠁢󠁳󠁣󠁴󠁿")).toBe("🏴󠁧󠁢󠁳󠁣󠁴󠁿");
  });

  it("keeps keycaps whole", () => {
    expect(lastEmoji("1️⃣")).toBe("1️⃣");
    expect(lastEmoji("#️⃣ 5")).toBe("#️⃣");
  });

  it("returns null when there is no emoji", () => {
    expect(lastEmoji("piano")).toBeNull();
    expect(lastEmoji("")).toBeNull();
    expect(lastEmoji("123 #*")).toBeNull();
  });
});
