import { describe, expect, it } from "vitest";
import { CLOSED_PAGE, isFiltered, recentPage } from "./filters";

const markets = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i, closeTs: 1000 + i }));

describe("recentPage", () => {
  it("shows one page of the most recently closed first", () => {
    const { shown, more } = recentPage(markets(30), 1);
    expect(shown).toHaveLength(CLOSED_PAGE);
    expect(shown[0]?.id).toBe(29);
    expect(shown.map((m) => m.closeTs)).toEqual(
      [...shown.map((m) => m.closeTs)].sort((a, b) => b - a),
    );
    expect(more).toBe(30 - CLOSED_PAGE);
  });

  it("adds a page each time and never shows more than there is", () => {
    expect(recentPage(markets(30), 2).shown).toHaveLength(CLOSED_PAGE * 2);
    const all = recentPage(markets(30), 3);
    expect(all.shown).toHaveLength(30);
    expect(all.more).toBe(0);
  });

  it("handles a short list and treats zero pages as one", () => {
    expect(recentPage(markets(5), 1)).toMatchObject({ more: 0 });
    expect(recentPage(markets(5), 0).shown).toHaveLength(5);
    expect(recentPage([], 1)).toEqual({ shown: [], more: 0 });
  });

  it("does not reorder the list it was given", () => {
    const list = markets(3);
    recentPage(list, 1);
    expect(list.map((m) => m.id)).toEqual([0, 1, 2]);
  });
});

describe("isFiltered", () => {
  it("is true when either filter is set", () => {
    expect(isFiltered("all", "all")).toBe(false);
    expect(isFiltered("5000", "all")).toBe(true);
    expect(isFiltered("all", "3600")).toBe(true);
  });
});
