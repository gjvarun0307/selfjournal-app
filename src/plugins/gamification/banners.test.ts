import { toBanners, type Celebration } from "./banners";

const u = (id: string, title: string): Celebration => ({
  kind: "unlock", achievementId: id, title, tier: "bronze", icon: "📓",
});

describe("toBanners", () => {
  it("one banner per unlock for 1-2", () => {
    expect(toBanners([u("a", "First page"), u("b", "Second")])).toEqual([
      { kind: "unlock", text: "Bronze · First page", icon: "📓", achievementId: "a" },
      { kind: "unlock", text: "Bronze · Second", icon: "📓", achievementId: "b" },
    ]);
  });
  it("collapses 3+ and keeps highest level", () => {
    expect(
      toBanners([u("a", "A"), { kind: "level", level: 4 }, u("b", "B"), { kind: "level", level: 3 }, u("c", "C")]),
    ).toEqual([
      { kind: "many", text: "3 trophies unlocked", count: 3 },
      { kind: "level", text: "Level 4", level: 4 },
    ]);
  });
  it("empty", () => expect(toBanners([])).toEqual([]));
});
