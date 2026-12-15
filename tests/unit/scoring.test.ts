import { describe, expect, it } from "vitest";
import type { Issue } from "../../shared/types";
import { contrastRatio, fixForeground, parseColor, toHex } from "../../server/src/audit/contrast";
import { computeScore, grade } from "../../server/src/audit/score";
import { DailyLimiter } from "../../server/src/lib/rateLimit";

describe("contrast", () => {
  it("parses hex and rgb colors", () => {
    expect(parseColor("#fff")).toEqual([255, 255, 255]);
    expect(parseColor("#1e2330")).toEqual([30, 35, 48]);
    expect(parseColor("rgb(10, 20, 30)")).toEqual([10, 20, 30]);
    expect(parseColor("rgba(10 20 30 / 0.5)")).toEqual([10, 20, 30]);
    expect(parseColor("hotpink")).toBeNull();
  });

  it("matches the WCAG reference values", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBeCloseTo(1, 5);
    // #767676 sobre blanco es el gris más claro que pasa 4.5:1.
    expect(contrastRatio(parseColor("#767676")!, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
  });

  it("darkens text on light backgrounds until it passes, staying close to the original", () => {
    const bg = parseColor("#faf7f2")!;
    const fixed = fixForeground(parseColor("#b8a99a")!, bg, 4.5);
    expect(contrastRatio(fixed, bg)).toBeGreaterThanOrEqual(4.5);
    expect(toHex(fixed)).not.toBe("#000000");
  });

  it("lightens text on dark backgrounds", () => {
    const bg = parseColor("#101010")!;
    const fixed = fixForeground(parseColor("#333333")!, bg, 4.5);
    expect(contrastRatio(fixed, bg)).toBeGreaterThanOrEqual(4.5);
    expect(fixed[0]).toBeGreaterThan(0x33);
  });

  it("leaves passing colors alone", () => {
    expect(fixForeground([0, 0, 0], [255, 255, 255], 4.5)).toEqual([0, 0, 0]);
  });
});

describe("score", () => {
  const issue = (impact: Issue["impact"], count = 1, wcag = ["1.1.1"]) => ({ impact, count, wcag });

  it("is 100 (A) with no issues", () => {
    expect(computeScore([])).toEqual({ value: 100, grade: "A", counts: { critical: 0, serious: 0, moderate: 0, minor: 0 } });
  });

  it("penalizes by impact and counts each impact", () => {
    const critical = computeScore([issue("critical")]).value;
    const minor = computeScore([issue("minor")]).value;
    expect(critical).toBeLessThan(minor);
    expect(computeScore([issue("critical"), issue("serious"), issue("serious")]).counts).toEqual({ critical: 1, serious: 2, moderate: 0, minor: 0 });
  });

  it("penalizes widespread issues more, with a cap", () => {
    const one = computeScore([issue("serious", 1)]).value;
    const many = computeScore([issue("serious", 8)]).value;
    const huge = computeScore([issue("serious", 500)]).value;
    expect(many).toBeLessThan(one);
    expect(huge).toBe(computeScore([issue("serious", 10)]).value);
  });

  it("counts best-practice rules (no WCAG criterion) at half weight", () => {
    expect(computeScore([issue("moderate", 1, [])]).value).toBeGreaterThan(computeScore([issue("moderate", 1)]).value);
  });

  it("never goes below 0 and decreases monotonically", () => {
    let prev = 100;
    for (let n = 1; n <= 40; n++) {
      const v = computeScore(Array.from({ length: n }, () => issue("critical", 5))).value;
      expect(v).toBeLessThanOrEqual(prev);
      expect(v).toBeGreaterThanOrEqual(0);
      prev = v;
    }
  });

  it("maps values to grades", () => {
    expect([95, 80, 65, 45, 10].map(grade)).toEqual(["A", "B", "C", "D", "F"]);
  });
});

describe("DailyLimiter", () => {
  it("allows up to the limit per key inside the window, then frees up", () => {
    const limiter = new DailyLimiter(1000);
    expect(limiter.take("a", 2, 0)).toBe(true);
    expect(limiter.take("a", 2, 10)).toBe(true);
    expect(limiter.take("a", 2, 20)).toBe(false);
    expect(limiter.take("b", 2, 20)).toBe(true);
    expect(limiter.remaining("a", 2, 20)).toBe(0);
    expect(limiter.take("a", 2, 1005)).toBe(true);
  });

  it("refuses everything when the limit is 0", () => {
    expect(new DailyLimiter().take("a", 0)).toBe(false);
  });
});
