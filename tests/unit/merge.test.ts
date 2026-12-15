import { describe, expect, it } from "vitest";
import type { Issue } from "../../shared/types";
import { mergeIssues } from "../../server/src/audit/runAudit";

function issue(over: Partial<Issue>): Issue {
  return {
    id: "x",
    source: "rules",
    title: "t",
    impact: "serious",
    personas: ["screen_reader"],
    wcag: ["1.1.1"],
    explanation: "e",
    howToFix: "h",
    selectors: [],
    ruleIds: [],
    count: 1,
    boxes: [],
    patches: [],
    autoFixed: false,
    ...over,
  };
}

describe("mergeIssues", () => {
  const rules = [
    issue({ id: "image-alt", ruleIds: ["image-alt"], count: 3, selectors: ["img.hero"], boxes: [{ x: 1, y: 2, width: 3, height: 4 }], patches: [{ op: "set_attribute", selector: "img.hero", name: "alt", value: "" }] }),
    issue({ id: "color-contrast", ruleIds: ["color-contrast"], impact: "serious", count: 18 }),
    issue({ id: "html-has-lang", ruleIds: ["html-has-lang"] }),
  ];

  it("returns copies of the rule issues when the AI found nothing", () => {
    const merged = mergeIssues(rules, []);
    expect(merged.map((i) => i.id)).toEqual(["image-alt", "color-contrast", "html-has-lang"]);
    merged[0].patches.push({ op: "add_css", css: "x" });
    expect(rules[0].patches).toHaveLength(1);
  });

  it("puts the AI issues first and drops the rule issues they cover", () => {
    const ai = [issue({ id: "ai-1", source: "ai", ruleIds: ["image-alt"], title: "Las fotos de productos no se describen" })];
    const merged = mergeIssues(rules, ai);
    expect(merged.map((i) => i.id)).toEqual(["ai-1", "color-contrast", "html-has-lang"]);
  });

  it("borrows patches, selectors, boxes and count from the covered rules when the AI gave none", () => {
    const ai = [issue({ id: "ai-1", source: "ai", ruleIds: ["image-alt"] })];
    const [merged] = mergeIssues(rules, ai);
    expect(merged.patches).toEqual(rules[0].patches);
    expect(merged.selectors).toEqual(["img.hero"]);
    expect(merged.boxes).toHaveLength(1);
    expect(merged.count).toBe(3);
  });

  it("keeps the AI's own patches when it wrote them", () => {
    const own = { op: "set_attribute" as const, selector: "img.hero", name: "alt", value: "Taza verde de gres" };
    const [merged] = mergeIssues(rules, [issue({ id: "ai-1", source: "ai", ruleIds: ["image-alt"], patches: [own] })]);
    expect(merged.patches).toEqual([own]);
  });

  it("ignores rule ids the AI invented", () => {
    const merged = mergeIssues(rules, [issue({ id: "ai-1", source: "ai", ruleIds: ["no-such-rule"] })]);
    expect(merged).toHaveLength(4);
  });
});
