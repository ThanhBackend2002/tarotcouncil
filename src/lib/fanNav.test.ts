import { describe, expect, it } from "vitest";
import { fanKeyAction, snapCursor } from "./fanNav";

const all = Array.from({ length: 78 }, (_, i) => i);
const without = (...xs: number[]) => all.filter((i) => !xs.includes(i));

describe("fanKeyAction", () => {
  it("mũi tên đi 1 lá, bỏ qua lá đã bốc", () => {
    const rem = without(5);
    expect(fanKeyAction("ArrowRight", rem, 4)).toEqual({ kind: "move", to: 6 });
    expect(fanKeyAction("ArrowLeft", rem, 6)).toEqual({ kind: "move", to: 4 });
  });

  it("dừng ở hai đầu quạt", () => {
    expect(fanKeyAction("ArrowLeft", all, 0)).toEqual({ kind: "move", to: 0 });
    expect(fanKeyAction("ArrowRight", all, 77)).toEqual({ kind: "move", to: 77 });
    expect(fanKeyAction("PageDown", all, 72)).toEqual({ kind: "move", to: 77 });
    expect(fanKeyAction("PageUp", all, 3)).toEqual({ kind: "move", to: 0 });
  });

  it("PageUp/PageDown nhảy 10 lá còn lại, Home/End về hai đầu", () => {
    expect(fanKeyAction("PageDown", all, 20)).toEqual({ kind: "move", to: 30 });
    expect(fanKeyAction("PageDown", without(21, 22), 20)).toEqual({ kind: "move", to: 32 });
    expect(fanKeyAction("Home", without(0, 1), 40)).toEqual({ kind: "move", to: 2 });
    expect(fanKeyAction("End", without(77), 40)).toEqual({ kind: "move", to: 76 });
  });

  it("Enter và Space bốc lá dưới con trỏ", () => {
    expect(fanKeyAction("Enter", all, 12)).toEqual({ kind: "pick", index: 12 });
    expect(fanKeyAction(" ", all, 12)).toEqual({ kind: "pick", index: 12 });
  });

  it("phím khác không xử lý (giữ Tab cho trình duyệt)", () => {
    expect(fanKeyAction("Tab", all, 3)).toBeNull();
    expect(fanKeyAction("a", all, 3)).toBeNull();
  });

  it("hết lá thì không di chuyển", () => {
    expect(fanKeyAction("ArrowRight", [], 3)).toBeNull();
  });
});

describe("snapCursor", () => {
  it("giữ nguyên nếu lá còn úp", () => {
    expect(snapCursor(all, 10)).toBe(10);
  });
  it("lá vừa bốc → lá kế bên phải, hết bên phải → lá cuối còn lại", () => {
    expect(snapCursor(without(10, 11), 10)).toBe(12);
    expect(snapCursor([1, 2, 3], 50)).toBe(3);
  });
  it("không còn lá nào thì giữ nguyên", () => {
    expect(snapCursor([], 7)).toBe(7);
  });
});
